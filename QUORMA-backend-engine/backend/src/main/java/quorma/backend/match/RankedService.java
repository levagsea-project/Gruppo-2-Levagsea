package quorma.backend.match;

import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.reward.RewardService;
import quorma.backend.user.UserRepository;

/**
 * Ranked matchmaking: matchmaking that moves the rating of both players. Who may be picked and how the series is played
 * are those of {@link MatchmakingService}; of the random candidates, the one with the closest rating is tried first.
 */
@Service
public class RankedService {

    private final UserRepository users;
    private final MatchmakingService matchmaking;
    private final RewardService rewards;
    private final MatchProperties props;

    public RankedService(UserRepository users, MatchmakingService matchmaking, RewardService rewards,
                         MatchProperties props) {
        this.users = users;
        this.matchmaking = matchmaking;
        this.rewards = rewards;
        this.props = props;
    }

    /**
     * Plays a ranked series, updates the two ratings and pays the player who started it, all in the same transaction.
     * The rewards come after the ratings, whose lock already holds both account rows in id order.
     */
    @Transactional
    public SeriesResponse play(UUID attackerId, MatchmakingRequest req) {
        SeriesRunner.SeriesResult result = matchmaking.runAgainstFirstPlayable(SeriesKind.RANKED, attackerId, req,
                () -> users.findRankedOpponents(attackerId, Instant.now().minus(props.matchmakingMaxOffline()),
                        MatchmakingService.CANDIDATES));
        rate(result);
        rewards.payForSeries(attackerId, result.series());
        return matchmaking.view(attackerId, result);
    }

    public int rating(UUID playerId) {
        return users.findRating(playerId);
    }

    /**
     * The rows are locked only now, after the engine has run, and always in the order of the ids, so two series that
     * share a player cannot lose an update or deadlock. The points come from the ratings read under that lock.
     */
    private void rate(SeriesRunner.SeriesResult result) {
        MatchSeries series = result.series();
        UUID a = series.getPlayerAId();
        UUID b = series.getPlayerBId();
        boolean aFirst = a.compareTo(b) < 0;
        int first = users.lockRating(aFirst ? a : b);
        int second = users.lockRating(aFirst ? b : a);
        int ratingA = aFirst ? first : second;
        int ratingB = aFirst ? second : first;

        // a series that stops after two games can only have ended 2-0
        boolean sweep = result.games().size() == 2;
        RankedScoring.Result forA = switch (series.getOutcome()) {
            case A_WIN -> RankedScoring.Result.WIN;
            case B_WIN -> RankedScoring.Result.LOSS;
            case DRAW -> RankedScoring.Result.DRAW;
        };
        RankedScoring.Result forB = switch (series.getOutcome()) {
            case A_WIN -> RankedScoring.Result.LOSS;
            case B_WIN -> RankedScoring.Result.WIN;
            case DRAW -> RankedScoring.Result.DRAW;
        };
        // a rating never goes below zero: what is stored is what was really added
        int changeA = Math.max(-ratingA, RankedScoring.change(ratingA, ratingB, forA, sweep, false));
        int changeB = Math.max(-ratingB, RankedScoring.change(ratingB, ratingA, forB, sweep, true));

        series.setRatingChangeA(changeA);
        series.setRatingChangeB(changeB);
        users.addRating(a, changeA);
        users.addRating(b, changeB);
    }
}
