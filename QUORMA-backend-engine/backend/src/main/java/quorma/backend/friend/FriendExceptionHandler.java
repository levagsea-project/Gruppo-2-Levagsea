package quorma.backend.friend;

import java.util.List;
import java.util.Map;

import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import quorma.backend.common.ErrorCodes;

@RestControllerAdvice(assignableTypes = FriendController.class)
public class FriendExceptionHandler {

    @ExceptionHandler(FriendException.class)
    public ResponseEntity<ProblemDetail> handle(FriendException e) {
        ProblemDetail body = ProblemDetail.forStatusAndDetail(e.getStatus(), e.getCode());
        body.setProperty("code", e.getCode());
        if (e.getStatus() == HttpStatus.BAD_REQUEST) {
            body.setProperty("errors", List.of(Map.of("code", e.getCode(), "params", e.getParams())));
        }
        return ResponseEntity.status(e.getStatus()).body(body);
    }

    /** Two changes to the same request or trade at once (accept against cancel, for instance): the second is refused. */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ProblemDetail> handle(OptimisticLockingFailureException e) {
        return handle(new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_REQUEST_NOT_PENDING));
    }
}
