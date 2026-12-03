package quorma.backend.trade;

import java.util.Map;

import org.springframework.http.HttpStatus;

public class TradeException extends RuntimeException {
    private final HttpStatus status;
    private final Map<String, Object> params;

    public TradeException(HttpStatus status, String message) {
        this(status, message, Map.of());
    }

    public TradeException(HttpStatus status, String message, Map<String, Object> params) {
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
