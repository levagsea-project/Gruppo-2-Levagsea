package quorma.backend.site;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.common.ErrorCodes;

@RestController
@RequestMapping("/admin/contact")
@Tag(name = "Admin contact", description = "The messages of the contact form. Admins only (covered by `/admin/**`).")
public class AdminContactController {

    private final ContactService contact;

    public AdminContactController(ContactService contact) {
        this.contact = contact;
    }

    @GetMapping
    @Operation(operationId = "listAdminContactMessages", summary = "Contact messages",
            description = "Newest first, `{items, page, size, total}`. `status` `NEW` shows what nobody has handled yet.")
    @ApiResponse(responseCode = "200", description = "A page of messages")
    public SitePage<AdminContactMessage> list(
            @Parameter(description = "`NEW` or `HANDLED`") @RequestParam(name = "status", required = false) String status,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        if (status != null && !status.equals("NEW") && !status.equals("HANDLED")) {
            throw new SiteException(HttpStatus.BAD_REQUEST, ErrorCodes.STATUS_UNKNOWN);
        }
        return contact.list(status, page, size);
    }

    @GetMapping("/{id}")
    @Operation(operationId = "getAdminContactMessage", summary = "One contact message")
    @ApiResponse(responseCode = "200", description = "The message")
    @ApiResponse(responseCode = "404", description = "Body `code`: contact.not_found", content = @Content)
    public AdminContactMessage get(@PathVariable("id") UUID id) {
        return contact.get(id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(operationId = "deleteAdminContactMessage", summary = "Delete a contact message",
            description = "For a sender who asks to be forgotten, or spam. Messages are also deleted by themselves: handled ones 90 days after they were handled, unhandled ones after 365 days.")
    @ApiResponse(responseCode = "204", description = "Deleted")
    @ApiResponse(responseCode = "404", description = "Body `code`: contact.not_found", content = @Content)
    public void delete(@PathVariable("id") UUID id) {
        contact.delete(id);
    }

    @PutMapping("/{id}/status")
    @Operation(operationId = "setAdminContactStatus", summary = "Mark a message handled, or new again",
            description = "`HANDLED` records the admin and the time (the first time only); `NEW` clears them. The same status again changes nothing.")
    @ApiResponse(responseCode = "200", description = "The message as it is now")
    @ApiResponse(responseCode = "404", description = "Body `code`: contact.not_found", content = @Content)
    public AdminContactMessage setStatus(@AuthenticationPrincipal Jwt jwt, @PathVariable("id") UUID id,
                                         @Valid @RequestBody ContactStatusRequest request) {
        return contact.setStatus(UUID.fromString(jwt.getSubject()), id, request.status());
    }
}
