package quorma.backend.reward;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;
import quorma.backend.admin.AdminStatsService;
import quorma.backend.admin.RewardStatsResponse;
import quorma.backend.match.MatchOutcome;
import quorma.backend.match.MatchSeries;
import quorma.backend.match.SeriesKind;
import quorma.backend.support.IntegrationTest;
import quorma.backend.user.CreditTransactionRepository;
import quorma.backend.user.UserRepository;

/**
 * The daily rewards on a real PostgreSQL: the order of the paying series, the reset at midnight in Rome, the first-win
 * bonus, the new player's multiplier, the series that never pay, and two series paid at the same moment. The series is
 * a mock: the rewards read only its kind, seats, outcome and id (the ledger's reference has no foreign key).
 */
class RewardServiceTest extends IntegrationTest {

    private static final String ZONE = "Europe/Rome";

    @Autowired RewardService rewards;
    @Autowired UserRepository users;
    @Autowired CreditTransactionRepository ledger;
    @Autowired TransactionTemplate tx;
    @Autowired AdminStatsService stats;

    /** A player who signed up {@code daysAgo} days ago, with 100 credits. */
    private UUID player(String sql) {
        String name = "p" + UUID.randomUUID().toString().substring(0, 8);
        return jdbc.queryForObject("insert into users (username, email, password_hash, role, display_name, avatar,"
                + " credits, created_at) values (?, ?, ?, 'PLAYER', ?, 'atona', 100, " + sql + ") returning id",
                UUID.class, name, name + "@test.it", "x".repeat(60), name);
    }

    private UUID veteran() {
        return player("now() - interval '30 days'");
    }

    private static MatchSeries series(SeriesKind kind, UUID playerA, MatchOutcome outcome) {
        MatchSeries s = mock(MatchSeries.class);
        when(s.getId()).thenReturn(UUID.randomUUID());
        when(s.getKind()).thenReturn(kind);
        when(s.getPlayerAId()).thenReturn(playerA);
        when(s.getPlayerBId()).thenReturn(UUID.randomUUID());
        when(s.getOutcome()).thenReturn(outcome);
        return s;
    }

    private RewardService.Payment pay(RewardService service, UUID player, SeriesKind kind, MatchOutcome outcome) {
        return tx.execute(status -> service.payForSeries(player, series(kind, player, outcome)));
    }

    private RewardService.Payment ranked(UUID player, MatchOutcome outcome) {
        return pay(rewards, player, SeriesKind.RANKED, outcome);
    }

    private long credits(UUID player) {
        return jdbc.queryForObject("select credits from users where id = ?", Long.class, player);
    }

    private long rows(UUID player, String type) {
        return jdbc.queryForObject("select count(*) from credit_transactions where user_id = ? and type = ?", Long.class,
                player, type);
    }

    /** A MATCH_REWARD row written at {@code at} (an SQL expression), as if a series had been paid then. */
    private void paidAt(UUID player, String at) {
        jdbc.update("insert into credit_transactions (user_id, amount, balance_after, type, reference_type, reference_id,"
                + " created_at) values (?, 15, 100, 'MATCH_REWARD', 'MATCH_SERIES', ?, " + at + ")", player, UUID.randomUUID());
    }

    private static final String START_OF_TODAY = "(date_trunc('day', now() at time zone '" + ZONE + "') at time zone '" + ZONE + "')";

    @Test
    void theFirstTwoSeriesOfTheDayPayFifteenThenTenThenNothing() {
        UUID p = veteran();

        assertEquals(15, ranked(p, MatchOutcome.B_WIN).seriesReward());
        assertEquals(10, ranked(p, MatchOutcome.B_WIN).seriesReward());
        RewardService.Payment third = ranked(p, MatchOutcome.B_WIN);

        assertEquals(0, third.total());
        assertEquals(125, third.balanceAfter());
        assertEquals(125, credits(p));
        assertEquals(2, rows(p, "MATCH_REWARD"));
        assertEquals(0, rewards.nextSeriesReward(p));
    }

    @Test
    void theCounterResetsAtMidnightInRome() {
        UUID p = veteran();
        paidAt(p, START_OF_TODAY + " - interval '1 second'");
        paidAt(p, START_OF_TODAY + " - interval '1 second'");
        assertEquals(15, rewards.nextSeriesReward(p));

        paidAt(p, START_OF_TODAY);
        assertEquals(10, ranked(p, MatchOutcome.B_WIN).seriesReward());
    }

    @Test
    void theWinBonusIsPaidOnceADayAndNeverOnALossOrADraw() {
        UUID p = veteran();

        assertEquals(new RewardService.Payment(15, 0, 115L), ranked(p, MatchOutcome.B_WIN));
        assertEquals(new RewardService.Payment(10, 0, 125L), ranked(p, MatchOutcome.DRAW));
        // the first win of the day pays its bonus even after the paying series are used up
        assertEquals(new RewardService.Payment(0, 5, 130L), ranked(p, MatchOutcome.A_WIN));
        assertEquals(0, ranked(p, MatchOutcome.A_WIN).total());
        assertEquals(1, rows(p, "MATCH_WIN_BONUS"));
        assertEquals(130, credits(p));
    }

