package quorma.backend.admin;

import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.catalogue.publish.SystemUser;
import quorma.backend.common.ErrorCodes;
import quorma.backend.profile.AvatarCatalogue;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/**
 * Creates admin accounts: the first one at startup ({@link AdminBootstrap}) and the others by an admin
 * ({@code POST /admin/admins}); and gives an admin who forgot it a new password ({@code PUT /admin/admins/{id}/password}). An admin has no credits, no cards and no ledger row; the password is hashed by the same
 * encoder as a registration, and the display name and avatar are a new player's.
 */
@Service
public class AdminAccountService {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AvatarCatalogue avatars;
    private final AdminAuditService audit;

    public AdminAccountService(UserRepository users, PasswordEncoder encoder, AvatarCatalogue avatars,
                               AdminAuditService audit) {
        this.users = users;
        this.encoder = encoder;
        this.avatars = avatars;
        this.audit = audit;
    }

    /**
     * A new admin. 409 {@code auth.username_taken} or {@code auth.email_taken} when another account has the name or the
     * address (case-insensitive); the system account's name is always taken.
     */
    @Transactional
    public User create(String username, String email, String password) {
        if (SystemUser.USERNAME.equalsIgnoreCase(username) || users.existsByUsernameIgnoreCase(username)) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.USERNAME_TAKEN);
        }
        if (users.existsByEmailIgnoreCase(email)) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.EMAIL_TAKEN);
        }
        User admin = new User(username, email, encoder.encode(password), Role.ADMIN, 0, username, avatars.defaultAvatar());
        try {
            users.saveAndFlush(admin);
        } catch (DataIntegrityViolationException e) {
            // Lost a race with a registration (unique indexes on lower(username) and lower(email)).
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.CREDENTIALS_TAKEN);
        }
        return admin;
    }

    /** A new admin made by another admin, with an audit row in the same transaction. Returns its id. */
    @Transactional
    public UUID createBy(UUID creatorId, AdminCreateRequest request) {
        User admin = create(request.username(), request.email(), request.password());
        audit.record(UUID.randomUUID(), creatorId, AdminAuditService.ADMIN_CREATED, admin.getId(), null,
                request.reason().trim());
        return admin.getId();
    }

    /**
     * Gives another admin a new password and ends that admin's open sessions (the token version goes up), with an audit
     * row in the same transaction. For a forgotten password: the admin changes it again at the next login. 404
     * {@code user.not_found}; 409 {@code admin.not_an_admin} for a player or the system account, {@code admin.own_password}
     * for the caller's own account (that is {@code PUT /me/password}, which asks for the current password).
     */
    @Transactional
    public void resetPassword(UUID adminId, UUID targetId, AdminPasswordResetRequest request) {
        User target = users.findById(targetId)
                .orElseThrow(() -> new AdminException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND));
        if (target.getRole() != Role.ADMIN || SystemUser.USERNAME.equalsIgnoreCase(target.getUsername())) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.ADMIN_NOT_AN_ADMIN);
        }
        if (target.getId().equals(adminId)) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.ADMIN_OWN_PASSWORD);
        }
        users.updatePasswordHash(targetId, encoder.encode(request.password()));
        audit.record(UUID.randomUUID(), adminId, AdminAuditService.ADMIN_PASSWORD_RESET, targetId, null,
                request.reason().trim());
    }

    /** True when an admin other than the system account exists. */
    @Transactional(readOnly = true)
    public boolean anyAdmin() {
        return users.countAdminsExcept(SystemUser.USERNAME) > 0;
    }
}
