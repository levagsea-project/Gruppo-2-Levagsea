package quorma.backend.admin;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code admin.bootstrap.*} (see application.yml, from {@code QUORMA_ADMIN_USERNAME}, {@code QUORMA_ADMIN_EMAIL} and
 * {@code QUORMA_ADMIN_PASSWORD}): the first admin, created at startup when the database has none. All three empty
 * turns it off.
 */
@ConfigurationProperties(prefix = "admin.bootstrap")
public record AdminBootstrapProperties(String username, String email, String password) {

    public AdminBootstrapProperties {
        username = username == null ? "" : username.trim();
        email = email == null ? "" : email.trim();
        password = password == null ? "" : password;
    }

    boolean off() {
        return username.isEmpty() && email.isEmpty() && password.isEmpty();
    }

    boolean complete() {
        return !username.isEmpty() && !email.isEmpty() && !password.isEmpty();
    }
}
