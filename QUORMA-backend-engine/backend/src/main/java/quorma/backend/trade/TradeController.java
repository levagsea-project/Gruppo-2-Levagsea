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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/trades")
@Tag(name = "Trades", description = "Card trades between friends. Players only.")
public class TradeController {

    private final TradeService service;

    public TradeController(TradeService service) {
        this.service = service;
    }

    @PostMapping
    @Operation(operationId = "createTrade", summary = "Propose a trade",
            description = "Offers some of my cards and asks for some of a friend's. The trade starts PENDING.")
    public ResponseEntity<TradeResponse> create(@AuthenticationPrincipal Jwt jwt,
        @RequestBody TradeRequest request) {
        UUID me = UUID.fromString(jwt.getSubject());
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(me, request));
    }

    @GetMapping
    @Operation(operationId = "listTrades", summary = "My trades",
            description = "Trades I proposed or received, newest first. Filter by status and role (SENT, RECEIVED).")
    public List<TradeResponse> list(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(required = false) TradeStatus status,
    @RequestParam(required = false) String role,
    @RequestParam(defaultValue = "0") int page,
    @RequestParam(defaultValue = "20") int size) {
        return service.list(UUID.fromString(jwt.getSubject()), status, role, page, size);
    }

    @GetMapping("{id}")
    @Operation(operationId = "getTrade", summary = "Get a trade",description = "Get a specific trade by its ID.")
    public TradeResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.get(UUID.fromString(jwt.getSubject()), id);
    }

    @PostMapping("{id}/accept")
    @Operation(operationId = "acceptTrade", summary = "Accept a trade(recipient only)")
    public TradeResponse accept(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.accept(UUID.fromString(jwt.getSubject()), id);
    }

    @PostMapping("{id}/decline")
    @Operation(operationId = "declineTrade", summary = "Decline a trade (recipient only)")
    public TradeResponse decline(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.decline(UUID.fromString(jwt.getSubject()), id);
    }

    @PostMapping ("{id}/cancel")
    @Operation(operationId = "cancelTrade", summary = "Cancel a trade (proposer only)")
    public TradeResponse cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id){
        return service.cancel(UUID.fromString(jwt.getSubject()), id);
    }
}