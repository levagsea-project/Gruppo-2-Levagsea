package quorma.backend.admin;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

/**
 * The beta figures of the daily rewards over an inclusive range of days, in the rewards' time zone ({@code zone}),
 * every day present.
 */
public record RewardStatsResponse(LocalDate from, LocalDate to,
                                  @Schema(description = "The time zone of the days: the one the daily rewards reset in") String zone,
                                  List<Day> days,
                                  @Schema(description = "One entry per sign-up day of the range") List<Cohort> returnAfterFirstWeek) {

    /** One day: what came in, what went out, and how far players went into their paying series. */
    public record Day(
            LocalDate day,
            @Schema(description = "Credits paid as series rewards (MATCH_REWARD)") long seriesRewards,
            @Schema(description = "Credits paid as first-win bonuses (MATCH_WIN_BONUS)") long winBonuses,
            @Schema(description = "Credits paid as registration bonuses (REGISTRATION_BONUS)") long registrationBonuses,
            @Schema(description = "Credits spent on packs") long packsSpent,
            @Schema(description = "Players paid for a 1st series that day") long playersFirstSeries,
            @Schema(description = "Players paid for a 2nd series that day") long playersSecondSeries,
            @Schema(description = "Median seconds between a player's 1st and 2nd paying series of the day; null when nobody played a 2nd")
            Long medianSecondsToSecondSeries) {
    }

    /** The players who signed up on one day, and how many came back in their second week. */
    public record Cohort(
            LocalDate day,
            long signups,
            @Schema(description = "Of them, players who started a ranked series between day 8 and day 14 after signing up") long returned,
            @Schema(description = "Of them, players whose day 14 is over: the share is final only when this equals `signups`") long windowClosed) {
    }
}
