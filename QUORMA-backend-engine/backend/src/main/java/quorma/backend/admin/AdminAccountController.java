package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/admins")
@Tag(name = "Admin accounts", description = "An admin creates another admin, or gives one who forgot it a new password. Admins only (covered by `/admin/**`). The list of admins is `GET /admin/users?role=ADMIN`.")
public class AdminAccountController {

    private final AdminAccountService accounts;
    private final AdminUserService users;

    public AdminAccountController(AdminAccountService accounts, AdminUserService users) {
        this.accounts = accounts;
        this.users = users;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(operationId = "createAdmin", summary = "Create an admin",
            description = "`username`, `email` and `password` follow the registration rules; `reason` (3 to 200 characters) goes in the audit trail as an `ADMIN_CREATED` row. The new admin has no credits and no cards, logs in with `POST /auth/login`, and should change the password at once with `PUT /me/password`. Admins cannot register through the API: this is the only way to add one after the first, which the backend creates at startup from `QUORMA_ADMIN_*`.")
    @ApiResponse(responseCode = "201", description = "The new admin account")
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors` = field -> {code, params}: validation.required, validation.username.pattern, validation.name.not_allowed, validation.email.invalid, validation.email.max_length, validation.password.size, validation.max_utf8_bytes, validation.reason.size.", content = @Content)
    @ApiResponse(responseCode = "409", description = "Another account has the username (auth.username_taken) or the email (auth.email_taken), case-insensitive.", content = @Content)
    public AdminUserDetail create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AdminCreateRequest request) {
        UUID id = accounts.createBy(UUID.fromString(jwt.getSubject()), request);
        return users.get(id);
    }

    @PutMapping("/{id}/password")
    @Operation(operationId = "resetAdminPassword", summary = "Give another admin a new password",
            description = "For an admin who forgot the password. `password` follows the registration rules; `reason` (3 to 200 characters) goes in the audit trail as an `ADMIN_PASSWORD_RESET` row. Every session the other admin has open ends at once (401 on the next call). Tell them the new password by another channel: they should change it at the next login with `PUT /me/password`. Not for the caller's own account, which uses `PUT /me/password` with the current password.")
    @ApiResponse(responseCode = "200", description = "The admin account")
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors` = field -> {code, params}: validation.required, validation.password.size, validation.max_utf8_bytes, validation.reason.size.", content = @Content)
    @ApiResponse(responseCode = "404", description = "No such account. Body `code`: user.not_found", content = @Content)
    @ApiResponse(responseCode = "409", description = "A player or the system account (admin.not_an_admin), or the caller's own account (admin.own_password)", content = @Content)
    public AdminUserDetail resetPassword(@AuthenticationPrincipal Jwt jwt, @PathVariable("id") UUID id,
                                         @Valid @RequestBody AdminPasswordResetRequest request) {
        accounts.resetPassword(UUID.fromString(jwt.getSubject()), id, request);
        return users.get(id);
    }
}
