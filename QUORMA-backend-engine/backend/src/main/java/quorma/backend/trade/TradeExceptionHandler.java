package quorma.backend.trade;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(assignableTypes = TradeController.class)
public class TradeExceptionHandler {
    
    @ExceptionHandler(TradeException.class)
    public ResponseEntity<ProblemDetail> handle(TradeException e) {
        ProblemDetail body = ProblemDetail.forStatusAndDetail(e.getStatus(), e.getCode());
        body.setProperty("code", e.getCode());
        if (e.getStatus() == HttpStatus.BAD_REQUEST){
            body.setProperty("errors",
            List.of(Map.of("code", e.getCode(), "params", e.getParams())));
        }
        return ResponseEntity.status(e.getStatus()).body(body);
    }

    
}
