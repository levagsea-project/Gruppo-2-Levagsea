package quorma.backend.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Generated;
import org.hibernate.generator.EventType;

/** A player account. {@code version} gives optimistic locking on the credit balance. */
@Entity
@Table(name = "users")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private String username;

    private String email;

    /** Shown to other players, not unique. Changed only by {@link UserRepository#updateProfile}, never by saving the entity. */
    private String displayName;

    /** A code from {@code data/profile/avatars.json} ({@code AvatarCatalogue}). */
    private String avatar;

    @Setter
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    private Role role;

    @Setter
    private long credits;

    @Version
    private Long version;

    @Generated(event = EventType.INSERT)
    @Column(insertable = false, updatable = false)
    private Instant createdAt;

    /** Goes up by one at every password change, which ends the older tokens. Only {@link UserRepository#updatePasswordHash} writes it. */
    @Column(insertable = false, updatable = false)
    private int tokenVersion;

    /** When an admin disabled the account; null while it is active. Only {@link UserRepository#disable} and {@link UserRepository#enable} write it. */
    @Column(insertable = false, updatable = false)
    private Instant disabledAt;

    public User(String username, String email, String passwordHash, Role role, long credits,
                String displayName, String avatar) {
        this.username = username;
        this.email = email;
        this.displayName = displayName;
        this.avatar = avatar;
        this.passwordHash = passwordHash;
        this.role = role;
        this.credits = credits;
    }
}
