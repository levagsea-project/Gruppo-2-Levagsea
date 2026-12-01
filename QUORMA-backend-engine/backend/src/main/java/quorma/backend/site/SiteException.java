package quorma.backend.site;

import org.springframework.http.HttpStatus;

/** A news or contact operation that cannot be done. The message is an {@code ErrorCodes} code. */
public class SiteException extends RuntimeException {

    private final HttpStatus status;

    public SiteException(HttpStatus status, String code) {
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
