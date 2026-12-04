package quorma.backend.match;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/ranked")
@Tag(name = "Ranked", description = "Matchmaking that moves a rating. Players only: admins do not play. "
        + "Errors carry a `code` (a key of the label files), never text.")
public class RankedController {

    private final RankedService ranked;

    public RankedController(RankedService ranked) {
        this.ranked = ranked;
    }

    @PostMapping
    @Operation(operationId = "playRanked", summary = "Play a ranked series", description = "As `POST /matchmaking` "
            + "(same request, response, opponents and defense decks), but of the random players that can be picked the one "
            + "with the closest rating is tried first, and both ratings change. `ratingChange` of the series is what I "
            + "gained or lost. The opponent gains or loses half of what the same result would give to a player who "
            + "started the series.")
    @ApiResponse(responseCode = "200", description = "The series that was played")
    @ApiResponse(responseCode = "400", description = "challenge.decks_invalid or engine.input_invalid")
    @ApiResponse(responseCode = "404", description = "matchmaking.no_opponent (nobody can be picked now), or deck.not_found", content = @Content)
    @ApiResponse(responseCode = "409", description = "deck.outdated or deck.defense_required")
    @ApiResponse(responseCode = "503", description = "The engine is down or too slow. Body `code`: engine.unavailable")
    public SeriesResponse play(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MatchmakingRequest request) {
        return ranked.play(UUID.fromString(jwt.getSubject()), request);
    }

    @GetMapping("/me")
    @Operation(operationId = "getMyRating", summary = "My rating", description = "A player starts at 1000; the rating never goes below 0.")
    @ApiResponse(responseCode = "200", description = "My current rating")
    public RatingResponse me(@AuthenticationPrincipal Jwt jwt) {
        return new RatingResponse(ranked.rating(UUID.fromString(jwt.getSubject())));
    }
}
