package quorma.backend.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.hibernate.validator.constraints.Range;
import quorma.backend.common.ErrorCodes;

/** A positive amount gives credits, a negative one takes them away. The reason goes in the audit trail. */
public record CreditAdjustmentRequest(
        @NotNull(message = ErrorCodes.REQUIRED) @Range(min = -1_000_000, max = 1_000_000, message = ErrorCodes.AMOUNT_RANGE) Long amount,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 3, max = 200, message = ErrorCodes.REASON_SIZE) String reason) {
}
