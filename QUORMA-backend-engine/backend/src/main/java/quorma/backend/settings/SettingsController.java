package quorma.backend.settings;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/me/settings")
@Tag(name = "Settings", description = "The player's own settings (sound, speed, accessibility, language), kept on the server so they follow the player to every device. Players only.")
public class SettingsController {

    private final SettingsService settings;

    public SettingsController(SettingsService settings) {
        this.settings = settings;
    }

    @GetMapping
    @Operation(operationId = "getMySettings", summary = "My settings",
            description = "The saved settings, or the defaults for a player who never saved (music 70, effects 80, not muted, speed `NORMAL`, battle speed 1, hands shown, no confirmation, no reduced motion, no high contrast, language `en`).")
    @ApiResponse(responseCode = "200", description = "The settings.",
            content = @Content(schema = @Schema(implementation = SettingsResponse.class)))
    public SettingsResponse mine(@AuthenticationPrincipal Jwt jwt) {
        return settings.get(UUID.fromString(jwt.getSubject()));
    }

    @PutMapping
    @Operation(operationId = "updateMySettings", summary = "Save my settings",
            description = "Replaces every field and answers with what was stored: send the whole object. `music` and `effects` 0 to 100, `speed` `SLOW`, `NORMAL` or `FAST`, `battleSpeed` 1 to 4, `language` `it` or `en`.")
    @ApiResponse(responseCode = "200", description = "The stored settings.",
            content = @Content(schema = @Schema(implementation = SettingsResponse.class)))
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors` = field -> {code, params}: validation.required, validation.volume.range, validation.speed.unknown, validation.battle_speed.range, validation.language.unknown.")
    public SettingsResponse update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SettingsRequest request) {
        return settings.replace(UUID.fromString(jwt.getSubject()), request);
    }
}
