package quorma.backend.text;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.common.ErrorCodes;

@RestController
@Tag(name = "Game text", description = "Text a client shows, served localized. Public: needed before login.")
public class LabelController {

    private final LabelService labels;

    public LabelController(LabelService labels) {
        this.labels = labels;
    }

    @GetMapping("/labels/{locale}")
    @Operation(operationId = "getLabels", summary = "Every label of a language",
            description = "A flat map `\"dotted.key\": \"text\"`, with `{placeholders}` the client fills (error codes, `game.*` vocabulary, keywords and Evolutions). A key the language lacks is the Italian text, so the map is always complete. `revision` changes when any text does. The response has an `ETag`: send it back as `If-None-Match` to get 304. Public. `en-US` is read as `en` when there is no exact file.")
    @ApiResponse(responseCode = "200", description = "The labels of the language.",
            content = @Content(schema = @Schema(implementation = Labels.class)))
    @ApiResponse(responseCode = "304", description = "The `If-None-Match` ETag is still current.")
    @ApiResponse(responseCode = "404", description = "Body `code` = labels.locale_unknown.")
    public ResponseEntity<?> get(@PathVariable String locale,
                                 @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        var found = labels.find(locale);
        if (found.isEmpty()) {
            ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ErrorCodes.LABELS_LOCALE_UNKNOWN);
            pd.setProperty("code", ErrorCodes.LABELS_LOCALE_UNKNOWN);
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(pd);
        }
        Labels l = found.get();
        String etag = "\"" + l.revision() + "\"";
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(CacheControl.noCache()).build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(CacheControl.noCache()).body(l);
    }
}
