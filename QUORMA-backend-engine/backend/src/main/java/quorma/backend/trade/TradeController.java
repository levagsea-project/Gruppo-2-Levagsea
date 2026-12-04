package quorma.backend.trade;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import quorma.backend.catalogue.PreferredLocales;

@RestController
@RequestMapping("/trades")
@Tag(name = "Trades", description = "Card trades between friends. Players only. The card text of every trade follows Accept-Language.")
public class TradeController {

    private final TradeService service;

    public TradeController(TradeService service) {
        this.service = service;
    }

    @PostMapping
    @Operation(operationId = "createTrade", summary = "Propose a trade",
            description = "Offers some of my cards and asks for some of a friend's. The trade starts PENDING. 1 to 10 cards per side, at least one in total; at most 20 pending trades sent per player.")
    @ApiResponse(responseCode = "201", description = "The trade, PENDING.",
            content = @Content(schema = @Schema(implementation = TradeResponse.class)))
    @ApiResponse(responseCode = "400", description = "Body `code` + `errors` [{code, params}]: trade.empty, trade.too_many_cards, trade.card_not_owned (params: instanceId).")
    @ApiResponse(responseCode = "403", description = "Body `code` = trade.not_friends.")
    @ApiResponse(responseCode = "404", description = "Body `code` = user.not_found.")
    @ApiResponse(responseCode = "409", description = "Body `code`: trade.card_starter (a card of a starter deck), trade.card_in_defense_deck, trade.limit.")
    public ResponseEntity<TradeResponse> create(@AuthenticationPrincipal Jwt jwt,
        @RequestBody TradeRequest request,
        @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        UUID me = UUID.fromString(jwt.getSubject());
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(me, request, PreferredLocales.parse(acceptLanguage)));
    }

    @GetMapping
    @Operation(operationId = "listTrades", summary = "My trades",
            description = "Trades I proposed or received, newest first. Filter by status and role (SENT, RECEIVED); paginated with page and size (default 0 and 20, size at most 100).")
    @ApiResponse(responseCode = "200", description = "The page of trades.",
            content = @Content(array = @ArraySchema(schema = @Schema(implementation = TradeResponse.class))))
    @ApiResponse(responseCode = "400", description = "Body `code` + `errors`: trade.invalid_role (params: role).")
    public List<TradeResponse> list(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(required = false) TradeStatus status,
    @RequestParam(required = false) String role,
    @RequestParam(defaultValue = "0") int page,
    @RequestParam(defaultValue = "20") int size,
    @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return service.list(UUID.fromString(jwt.getSubject()), status, role, page, size,
                PreferredLocales.parse(acceptLanguage));
    }

    @GetMapping("{id}")
    @Operation(operationId = "getTrade", summary = "Get a trade",description = "Get a specific trade by its ID. Only the proposer and the recipient can read it.")
    @ApiResponse(responseCode = "200", description = "The trade.",
            content = @Content(schema = @Schema(implementation = TradeResponse.class)))
    @ApiResponse(responseCode = "404", description = "Body `code` = trade.not_found (also when the trade belongs to others).")
    public TradeResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return service.get(UUID.fromString(jwt.getSubject()), id, PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping("{id}/accept")
    @Operation(operationId = "acceptTrade", summary = "Accept a trade (recipient only)",
            description = "Swaps the ownership of every card in one transaction, takes the cards out of the decks and cancels the other pending trades that contain them. If a card has changed owner (trade.card_unavailable) or has joined a defense deck (trade.card_in_defense_deck), or is a starter card (trade.card_starter, a proposal made before they were blocked), the trade becomes CANCELLED.")
    @ApiResponse(responseCode = "200", description = "The trade, ACCEPTED.",
            content = @Content(schema = @Schema(implementation = TradeResponse.class)))
    @ApiResponse(responseCode = "403", description = "Body `code` = trade.not_friends: the two are no longer friends, and the trade becomes CANCELLED.")
    @ApiResponse(responseCode = "404", description = "Body `code` = trade.not_found (also when I am not the recipient).")
    @ApiResponse(responseCode = "409", description = "Body `code`: trade.not_pending, trade.card_unavailable, trade.card_in_defense_deck, trade.card_starter.")
    public TradeResponse accept(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return service.accept(UUID.fromString(jwt.getSubject()), id, PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping("{id}/decline")
    @Operation(operationId = "declineTrade", summary = "Decline a trade (recipient only)")
    @ApiResponse(responseCode = "200", description = "The trade, REJECTED.",
            content = @Content(schema = @Schema(implementation = TradeResponse.class)))
    @ApiResponse(responseCode = "404", description = "Body `code` = trade.not_found (also when I am not the recipient).")
    @ApiResponse(responseCode = "409", description = "Body `code` = trade.not_pending.")
    public TradeResponse decline(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return service.decline(UUID.fromString(jwt.getSubject()), id, PreferredLocales.parse(acceptLanguage));
    }

    @PostMapping ("{id}/cancel")
    @Operation(operationId = "cancelTrade", summary = "Cancel a trade (proposer only)")
    @ApiResponse(responseCode = "200", description = "The trade, CANCELLED.",
            content = @Content(schema = @Schema(implementation = TradeResponse.class)))
    @ApiResponse(responseCode = "404", description = "Body `code` = trade.not_found (also when I am not the proposer).")
    @ApiResponse(responseCode = "409", description = "Body `code` = trade.not_pending.")
    public TradeResponse cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage){
        return service.cancel(UUID.fromString(jwt.getSubject()), id, PreferredLocales.parse(acceptLanguage));
    }
}