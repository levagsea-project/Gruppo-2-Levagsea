package quorma.backend.user;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByUsernameIgnoreCase(String username);

    Optional<User> findByEmailIgnoreCase(String email);

    boolean existsByUsernameIgnoreCase(String username);

    boolean existsByEmailIgnoreCase(String email);

    /** Admins other than {@code except} (the system account): whether the first admin exists. */
    @Query(value = "select count(*) from users where role = 'ADMIN' and lower(username) <> lower(:except)", nativeQuery = true)
    long countAdminsExcept(@Param("except") String except);

    /**
     * Records a login with a plain UPDATE: saving the entity would bump {@code users.version}, which guards the
     * credit balance, and make a login race with a pack purchase.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set last_login_at = now() where id = :id", nativeQuery = true)
    void touchLogin(@Param("id") UUID id);

    /**
     * Changes the profile with a plain UPDATE for the same reason as {@link #touchLogin}: saving the entity would bump
     * {@code users.version}, which guards the credit balance, and a profile change would race with a pack purchase.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set display_name = :displayName, avatar = :avatar where id = :id", nativeQuery = true)
    void updateProfile(@Param("id") UUID id, @Param("displayName") String displayName, @Param("avatar") String avatar);

    /** A plain UPDATE for the same reason as {@link #updateProfile}: it must not bump {@code users.version}. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set email = :email where id = :id", nativeQuery = true)
    void updateEmail(@Param("id") UUID id, @Param("email") String email);

    /**
     * Stores the new hash and adds 1 to {@code token_version} in the same statement, so every token issued before
     * is refused. A plain UPDATE for the same reason as {@link #updateProfile}: it must not bump {@code users.version}.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set password_hash = :hash, token_version = token_version + 1 where id = :id",
            nativeQuery = true)
    void updatePasswordHash(@Param("id") UUID id, @Param("hash") String hash);

    /**
     * Disables the account and adds 1 to {@code token_version} in the same statement, so every open session ends. A plain
     * UPDATE for the same reason as {@link #updateProfile}. Disabling twice keeps the first date.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set disabled_at = coalesce(disabled_at, now()), token_version = token_version + 1"
            + " where id = :id", nativeQuery = true)
    void disable(@Param("id") UUID id);

    /** Lets the account log in again. A plain UPDATE for the same reason as {@link #updateProfile}. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set disabled_at = null where id = :id", nativeQuery = true)
    void enable(@Param("id") UUID id);

    /** The version a token must carry; empty for an unknown account. Read by {@code TokenVersionValidator}. */
    @Query(value = "select token_version from users where id = :id", nativeQuery = true)
    Optional<Integer> findTokenVersion(@Param("id") UUID id);

    /** Random players (not {@code me}) who logged in since {@code since}: the pool for matchmaking. */
    @Query(value = "select id from users where role = 'PLAYER' and disabled_at is null and id <> :me and last_login_at >= :since"
            + " order by random() limit :max", nativeQuery = true)
    List<UUID> findRecentPlayers(@Param("me") UUID me, @Param("since") Instant since, @Param("max") int max);

    /**
     * The pool for ranked matchmaking: the same random players as {@link #findRecentPlayers}, the closest rating to
     * mine first.
     */
    @Query(value = "select c.id from (select id, rating from users where role = 'PLAYER' and disabled_at is null"
            + " and id <> :me and last_login_at >= :since order by random() limit :max) c"
            + " order by abs(c.rating - (select rating from users where id = :me))", nativeQuery = true)
    List<UUID> findRankedOpponents(@Param("me") UUID me, @Param("since") Instant since, @Param("max") int max);

    /** The rating is not mapped on {@link User}: only these queries read and write it. */
    @Query(value = "select rating from users where id = :id", nativeQuery = true)
    int findRating(@Param("id") UUID id);

    /**
     * The rating, with the row locked until the transaction ends. {@code FOR NO KEY UPDATE}, not {@code FOR UPDATE}:
     * the series rows just inserted hold a key share lock on both players, and two series sharing a player would
     * deadlock on the stronger lock.
     */
    @Query(value = "select rating from users where id = :id for no key update", nativeQuery = true)
    int lockRating(@Param("id") UUID id);

    /**
     * A plain UPDATE for the same reason as {@link #updateProfile}: it must not bump {@code users.version}. It does not
     * clear the persistence context, which holds the series being rated.
     */
    @Modifying(flushAutomatically = true)
    @Query(value = "update users set rating = rating + :change where id = :id", nativeQuery = true)
    void addRating(@Param("id") UUID id, @Param("change") int change);

    /**
     * The balance and whether the account is younger than {@code days} days, with the row locked until the transaction
     * ends. {@code FOR NO KEY UPDATE} for the reason of {@link #lockRating}; it still waits for a pack purchase, which
     * holds {@code FOR UPDATE}.
     */
    @Query(value = "select credits as credits, (created_at > now() - make_interval(days => :days)) as fresh"
            + " from users where id = :id for no key update", nativeQuery = true)
    CreditAccount lockCreditAccount(@Param("id") UUID id, @Param("days") int days);

    /** The same as {@link #lockCreditAccount}, without the lock: for a read. */
    @Query(value = "select credits as credits, (created_at > now() - make_interval(days => :days)) as fresh"
            + " from users where id = :id", nativeQuery = true)
    CreditAccount findCreditAccount(@Param("id") UUID id, @Param("days") int days);

    /**
     * Adds credits with a plain UPDATE that also bumps {@code version}, as saving the entity would, so an optimistic
     * writer of the balance still sees the change. Call it under {@link #lockCreditAccount}. It does not clear the
     * persistence context, which holds the series being paid.
     */
    @Modifying(flushAutomatically = true)
    @Query(value = "update users set credits = credits + :amount, version = version + 1 where id = :id", nativeQuery = true)
    void addCredits(@Param("id") UUID id, @Param("amount") long amount);

    /** SELECT ... FOR UPDATE: blocks other transactions on this row until the caller's transaction ends. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") UUID id);

    /**
    * Players whose username starts with the prefix (pattern already escaped, with '!' as the escape character).
    * Excludes me and the players who blocked me: the block stays invisible.
    */
    @Query("""
            select u from User u
            where u.role = :role and u.id <> :me
            and lower(u.username) like :pattern escape '!'
            and u.id not in (select b.id.blockerId from UserBlock b where b.id.blockedId = :me)
            order by u.username
            """)
    List<User> searchPlayers(@Param("me") UUID me, @Param("pattern") String pattern,
                         @Param("role") Role role, Pageable pageable);
}
