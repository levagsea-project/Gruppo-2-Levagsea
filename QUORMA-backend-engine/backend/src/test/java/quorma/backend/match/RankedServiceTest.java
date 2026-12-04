package quorma.backend.match;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import quorma.backend.user.UserRepository;

/** What a ranked series writes: which player gets which points. The points themselves are {@link RankedScoringTest}. */
class RankedServiceTest {

    private final UserRepository users = mock(UserRepository.class);
    private final MatchmakingService matchmaking = mock(MatchmakingService.class);
    private final RankedService service = new RankedService(users, matchmaking, mock(quorma.backend.reward.RewardService.class), new MatchProperties(null, null, null));

    // the defender's id sorts first, so the rows are locked in the opposite order of the seats
    private final UUID attacker = new UUID(2, 0);
    private final UUID defender = new UUID(1, 0);
    private final MatchmakingRequest request = new MatchmakingRequest("POTENZE_ARTIFICIALI", List.of());

    private MatchSeries play(MatchOutcome outcome, int games, int attackerRating, int defenderRating) {
        MatchSeries series = mock(MatchSeries.class);
        when(series.getPlayerAId()).thenReturn(attacker);
        when(series.getPlayerBId()).thenReturn(defender);
        when(series.getOutcome()).thenReturn(outcome);
        SeriesRunner.PlayedMatch game = new SeriesRunner.PlayedMatch(mock(Match.class), null);
        when(matchmaking.runAgainstFirstPlayable(eq(SeriesKind.RANKED), eq(attacker), eq(request), any()))
                .thenReturn(new SeriesRunner.SeriesResult(series, java.util.Collections.nCopies(games, game)));
        when(users.lockRating(attacker)).thenReturn(attackerRating);
        when(users.lockRating(defender)).thenReturn(defenderRating);
        service.play(attacker, request);
        return series;
    }

    private void wrote(MatchSeries series, int attackerChange, int defenderChange) {
        verify(series).setRatingChangeA(attackerChange);
        verify(series).setRatingChangeB(defenderChange);
        verify(users).addRating(attacker, attackerChange);
        verify(users).addRating(defender, defenderChange);
    }

    @Test
    void aSweepWinsMoreAndTheDefenderLosesHalf() {
        wrote(play(MatchOutcome.A_WIN, 2, 1150, 1000), 11, -6);
    }

    @Test
    void aSeriesOfThreeGamesHasNoBonus() {
        wrote(play(MatchOutcome.B_WIN, 3, 1000, 1000), -16, 8);
    }

    @Test
    void aRatingNeverGoesBelowZero() {
        wrote(play(MatchOutcome.B_WIN, 3, 5, 5), -5, 8);
    }
}
