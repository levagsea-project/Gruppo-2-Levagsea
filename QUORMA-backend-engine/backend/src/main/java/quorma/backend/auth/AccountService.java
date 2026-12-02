package quorma.backend.auth;

import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.common.ErrorCodes;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/**
 * Changing the email or the password of one's own account. Both ask for the current password. Both write with a plain
 * UPDATE: saving the entity would bump {@code users.version}, which guards the credit balance.
 */
@Service
public class AccountService {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;

    public AccountService(UserRepository users, PasswordEncoder encoder, JwtService jwt) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
    }

    /**
     * Stores the new password and ends every session opened before (the token version goes up). Returns a token for
     * the caller, so that this session goes on: the token it sent is refused from now on.
     */
    @Transactional
    public AuthResponse changePassword(UUID userId, ChangePasswordRequest req) {
        User user = verified(userId, req.currentPassword());
        users.updatePasswordHash(user.getId(), encoder.encode(req.newPassword()));
        User updated = users.findById(userId)
                .orElseThrow(() -> new IllegalStateException("user " + userId + " vanished while changing the password"));
        return new AuthResponse(jwt.issue(updated), "Bearer", jwt.expiresInSeconds(),
                updated.getId(), updated.getUsername(), updated.getRole().name());
    }

    /** Returns the stored email. Writing the player's own address again is allowed (so is changing its case). */
    @Transactional
    public String changeEmail(UUID userId, ChangeEmailRequest req) {
        User user = verified(userId, req.currentPassword());
        users.findByEmailIgnoreCase(req.email()).filter(other -> !other.getId().equals(user.getId())).ifPresent(other -> {
            throw new AuthException(HttpStatus.CONFLICT, ErrorCodes.EMAIL_TAKEN);
        });
        try {
            users.updateEmail(user.getId(), req.email());
            users.flush();
        } catch (DataIntegrityViolationException e) {
            // Lost a race with another change or registration (unique index on lower(email)).
            throw new AuthException(HttpStatus.CONFLICT, ErrorCodes.EMAIL_TAKEN);
        }
        return req.email();
    }

    private User verified(UUID userId, String currentPassword) {
        User user = users.findById(userId)
                .orElseThrow(() -> new IllegalStateException("user " + userId + " from a valid JWT not found"));
        if (!encoder.matches(currentPassword, user.getPasswordHash())) {
            // 403, not 401: the token is fine, and a 401 would make the frontend log the player out.
            throw new AuthException(HttpStatus.FORBIDDEN, ErrorCodes.CURRENT_PASSWORD_WRONG);
        }
        return user;
    }
}
