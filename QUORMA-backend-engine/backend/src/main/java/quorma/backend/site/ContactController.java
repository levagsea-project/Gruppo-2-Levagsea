package quorma.backend.site;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/contact")
@Tag(name = "Contact", description = "The public contact form. Messages are read by admins in the backoffice (`/admin/contact`); nobody is mailed.")
public class ContactController {

    private final ContactService contact;

    public ContactController(ContactService contact) {
        this.contact = contact;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(operationId = "sendContactMessage", summary = "Send a message",
            description = "`topic` is `ACCOUNT`, `PAYMENTS`, `PROBLEM` or `OTHER`; `email` is where a reply would go (the site sends no mail, an admin writes back by hand); `subject` is optional (at most 120 characters); `message` 10 to 4,000 characters. Public, no login. One address may send 3 messages an hour and the whole site 100: more is 429 `contact.rate_limited`.")
    @ApiResponse(responseCode = "201", description = "Stored: the id of the message")
    @ApiResponse(responseCode = "400", description = "Body `code` = validation.failed, `fieldErrors`: validation.required, validation.topic.unknown, validation.email.invalid, validation.email.max_length, validation.subject.max_length, validation.message.size", content = @Content)
    @ApiResponse(responseCode = "429", description = "Body `code`: contact.rate_limited", content = @Content)
    public ContactReceipt send(@Valid @RequestBody ContactRequest request) {
        return contact.submit(request);
    }
}