    @Test
    void aNewPlayerGetsDoubleUntilTheSeventhDayEnds() {
        UUID daySeven = player("now() - interval '6 days 23 hours'");
        UUID dayEight = player("now() - interval '7 days 1 minute'");

        assertEquals(30, rewards.nextSeriesReward(daySeven));
        assertEquals(new RewardService.Payment(30, 10, 140L), ranked(daySeven, MatchOutcome.A_WIN));
        assertEquals(new RewardService.Payment(15, 5, 120L), ranked(dayEight, MatchOutcome.A_WIN));
    }

    @Test
    void onlyTheStarterOfARankedSeriesIsPaid() {
        UUID p = veteran();

        assertEquals(0, pay(rewards, p, SeriesKind.CHALLENGE, MatchOutcome.A_WIN).total());
        assertEquals(0, pay(rewards, p, SeriesKind.MATCHMAKING, MatchOutcome.A_WIN).total());
        MatchSeries attacked = series(SeriesKind.RANKED, UUID.randomUUID(), MatchOutcome.B_WIN);
        assertEquals(0, tx.execute(status -> rewards.payForSeries(p, attacked)).total());

        assertEquals(100, credits(p));
        assertEquals(15, rewards.nextSeriesReward(p));
        assertNull(pay(rewards, p, SeriesKind.CHALLENGE, MatchOutcome.A_WIN).balanceAfter());
    }

    @Test
    void aLongerListPaysMoreSeriesAndDisabledPaysNothing() {
        UUID p = veteran();
        RewardService three = new RewardService(users, ledger,
                new RewardProperties(true, ZONE, List.of(20L, 10L, 5L), 5L, 7, 2));
        RewardService off = new RewardService(users, ledger,
                new RewardProperties(false, ZONE, null, null, null, null));

        assertEquals(0, pay(off, p, SeriesKind.RANKED, MatchOutcome.A_WIN).total());
        assertEquals(20, pay(three, p, SeriesKind.RANKED, MatchOutcome.B_WIN).seriesReward());
        assertEquals(10, pay(three, p, SeriesKind.RANKED, MatchOutcome.B_WIN).seriesReward());
        assertEquals(5, pay(three, p, SeriesKind.RANKED, MatchOutcome.B_WIN).seriesReward());
        assertEquals(0, pay(three, p, SeriesKind.RANKED, MatchOutcome.B_WIN).seriesReward());
    }

    @Test
    void theConfigurationIsCheckedAtStartup() {
        assertThrows(IllegalArgumentException.class, () -> new RewardProperties(true, "Mars/Olympus", null, null, null, null));
        assertThrows(IllegalArgumentException.class, () -> new RewardProperties(true, ZONE, List.of(15L, 0L), null, null, null));
        assertThrows(IllegalArgumentException.class, () -> new RewardProperties(true, ZONE, null, -1L, null, null));
        assertThrows(IllegalArgumentException.class, () -> new RewardProperties(true, ZONE, null, null, null, 0));
    }

    @Test
    void twoSeriesPaidAtTheSameMomentGetFifteenOnce() throws Exception {
        UUID p = veteran();
        CyclicBarrier start = new CyclicBarrier(2);
        Callable<Long> one = () -> {
            start.await();
            return ranked(p, MatchOutcome.B_WIN).seriesReward();
        };
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Long> a = pool.submit(one);
            Future<Long> b = pool.submit(one);
            assertEquals(25, a.get() + b.get());
        } finally {
            pool.shutdownNow();
        }
        assertEquals(125, credits(p));
    }

    @Test
    void theAdminFiguresCountWhatWasPaidAndWhoCameBack() {
        UUID p = veteran();
        ranked(p, MatchOutcome.A_WIN);
        ranked(p, MatchOutcome.B_WIN);
        UUID q = veteran();
        ranked(q, MatchOutcome.B_WIN);
        // signed up 10 days ago (Rome), started a ranked series on day 9: back in the second week
        UUID back = player("now() - interval '10 days'");
        UUID gone = player("now() - interval '10 days'");
        jdbc.update("insert into match_series (kind, format, player_a_id, player_b_id, created_at)"
                + " values ('RANKED', 'FACTION_SWAP', ?, ?, now() - interval '2 days')", back, gone);

        LocalDate today = LocalDate.now(ZoneId.of(ZONE));
        RewardStatsResponse r = stats.rewards(today.minusDays(10), today);

        RewardStatsResponse.Day last = r.days().get(r.days().size() - 1);
        assertEquals(today, last.day());
        assertEquals(40, last.seriesRewards());
        assertEquals(5, last.winBonuses());
        assertEquals(2, last.playersFirstSeries());
        assertEquals(1, last.playersSecondSeries());
        RewardStatsResponse.Cohort cohort = r.returnAfterFirstWeek().stream()
                .filter(c -> c.signups() > 0).findFirst().orElseThrow();
        assertEquals(2, cohort.signups());
        assertEquals(1, cohort.returned());
        assertEquals(0, cohort.windowClosed());
        assertEquals(11, r.days().size());
    }
}
