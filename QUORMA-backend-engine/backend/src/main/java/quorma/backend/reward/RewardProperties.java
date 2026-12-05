package quorma.backend.reward;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code rewards.*} (see application.yml): the credits a player earns by starting ranked series. Checked at startup: an
 * invalid value stops the application.
 *
 * @param enabled             false pays nothing
 * @param zone                the time zone of the day the counters reset in
 * @param series              the reward of the 1st, 2nd, ... paying series of the day; a longer list pays more series.
 *                            Every value is positive: to pay fewer series, shorten the list
 * @param firstWinBonus       added once a day, to the first series won (0 turns it off)
 * @param newPlayerDays       how long after sign-up (in 24-hour periods) a player counts as new
 * @param newPlayerMultiplier every reward of a new player is multiplied by this (1 turns it off)
 */
@ConfigurationProperties(prefix = "rewards")
public record RewardProperties(Boolean enabled, String zone, List<Long> series, Long firstWinBonus,
                               Integer newPlayerDays, Integer newPlayerMultiplier) {

    public RewardProperties {
        enabled = enabled == null || enabled;
        zone = zone == null || zone.isBlank() ? "Europe/Rome" : zone;
        series = series == null ? List.of(15L, 10L) : List.copyOf(series);
        firstWinBonus = firstWinBonus == null ? 5L : firstWinBonus;
        newPlayerDays = newPlayerDays == null ? 7 : newPlayerDays;
        newPlayerMultiplier = newPlayerMultiplier == null ? 2 : newPlayerMultiplier;

        try {
            ZoneId.of(zone);
        } catch (DateTimeException e) {
            throw new IllegalArgumentException("rewards.zone is not a valid time zone: " + zone, e);
        }
        if (series.stream().anyMatch(v -> v == null || v <= 0)) {
            throw new IllegalArgumentException("rewards.series must hold positive values: " + series);
        }
        if (firstWinBonus < 0) {
            throw new IllegalArgumentException("rewards.first-win-bonus must not be negative");
        }
        if (newPlayerDays < 0) {
            throw new IllegalArgumentException("rewards.new-player-days must not be negative");
        }
        if (newPlayerMultiplier < 1) {
            throw new IllegalArgumentException("rewards.new-player-multiplier must be at least 1");
        }
    }
}
