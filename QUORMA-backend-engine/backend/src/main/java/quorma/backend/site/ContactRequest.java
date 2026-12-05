package quorma.backend.site;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import quorma.backend.common.ErrorCodes;

/**
 * A message from the contact form. {@code topic} is {@code ACCOUNT}, {@code PAYMENTS}, {@code PROBLEM} or {@code OTHER};
 * {@code subject} is optional. The limits mirror the CHECK constraints of {@code contact_messages}.
 */
public record ContactRequest(
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "ACCOUNT|PAYMENTS|PROBLEM|OTHER", message = ErrorCodes.TOPIC_UNKNOWN) String topic,
        @NotBlank(message = ErrorCodes.REQUIRED) @Email(regexp = "^[^@\\s]+@[^@\\s]+\\.[^@\\s.]{2,}$", message = ErrorCodes.EMAIL_INVALID) @Size(max = 254, message = ErrorCodes.EMAIL_MAX_LENGTH) String email,
        @Size(max = 120, message = ErrorCodes.SUBJECT_MAX_LENGTH) String subject,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 10, max = 4000, message = ErrorCodes.MESSAGE_SIZE) String message) {
}
