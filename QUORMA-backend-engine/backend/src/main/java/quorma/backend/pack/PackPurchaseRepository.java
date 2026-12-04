package quorma.backend.pack;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PackPurchaseRepository extends JpaRepository<PackPurchase, UUID> {

    /** Always look a key up together with the user from the JWT: a key means nothing for another user. */
    Optional<PackPurchase> findByUserIdAndIdempotencyKey(UUID userId, UUID idempotencyKey);

    /** A pack of this user; another user's pack is not found. */
    Optional<PackPurchase> findByIdAndUserId(UUID id, UUID userId);

    /** The packs the user bought and has not opened, oldest first. */
    @Query("select p from PackPurchase p where p.userId = :userId"
            + " and not exists (select o from PackOpening o where o.packId = p.id) order by p.createdAt, p.id")
    List<PackPurchase> findUnopened(UUID userId);
}
