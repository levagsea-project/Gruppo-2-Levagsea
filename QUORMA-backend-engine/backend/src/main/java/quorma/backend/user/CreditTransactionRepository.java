package quorma.backend.user;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CreditTransactionRepository extends JpaRepository<CreditTransaction, UUID> {

    /** {@code reference_type} of a match reward; its {@code reference_id} is the series. */
    String MATCH_SERIES = "MATCH_SERIES";

    /**
     * The player's ledger rows of one type since the start of today in {@code zone}. The day is the database's
     * {@code now()}, the same clock that writes {@code created_at}.
     */
    @Query(value = "select count(*) from credit_transactions where user_id = :userId and type = :type"
            + " and created_at >= (date_trunc('day', now() at time zone :zone) at time zone :zone)", nativeQuery = true)
    long countToday(@Param("userId") UUID userId, @Param("type") String type, @Param("zone") String zone);

    /** What the player earned with each of the given series; a series that paid nothing is missing. */
    @Query("select t.referenceId as seriesId, sum(t.amount) as credits from CreditTransaction t"
            + " where t.userId = :userId and t.referenceType = '" + MATCH_SERIES + "' and t.referenceId in :seriesIds"
            + " group by t.referenceId")
    List<SeriesCredits> earnedWithSeries(@Param("userId") UUID userId, @Param("seriesIds") Collection<UUID> seriesIds);
}
