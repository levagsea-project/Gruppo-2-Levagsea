package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

@RestController
@RequestMapping("/admin/me")
@Tag(name = "Admin account", description = "The backoffice's view of the signed-in admin. Admins only (covered by `/admin/**`).")
public class AdminMeController {

    private final UserRepository users;

    public AdminMeController(UserRepository users) {
        this.users = users;
    }

    @GetMapping
    @Operation(operationId = "getAdminMe", summary = "Who am I",
            description = "The signed-in admin. A player gets 403 and no token 401, so a client can tell at once whether it may show the backoffice.")
    @ApiResponse(responseCode = "200", description = "The admin's id, username, email and role (`ADMIN`)")
    public AdminMeResponse me(@AuthenticationPrincipal Jwt jwt) {
        UUID id = UUID.fromString(jwt.getSubject());
        User user = users.findById(id)
                .orElseThrow(() -> new IllegalStateException("user " + id + " from a valid JWT not found"));
        return new AdminMeResponse(user.getId(), user.getUsername(), user.getEmail(), user.getRole().name());
    }
}
