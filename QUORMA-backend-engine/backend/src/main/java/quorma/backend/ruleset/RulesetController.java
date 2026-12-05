package quorma.backend.ruleset;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.catalogue.PreferredLocales;

@RestController
@Tag(name = "Game text", description = "Text a client shows, served localized. Public: needed before login.")
public class RulesetController {

    private final RulesetService ruleset;

    public RulesetController(RulesetService ruleset) {
        this.ruleset = ruleset;
    }

    @GetMapping("/ruleset")
    @Operation(operationId = "getRuleset", summary = "The active ruleset",
            description = "The rulebook split into sections and numbered rules: `version`, `hash` (SHA-256 of the Markdown), `note` (the status note), and `sections` in reading order, each with `number`, `anchor` (`s-7`), `title`, `parent` (the top section of a subsection), `summary` (its «In breve») and `rules`: `number` (`7.8`), `anchor` (`r-7.8`, a stable id to link to), `title` (the bold words an item opens with, may be null), `text` (Markdown, examples left out), `provisional` (it writes a number in square brackets, the mark of a value not yet set; false everywhere in the current rulebook) and `examples` (plain text, they add no rule). The language follows `Accept-Language`: the first one with a translation of the active version (Italian and English), Italian otherwise; `locale` says which. The Italian text is the one that applies. Section and rule numbers and anchors are the same in every language. No reference to a repository file. Public; `ETag` is the hash of the text sent (it differs per language), 304 on `If-None-Match`.")
    @ApiResponse(responseCode = "200", description = "The active ruleset.",
            content = @Content(schema = @Schema(implementation = Ruleset.class)))
    @ApiResponse(responseCode = "304", description = "The `If-None-Match` ETag is still current.")
    public ResponseEntity<Ruleset> get(@RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
                                       @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        Ruleset r = ruleset.active(PreferredLocales.parse(acceptLanguage));
        String etag = "\"" + r.hash() + "\"";
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(CacheControl.noCache())
                    .varyBy(HttpHeaders.ACCEPT_LANGUAGE).build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(CacheControl.noCache()).varyBy(HttpHeaders.ACCEPT_LANGUAGE).body(r);
    }
}
