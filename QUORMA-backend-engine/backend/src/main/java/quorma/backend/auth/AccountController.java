package quorma.backend.auth;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/me")
@Tag(name = "Account", description = "A player changes their own email or password; an admin only its own password. Both ask for the current password.")
public class AccountController {

    private final AccountService account;

    public AccountController(AccountService account) {
        this.account = account;
    }

    @PutMapping("/password")
    @Operation(operationId = "changeMyPassword", summary = "Change my password",
            description = "Players and admins. `currentPassword` and `newPassword` (8 to 72 characters, at most 72 bytes in UTF-8, as at registration). Every token issued before the change is refused from now on (401 on the next call), the one sent with this request too. The answer is a **new token** for this session, with the same body as login: the client must store it in place of the old one, or the player is logged out at the next call. Other devices must log in again.")
    @ApiResponse(responseCode = "200", description = "A new token (same body as login). Replace the stored token with it.",
            content = @Content(schema = @Schema(implementation = AuthResponse.class)))
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors` = field -> {code, params}: validation.required, validation.password.size, validation.max_utf8_bytes.")
    @ApiResponse(responseCode = "403", description = "Body `code` = auth.current_password_wrong. The token is fine: do not log the player out.")
    public AuthResponse changePassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangePasswordRequest request) {
        return account.changePassword(UUID.fromString(jwt.getSubject()), request);
    }

    @PutMapping("/email")
    @Operation(operationId = "changeMyEmail", summary = "Change my email",
            description = "Players only. `email` (the registration rules) and `currentPassword`. Answers `{email}` as stored. The new address is not verified: the backend sends no email. Writing the current address again is accepted.")
    @ApiResponse(responseCode = "200", description = "The email as stored.",
            content = @Content(schema = @Schema(implementation = EmailResponse.class)))
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors` = field -> {code, params}: validation.required, validation.email.invalid, validation.email.max_length.")
    @ApiResponse(responseCode = "403", description = "Body `code` = auth.current_password_wrong. The token is fine: do not log the player out.")
    @ApiResponse(responseCode = "409", description = "Body `code` = auth.email_taken: another account has that address (case-insensitive).")
    public EmailResponse changeEmail(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangeEmailRequest request) {
        return new EmailResponse(account.changeEmail(UUID.fromString(jwt.getSubject()), request));
    }
}
