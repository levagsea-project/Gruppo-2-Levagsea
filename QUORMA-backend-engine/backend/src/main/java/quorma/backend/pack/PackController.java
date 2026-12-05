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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.catalogue.PreferredLocales;

@RestController
@RequestMapping("/packs")
@Tag(name = "Packs", description = "Buying card packs with credits and opening them. A pack can be bought and kept unopened "
        + "(POST /packs/buy, GET /packs/unopened, POST /packs/{packId}/open) or bought and opened in one call (POST /packs/open). "
        + "Players only: admins do not play. "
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

    @PostMapping("/buy")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(operationId = "buyPack", summary = "Buy a pack and keep it unopened",
            description = "Charges the price and stores the pack, unopened: no card is drawn yet. Open it later with POST /packs/{packId}/open; "
                    + "it is listed by GET /packs/unopened until then. The pack is sold only if its set can fill it now. "
                    + "Sending the same Idempotency-Key again returns the same pack and charges nothing.")
    @ApiResponse(responseCode = "201", description = "Pack bought")
    @ApiResponse(responseCode = "400", description = "Body `code`: pack.unknown_type, pack.idempotency_key_invalid (missing or not a UUID), or validation.failed with `fieldErrors`")
    @ApiResponse(responseCode = "402", description = "Not enough credits. Body `code`: pack.insufficient_credits")
    @ApiResponse(responseCode = "404", description = "No card pool for that faction in the pack's set (or it cannot fill the pack). Body `code`: pack.no_pool")
    @ApiResponse(responseCode = "409", description = "The pack's set is not on sale. Body `code`: pack.not_on_sale")
    @ApiResponse(responseCode = "422", description = "Idempotency-Key already used for a different pack type or faction. Body `code`: pack.idempotency_key_reused")
    public PackPurchaseResponse buy(@AuthenticationPrincipal Jwt jwt,
                                    @Parameter(description = "A UUID made by the client, new for every purchase and "
                                            + "repeated on every retry of that purchase")
                                    @RequestHeader("Idempotency-Key") UUID idempotencyKey,
                                    @Valid @RequestBody PackOpenRequest request,
                                    @Parameter(description = "Language of the set and pack type names") @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return packs.buy(UUID.fromString(jwt.getSubject()), idempotencyKey, request, PreferredLocales.parse(acceptLanguage));
    }

    @GetMapping("/unopened")
    @Operation(operationId = "listUnopenedPacks", summary = "My packs not opened yet",
            description = "The packs I bought and have not opened, oldest first. Empty when there are none.")
    @ApiResponse(responseCode = "200", description = "The unopened packs")
    public List<PackPurchaseResponse> unopened(@AuthenticationPrincipal Jwt jwt,
                                               @Parameter(description = "Language of the set and pack type names") @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return packs.unopened(UUID.fromString(jwt.getSubject()), PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping("/{packId}/open")
    @Operation(operationId = "openPack", summary = "Open a pack I bought",
            description = "Draws the cards of the pack and adds them to the collection, at no cost: the price was charged at the purchase. "
                    + "The cards come from the pack's set, in the active snapshot of its faction at this moment, as many per Tier as the type held "
                    + "when it was bought. Opening a pack that is already open returns the same cards again (whoever owns them now) and adds nothing.")
    @ApiResponse(responseCode = "200", description = "The cards of the pack")
    @ApiResponse(responseCode = "404", description = "Not one of my packs. Body `code`: pack.not_found; or the set cannot fill the pack now (it stays unopened). Body `code`: pack.no_pool")
    public PackOpenResponse openBought(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID packId,
                                       @Parameter(description = "Language of the card text (name, flavour, set names): the first language in the list that a card has, Italian as the fallback. The response says which language each text is in (`textLocale`).") @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return packs.openBought(UUID.fromString(jwt.getSubject()), packId, PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping("/open")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Buy and open a pack",
            description = "One atomic transaction: charges the price and adds the new cards to the collection. "
                    + "Sending the same Idempotency-Key again returns the same pack and charges nothing; the key of a pack bought "
                    + "with POST /packs/buy and not opened yet opens it.")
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
