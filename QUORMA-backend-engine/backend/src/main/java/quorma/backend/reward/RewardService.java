package quorma.backend.reward;

import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.match.MatchOutcome;
import quorma.backend.match.MatchSeries;
import quorma.backend.match.SeriesKind;
import quorma.backend.user.CreditAccount;
import quorma.backend.user.CreditTransaction;
import quorma.backend.user.CreditTransactionRepository;
import quorma.backend.user.CreditTransactionType;
import quorma.backend.user.UserRepository;

/**
 * The daily credits of ranked series ({@code rewards.*}). Only the player who started the series is paid: the defender
 * plays offline with their defense decks. The first series of the day pay {@code rewards.series} in order, win, lose or
 * draw; the first series won of the day adds {@code rewards.first-win-bonus}; a new player gets every reward multiplied.
 * The day is the calendar day in {@code rewards.zone}. What was paid today is counted from the ledger.
 */
@Service
public class RewardService {

    private final UserRepository users;
    private final CreditTransactionRepository ledger;
    private final RewardProperties props;

    public RewardService(UserRepository users, CreditTransactionRepository ledger, RewardProperties props) {
        this.users = users;
        this.ledger = ledger;
        this.props = props;
    }

    /** What one series paid; {@code balanceAfter} is null when nothing was paid and the balance was not read. */
    public record Payment(long seriesReward, long winBonus, Long balanceAfter) {

        static final Payment NONE = new Payment(0, 0, null);

        public long total() {
            return seriesReward + winBonus;
        }
    }

    /**
     * Pays the player for a series just played, in the series' transaction: a series that rolls back pays nothing. The
     * account row is locked before counting, so two series started at the same moment cannot both get the first reward.
     * Pays nothing for a series that is not ranked, for the defender, or with {@code rewards.enabled} false.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Payment payForSeries(UUID playerId, MatchSeries series) {
        if (!props.enabled() || series.getKind() != SeriesKind.RANKED || !series.getPlayerAId().equals(playerId)) {
            return Payment.NONE;
        }
        CreditAccount account = users.lockCreditAccount(playerId, props.newPlayerDays());
        int multiplier = multiplier(account);

        long seriesReward = nextReward(playerId) * multiplier;
        boolean won = series.getOutcome() == MatchOutcome.A_WIN;
        long winBonus = won && props.firstWinBonus() > 0
                && ledger.countToday(playerId, CreditTransactionType.MATCH_WIN_BONUS.name(), props.zone()) == 0
                ? props.firstWinBonus() * multiplier : 0;

        long balance = account.getCredits();
        if (seriesReward > 0) {
            balance += seriesReward;
            ledger.save(new CreditTransaction(playerId, seriesReward, balance, CreditTransactionType.MATCH_REWARD,
                    CreditTransactionRepository.MATCH_SERIES, series.getId()));
        }
        if (winBonus > 0) {
            balance += winBonus;
            ledger.save(new CreditTransaction(playerId, winBonus, balance, CreditTransactionType.MATCH_WIN_BONUS,
                    CreditTransactionRepository.MATCH_SERIES, series.getId()));
        }
        if (seriesReward + winBonus > 0) {
            users.addCredits(playerId, seriesReward + winBonus);
        }
        return new Payment(seriesReward, winBonus, balance);
    }

    /** What the player's next ranked series would pay, win bonus left out: 0 once today's paying series are used up. */
    @Transactional(readOnly = true)
    public long nextSeriesReward(UUID playerId) {
        if (!props.enabled()) {
            return 0;
        }
        CreditAccount account = users.findCreditAccount(playerId, props.newPlayerDays());
        return account == null ? 0 : nextReward(playerId) * multiplier(account);
    }

    private long nextReward(UUID playerId) {
        long paid = ledger.countToday(playerId, CreditTransactionType.MATCH_REWARD.name(), props.zone());
        return paid < props.series().size() ? props.series().get((int) paid) : 0;
    }

    private int multiplier(CreditAccount account) {
        return account.getFresh() ? props.newPlayerMultiplier() : 1;
    }
}
