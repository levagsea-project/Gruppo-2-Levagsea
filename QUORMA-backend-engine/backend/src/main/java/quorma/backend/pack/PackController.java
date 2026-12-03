package quorma.backend.pack;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.catalogue.PreferredLocales;

@RestController
@RequestMapping("/packs")
@Tag(name = "Packs", description = "Buying card packs with credits. Players only: admins do not play. "
        + "Errors carry a `code` (a key of the label files), never text for the player.")
public class PackController {

    private final PackService packs;

    public PackController(PackService packs) {
        this.packs = packs;
    }

    @GetMapping
    @Operation(summary = "List the pack types on sale", description = "Only the types on sale: their set is on sale and an admin has not closed the type. A closed type is simply not listed, so the list can be empty. Price, cards per Tier and the set each draws from."
        + " `name` is the type's name in the language asked for (null if it has none: then the label `pack.type.<code>`); a rarity's name is the label `game.tier.<tier>`.")
    public List<PackTypeResponse> list(@Parameter(description = "Language of the set name: the first language in the list that the set has, Italian as the fallback.") @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return packs.list(PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping("/open")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Buy and open a pack",
            description = "One atomic transaction: charges the price and adds the new cards to the collection. "
                    + "Sending the same Idempotency-Key again returns the same pack and charges nothing.")
    @ApiResponse(responseCode = "201", description = "Pack opened")
    @ApiResponse(responseCode = "400", description = "Body `code`: pack.unknown_type, pack.idempotency_key_invalid (missing or not a UUID), or validation.failed with `fieldErrors`")
    @ApiResponse(responseCode = "402", description = "Not enough credits. Body `code`: pack.insufficient_credits")
    @ApiResponse(responseCode = "404", description = "No card pool for that faction in the pack's set (or it cannot fill the pack). Body `code`: pack.no_pool")
    @ApiResponse(responseCode = "409", description = "The pack's set is not on sale. Body `code`: pack.not_on_sale")
    @ApiResponse(responseCode = "422", description = "Idempotency-Key already used for a different pack type or faction. Body `code`: pack.idempotency_key_reused")
    public PackOpenResponse open(@AuthenticationPrincipal Jwt jwt,
                                 @Parameter(description = "A UUID made by the client, new for every purchase and "
                                         + "repeated on every retry of that purchase")
                                 @RequestHeader("Idempotency-Key") UUID idempotencyKey,
                                 @Valid @RequestBody PackOpenRequest request,
                                 @Parameter(description = "Language of the card text (name, flavour, set names): the first language in the list that a card has, Italian as the fallback. The response says which language each text is in (`textLocale`).") @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return packs.open(UUID.fromString(jwt.getSubject()), idempotencyKey, request, PreferredLocales.parse(acceptLanguage));
    }
}
