package quorma.backend.admin;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.util.Comparator;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Creates the first admin at startup, so a new deployment needs nothing but its environment: when
 * {@code admin.bootstrap.*} gives a username, an email and a password and no admin exists yet (the system account
 * {@code sistema} does not count), that admin is created. Once any admin exists it does nothing, so a password changed
 * later is never overwritten and the variables can be removed after the first start.
 *
 * <p>The values follow the registration rules. It never stops the backend from starting: a missing or invalid value, or a
 * name or an address another account has, is logged (never the password) and the backend starts without the admin.
 */
@Component
@EnableConfigurationProperties(AdminBootstrapProperties.class)
public class AdminBootstrap implements ApplicationRunner {

    private static final Logger LOG = LoggerFactory.getLogger(AdminBootstrap.class);

    /** The reason a bootstrap request carries only for validation: no audit row is written for the first admin. */
    private static final String REASON = "first admin";

    public enum Outcome { OFF, INCOMPLETE, INVALID, ALREADY_THERE, CREATED, FAILED }

    private final AdminBootstrapProperties props;
    private final AdminAccountService accounts;
    private final Validator validator;

    public AdminBootstrap(AdminBootstrapProperties props, AdminAccountService accounts, Validator validator) {
        this.props = props;
        this.accounts = accounts;
        this.validator = validator;
    }

    @Override
    public void run(ApplicationArguments args) {
        bootstrap(props);
    }

    /** Creates the admin of {@code p} if the database has none; never throws. */
    public Outcome bootstrap(AdminBootstrapProperties p) {
        if (p.off()) {
            LOG.info("first admin: QUORMA_ADMIN_USERNAME, QUORMA_ADMIN_EMAIL and QUORMA_ADMIN_PASSWORD are not set, no admin is created");
            return Outcome.OFF;
        }
        try {
            // first, so that removing the password after the first start (the advice) is not reported as a problem
            if (accounts.anyAdmin()) {
                LOG.info("first admin: an admin already exists, nothing to do (the QUORMA_ADMIN_* variables can be removed)");
                return Outcome.ALREADY_THERE;
            }
            if (!p.complete()) {
                LOG.warn("first admin: QUORMA_ADMIN_USERNAME, QUORMA_ADMIN_EMAIL and QUORMA_ADMIN_PASSWORD must all be set, no admin is created");
                return Outcome.INCOMPLETE;
            }
            Set<ConstraintViolation<AdminCreateRequest>> violations =
                    validator.validate(new AdminCreateRequest(p.username(), p.email(), p.password(), REASON));
            if (!violations.isEmpty()) {
                // the field and the rule only: the message of a violation never holds the value
                String problems = violations.stream()
                        .sorted(Comparator.comparing(v -> v.getPropertyPath().toString()))
                        .map(v -> v.getPropertyPath() + " (" + v.getMessage() + ")")
                        .collect(Collectors.joining(", "));
                LOG.error("first admin: invalid {}, no admin is created (the registration rules apply)", problems);
                return Outcome.INVALID;
            }
            accounts.create(p.username(), p.email(), p.password());
            LOG.info("first admin: {} created; it logs in with POST /auth/login and should change its password", p.username());
            return Outcome.CREATED;
        } catch (AdminException e) {
            LOG.error("first admin: {} cannot be created ({}): another account has that username or email", p.username(), e.code());
            return Outcome.FAILED;
        } catch (RuntimeException e) {
            LOG.error("first admin: {} cannot be created, it will be tried again at the next start", p.username(), e);
            return Outcome.FAILED;
        }
    }
}
