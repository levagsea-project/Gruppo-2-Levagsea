package quorma.backend.collection;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface CardInstanceRepository extends JpaRepository<CardInstance, UUID> {

    List<CardInstance> findByOwnerIdOrderByAcquiredAtDesc(UUID ownerId);

    /** The instances created by one pack opening, grant, etc., whoever owns them now. */
    List<CardInstance> findByOriginRef(UUID originRef);

    /** Blocca le righe finché non finisce la transazione. Ordinate per id per evitare blocchi incrociati. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from CardInstance c where c.id in :ids order by c.id")
    List<CardInstance> findAllForUpdate(@Param("ids") Collection<UUID> ids);
}
