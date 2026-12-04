package quorma.backend.pack;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Keyed by the pack id (the purchase's id). */
public interface PackOpeningRepository extends JpaRepository<PackOpening, UUID> {
}
