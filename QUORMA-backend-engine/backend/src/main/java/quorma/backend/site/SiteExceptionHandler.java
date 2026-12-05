package quorma.backend.site;

import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(basePackages = "quorma.backend.site")
public class SiteExceptionHandler {

    @ExceptionHandler(SiteException.class)
    public ResponseEntity<ProblemDetail> handle(SiteException e) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(e.status(), e.code());
        pd.setProperty("code", e.code());
        return ResponseEntity.status(e.status()).body(pd);
    }
}
