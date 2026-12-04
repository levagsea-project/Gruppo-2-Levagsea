package quorma.backend.admin;

import org.springframework.http.HttpStatus;

/** An admin operation that cannot be done. The message is an {@code ErrorCodes} code. */
public class AdminException extends RuntimeException {

    private final HttpStatus status;

    public AdminException(HttpStatus status, String code) {
        super(code);
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }

    public String code() {
        return getMessage();
    }
}
