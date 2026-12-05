package quorma.backend.trade;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;


public interface TradeRepository extends JpaRepository<Trade, UUID> {
    long countByProposerIdAndStatus(UUID proposerId, TradeStatus status);

    java.util.List<Trade> findByStatusAndCreatedAtBefore(TradeStatus status, java.time.Instant cutoff);

    @Query("""
        select t from Trade t
        where t.status in :statuses
        and ((:sent = true and t.proposerId = :me) or (:received = true and t.recipientId = :me))
        order by t.createdAt desc
        """)
        Page<Trade> findMine(@Param("me") UUID me,
                     @Param("statuses") Collection<TradeStatus> statuses,
                     @Param("sent") boolean sent,
                     @Param("received") boolean received,
                     Pageable pageable);

    /** Trades in either direction between two players, in the given status. */
    @Query("""
            select t from Trade t
            where t.status = :status
            and ((t.proposerId = :a and t.recipientId = :b) or (t.proposerId = :b and t.recipientId = :a))
            """)
    List<Trade> findBetween(@Param("a") UUID a, @Param("b") UUID b, @Param("status") TradeStatus status);
}
