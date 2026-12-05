package quorma.backend.settings;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.hibernate.validator.constraints.Range;
import quorma.backend.common.ErrorCodes;

/** Every field is replaced. {@code speed} is {@code SLOW}, {@code NORMAL} or {@code FAST}; {@code language} is {@code it} or {@code en}. */
public record SettingsRequest(
        @NotNull(message = ErrorCodes.REQUIRED) @Range(min = 0, max = 100, message = ErrorCodes.VOLUME_RANGE) Integer music,
        @NotNull(message = ErrorCodes.REQUIRED) @Range(min = 0, max = 100, message = ErrorCodes.VOLUME_RANGE) Integer effects,
        @NotNull(message = ErrorCodes.REQUIRED) Boolean muteAll,
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "SLOW|NORMAL|FAST", message = ErrorCodes.SPEED_UNKNOWN) String speed,
        @NotNull(message = ErrorCodes.REQUIRED) @Range(min = 1, max = 4, message = ErrorCodes.BATTLE_SPEED_RANGE) Integer battleSpeed,
        @NotNull(message = ErrorCodes.REQUIRED) Boolean showHands,
        @NotNull(message = ErrorCodes.REQUIRED) Boolean confirmPlay,
        @NotNull(message = ErrorCodes.REQUIRED) Boolean reduceMotion,
        @NotNull(message = ErrorCodes.REQUIRED) Boolean highContrast,
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "it|en", message = ErrorCodes.LANGUAGE_UNKNOWN) String language) {
}
