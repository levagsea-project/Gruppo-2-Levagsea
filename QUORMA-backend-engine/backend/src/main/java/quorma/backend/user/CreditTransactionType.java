package quorma.backend.user;

/** Why credits moved. */
public enum CreditTransactionType {
    REGISTRATION_BONUS,
    PACK_PURCHASE,
    TRADE,
    /** The reward of one of the first paying series of the day ({@code rewards.series}). */
    MATCH_REWARD,
    /** The bonus of the first series won of the day ({@code rewards.first-win-bonus}). */
    MATCH_WIN_BONUS,
    ADJUSTMENT
}
