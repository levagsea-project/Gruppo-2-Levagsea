package quorma.backend.user;

import io.swagger.v3.oas.annotations.media.Schema;

/** The player's credit balance. */
public record WalletResponse(
        @Schema(description = "Credits the player holds now; the same number `creditsAfter` reports after a pack purchase") long credits,
        @Schema(description = "Credits the next ranked series started today pays, win, lose or draw (doubled for a new player); 0 once today's paying series are used up. The first series won of the day adds a bonus on top")
        long nextSeriesReward) {
}
