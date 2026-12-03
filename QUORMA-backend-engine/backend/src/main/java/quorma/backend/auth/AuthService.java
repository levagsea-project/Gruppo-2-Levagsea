package quorma.backend.auth;

import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import quorma.backend.common.ErrorCodes;
import quorma.backend.deck.DeckMigrator;
import quorma.backend.deck.StarterDeckService;
import quorma.backend.profile.ProfileProperties;
import quorma.backend.user.CreditTransaction;
import quorma.backend.user.CreditTransactionRepository;
import quorma.backend.user.CreditTransactionType;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

@Service
public class AuthService {

    /** Hash checked when the user is unknown, so login timing does not reveal which usernames exist. */
    private final String dummyHash;

    private final UserRepository users;
    private final CreditTransactionRepository ledger;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final AuthProperties props;
    private final DeckMigrator deckMigrator;
    private final StarterDeckService starterDecks;
    private final ProfileProperties profile;

    public AuthService(UserRepository users, CreditTransactionRepository ledger, PasswordEncoder encoder,
                       JwtService jwt, AuthProperties props, DeckMigrator deckMigrator,
                       StarterDeckService starterDecks, ProfileProperties profile) {
        this.users = users;
        this.ledger = ledger;
        this.encoder = encoder;
        this.jwt = jwt;
        this.props = props;
        this.deckMigrator = deckMigrator;
        this.starterDecks = starterDecks;
        this.profile = profile;
        this.dummyHash = encoder.encode("this-user-does-not-exist");
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        if (users.existsByUsernameIgnoreCase(req.username())) {
            throw new AuthException(HttpStatus.CONFLICT, ErrorCodes.USERNAME_TAKEN);
        }
        if (users.existsByEmailIgnoreCase(req.email())) {
            throw new AuthException(HttpStatus.CONFLICT, ErrorCodes.EMAIL_TAKEN);
        }
        long bonus = Math.max(0, props.registrationBonus());
        User user = new User(req.username(), req.email(), encoder.encode(req.password()), Role.PLAYER, bonus,
                req.username(), profile.defaultAvatar());
        try {
            users.saveAndFlush(user);
        } catch (DataIntegrityViolationException e) {
            // Lost a race with a concurrent registration (unique indexes on lower(username) and lower(email)).
            throw new AuthException(HttpStatus.CONFLICT, ErrorCodes.CREDENTIALS_TAKEN);
        }
        if (bonus > 0) {
            ledger.save(new CreditTransaction(user.getId(), bonus, bonus, CreditTransactionType.REGISTRATION_BONUS, null, null));
        }
        users.touchLogin(user.getId()); // registering returns a token, so it counts as a login
        // The starter decks (one per faction, set as the defense decks) once the registration is committed, in their own
        // transaction: a catalogue that is not ready must never stop a player from registering.
        UUID userId = user.getId();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                starterDecks.provisionQuietly(userId);
            }
        });
        return respond(user);
    }

    @Transactional
    public AuthResponse login(LoginRequest req) {
        User user = users.findByUsernameIgnoreCase(req.username()).orElse(null);
        boolean ok = encoder.matches(req.password(), user == null ? dummyHash : user.getPasswordHash());
        if (user == null || !ok) {
            throw new AuthException(HttpStatus.UNAUTHORIZED, ErrorCodes.INVALID_CREDENTIALS);
        }
        if (user.getDisabledAt() != null) {
            // said only to someone who knows the password, so it does not reveal which usernames exist
            throw new AuthException(HttpStatus.FORBIDDEN, ErrorCodes.ACCOUNT_DISABLED);
        }
        // The player's decks move to the active snapshot, or are flagged outdated. A failure is logged and never
        // blocks the login; each deck is migrated in its own transaction.
        deckMigrator.migrateOwnerQuietly(user.getId());
        if (user.getRole() == Role.PLAYER) {
            // covers a player who registered before the catalogue had a starter set: a faction with no deck gets its starter deck
            starterDecks.provisionQuietly(user.getId());
        }
        users.touchLogin(user.getId());
        return respond(user);
    }

    private AuthResponse respond(User user) {
        return new AuthResponse(jwt.issue(user), "Bearer", jwt.expiresInSeconds(),
                user.getId(), user.getUsername(), user.getRole().name());
    }
}
