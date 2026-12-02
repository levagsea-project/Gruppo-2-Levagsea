package quorma.backend.friend;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserBlockRepository extends JpaRepository<UserBlock, UserBlockId> {

    List<UserBlock> findByIdBlockerIdOrderByCreatedAtDesc(UUID blockerId);

    /** How many blocks exist between two players, in either direction. */
    @Query("""
            select count(b) from UserBlock b
            where (b.id.blockerId = :a and b.id.blockedId = :b)
               or (b.id.blockerId = :b and b.id.blockedId = :a)
            """)
    long countBetween(@Param("a") UUID a, @Param("b") UUID b);
}