package quorma.backend.friend;

import java.util.Map;

import org.springframework.http.HttpStatus;

public class FriendException extends RuntimeException {
    private final HttpStatus status;
    private final Map<String, Object> params;

    public FriendException(HttpStatus status, String message) {
        this(status, message, Map.of());
    }

    public FriendException(HttpStatus status, String message, Map<String, Object> params) {
        super(message);
        this.status = status;
        this.params = params;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return getMessage();
    }

    public Map<String, Object> getParams() {
        return params;
    }
}
