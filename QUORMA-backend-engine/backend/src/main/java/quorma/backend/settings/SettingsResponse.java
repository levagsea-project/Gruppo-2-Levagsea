package quorma.backend.settings;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * A player's settings. {@code music} and {@code effects} are volumes from 0 to 100; {@code speed} the pace of the turns
 * ({@code SLOW}, {@code NORMAL}, {@code FAST}); {@code battleSpeed} the replay multiplier (1 to 4, the web app offers 1, 2
 * and 4); {@code language} the site language ({@code it} or {@code en}).
 */
public record SettingsResponse(
        int music,
        int effects,
        boolean muteAll,
        @Schema(allowableValues = {"SLOW", "NORMAL", "FAST"}) String speed,
        int battleSpeed,
        boolean showHands,
        boolean confirmPlay,
        boolean reduceMotion,
        boolean highContrast,
        @Schema(allowableValues = {"it", "en"}) String language) {

    /** What a player who never saved has. English is the language of a first visit. */
    public static final SettingsResponse DEFAULTS =
            new SettingsResponse(70, 80, false, "NORMAL", 1, true, false, false, false, "en");
}
