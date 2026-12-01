package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/audit")
@Tag(name = "Admin audit", description = "What admins did to accounts. Admins only (covered by `/admin/**`).")
public class AdminAuditController {

    private final AdminAuditService audit;

    public AdminAuditController(AdminAuditService audit) {
        this.audit = audit;
    }

    @GetMapping
    @Operation(operationId = "listAdminActions", summary = "Actions taken on accounts",
            description = "Credit adjustments, account disabling and enabling, newest first, with who did it and why. Catalogue publishes have their own history (`GET /admin/catalogue/publications`).")
    @ApiResponse(responseCode = "200", description = "A page of actions")
    public AdminPage<AdminActionResponse> list(
            @Parameter(description = "Only the actions on this player (id)") @RequestParam(name = "userId", required = false) UUID userId,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return audit.list(userId, page, size);
    }
}
