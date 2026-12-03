package quorma.backend.admin;

import java.time.LocalDate;
import java.util.List;

/**
 * Registrations and finished series per day (UTC) over an inclusive range, every day present. {@code totalPlayers} is the
 * number of players at the end of the day: the curve to hold against a target such as 5,000 users in three months.
 */
public record GrowthResponse(LocalDate from, LocalDate to, List<Day> days) {

    public record Day(LocalDate day, long registrations, long totalPlayers, long seriesFinished) {
    }
}
