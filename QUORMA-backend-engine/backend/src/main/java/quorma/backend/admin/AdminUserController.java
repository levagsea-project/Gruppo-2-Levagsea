package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.user.Role;

@RestController
@RequestMapping("/admin/users")
@Tag(name = "Admin users", description = "Accounts, their credit ledger and the two things an admin can do to a player: close the account and move credits by hand. Admins only (covered by `/admin/**`). Every change is written to the audit trail (`GET /admin/audit`).")
public class AdminUserController {

    private final AdminUserService users;

    public AdminUserController(AdminUserService users) {
        this.users = users;
    }

    @GetMapping
    @Operation(operationId = "listAdminUsers", summary = "Search accounts",
            description = "Accounts newest first. `q` matches username, display name and email (part of the text, any case).")
    @ApiResponse(responseCode = "200", description = "A page of accounts")
    public AdminPage<AdminUserSummary> list(
            @Parameter(description = "Text to find in the username, display name or email") @RequestParam(name = "q", required = false) String q,
            @Parameter(description = "Only `PLAYER` or only `ADMIN` accounts") @RequestParam(name = "role", required = false) Role role,
            @Parameter(description = "`true` only disabled accounts, `false` only active ones") @RequestParam(name = "disabled", required = false) Boolean disabled,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return users.list(q, role, disabled, page, size);
    }

    @GetMapping("/{id}")
    @Operation(operationId = "getAdminUser", summary = "One account",
            description = "The account with its balance and how much it owns and did: cards, decks, packs bought (opened or not), series and trades.")
    @ApiResponse(responseCode = "200", description = "The account")
    @ApiResponse(responseCode = "404", description = "No such account. Body `code`: user.not_found", content = @Content)
    public AdminUserDetail get(@PathVariable("id") UUID id) {
        return users.get(id);
    }

    @GetMapping("/{id}/ledger")
    @Operation(operationId = "getAdminUserLedger", summary = "A player's credit ledger",
            description = "Every credit movement of the account, newest first: registration bonus, pack purchases, trades, rewards and adjustments, each with the balance it left and what caused it.")
    @ApiResponse(responseCode = "200", description = "A page of ledger rows")
    @ApiResponse(responseCode = "404", description = "No such account. Body `code`: user.not_found", content = @Content)
    public AdminPage<LedgerEntryResponse> ledger(@PathVariable("id") UUID id,
                                                 @RequestParam(name = "page", defaultValue = "0") int page,
                                                 @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return users.ledger(id, page, size);
    }

    @PutMapping("/{id}/status")
    @Operation(operationId = "setAdminUserStatus", summary = "Close or reopen a player's account",
            description = "`disabled: true` refuses the player's login (403 `auth.account_disabled`), ends every session already open and takes the player out of matchmaking; `false` reopens the account. Asking for the state the account already has changes nothing. Players only.")
    @ApiResponse(responseCode = "200", description = "The account as it is now")
    @ApiResponse(responseCode = "404", description = "No such account. Body `code`: user.not_found", content = @Content)
    @ApiResponse(responseCode = "409", description = "An admin account. Body `code`: admin.not_a_player", content = @Content)
    public AdminUserDetail setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable("id") UUID id,
                                     @Valid @RequestBody AccountStatusRequest request) {
        return users.setDisabled(UUID.fromString(jwt.getSubject()), id, request.disabled(), request.reason());
    }

    @PostMapping("/{id}/credits")
    @Operation(operationId = "adjustAdminUserCredits", summary = "Give or take credits",
            description = "A positive `amount` gives credits, a negative one takes them (between -1,000,000 and 1,000,000, not zero). One ledger row of type `ADJUSTMENT` and one audit row are written together with the new balance. Players only; the balance cannot go below zero.")
    @ApiResponse(responseCode = "200", description = "The account with its new balance")
    @ApiResponse(responseCode = "400", description = "Amount zero. Body `code`: admin.amount_zero (a bad shape is validation.failed)", content = @Content)
    @ApiResponse(responseCode = "404", description = "No such account. Body `code`: user.not_found", content = @Content)
    @ApiResponse(responseCode = "409", description = "An admin account (admin.not_a_player) or a balance that would go negative (admin.balance_negative)", content = @Content)
    public AdminUserDetail adjustCredits(@AuthenticationPrincipal Jwt jwt, @PathVariable("id") UUID id,
                                         @Valid @RequestBody CreditAdjustmentRequest request) {
        return users.adjustCredits(UUID.fromString(jwt.getSubject()), id, request.amount(), request.reason());
    }
}
