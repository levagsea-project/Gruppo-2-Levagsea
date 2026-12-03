package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.match.SeriesKind;
import quorma.backend.match.SeriesStatus;
import quorma.backend.trade.TradeStatus;

@RestController
@RequestMapping("/admin")
@Tag(name = "Admin moderation", description = "Read-only views of every trade and series, for support. Admins only (covered by `/admin/**`). Nothing here changes data.")
public class AdminModerationController {

    private final AdminModerationService moderation;

    public AdminModerationController(AdminModerationService moderation) {
        this.moderation = moderation;
    }

    @GetMapping("/trades")
    @Operation(operationId = "listAdminTrades", summary = "Every trade",
            description = "Trades of all players, newest first, with how many cards each side puts in.")
    @ApiResponse(responseCode = "200", description = "A page of trades")
    public AdminPage<AdminTradeSummary> trades(
            @Parameter(description = "Only trades in this status") @RequestParam(name = "status", required = false) TradeStatus status,
            @Parameter(description = "Only trades where the proposer or the recipient has this text in the username") @RequestParam(name = "username", required = false) String username,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return moderation.trades(status, username, page, size);
    }

    @GetMapping("/trades/{id}")
    @Operation(operationId = "getAdminTrade", summary = "One trade with its cards",
            description = "The trade and each card instance in it, with the side it was on and who owns it now. After an accepted trade the offered cards belong to the recipient and the requested ones to the proposer: a card is never in two hands.")
    @ApiResponse(responseCode = "200", description = "The trade and its cards")
    @ApiResponse(responseCode = "404", description = "No such trade. Body `code`: trade.not_found", content = @Content)
    public AdminTradeDetail trade(@PathVariable("id") UUID id) {
        return moderation.trade(id);
    }

    @GetMapping("/matches")
    @Operation(operationId = "listAdminMatchSeries", summary = "Every series",
            description = "Series of all players, newest first: kind, status, outcome seen from player A and the number of games played. The turn by turn of a game is the players' own replay endpoint.")
    @ApiResponse(responseCode = "200", description = "A page of series")
    public AdminPage<AdminSeriesSummary> series(
            @Parameter(description = "Only series in this status") @RequestParam(name = "status", required = false) SeriesStatus status,
            @Parameter(description = "Only `CHALLENGE`, `MATCHMAKING` or `RANKED` series") @RequestParam(name = "kind", required = false) SeriesKind kind,
            @Parameter(description = "Only series where one of the players has this text in the username") @RequestParam(name = "username", required = false) String username,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return moderation.series(status, kind, username, page, size);
    }
}
