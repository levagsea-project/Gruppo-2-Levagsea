package quorma.backend.admin;

/**
 * The platform in numbers, players only (admins are not counted). "Active" means the player logged in during the window.
 * Series and trades count what happened, whoever played.
 */
public record PlatformStatsResponse(long players, long disabledPlayers, long newPlayers7d, long newPlayers30d,
                                    long activePlayers7d, long activePlayers30d, long seriesFinished,
                                    long seriesFinished7d, long gamesPlayed, long tradesAccepted, long tradesPending,
                                    long packsBought, long cardsOwned) {
}
