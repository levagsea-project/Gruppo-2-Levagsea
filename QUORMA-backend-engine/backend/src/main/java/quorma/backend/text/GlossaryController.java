package quorma.backend.text;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Locale;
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
public class GlossaryController {

    private final GlossaryService glossary;

    public GlossaryController(GlossaryService glossary) {
        this.glossary = glossary;
    }

    @GetMapping("/glossary")
    @Operation(operationId = "getGlossary", summary = "The game vocabulary with its public numbers",
            description = "Every keyword and Evolution with its default values, the poker hands with their spill multiplier, the suit synergies' numbers and a few globals (starting life, the damage reduction floor). A keyword or Evolution is `{id, kind, nameKey, textKey, shortKey, variant, values}`: show `labels[textKey]` from `GET /labels/{locale}` with each `{name}` replaced by `values[name]` (already formatted for the language of `Accept-Language`, only the number format depends on it). A card may write its own params; the card responses send the same shape resolved for that card. Only public values leave the backend: design fields (stat costs, ranges, simulation results) are not here. Public; `ETag` and 304 as for the labels.")
    @ApiResponse(responseCode = "200", description = "The glossary, numbers in the format of the language.",
            content = @Content(schema = @Schema(implementation = Glossary.class)))
    @ApiResponse(responseCode = "304", description = "The `If-None-Match` ETag is still current.")
    public ResponseEntity<Glossary> get(@RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
                                        @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        Glossary g = glossary.glossary(Locale.forLanguageTag(PreferredLocales.parse(acceptLanguage).candidates().get(0)));
        String etag = "\"" + g.revision() + "\"";
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(CacheControl.noCache()).build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(CacheControl.noCache()).body(g);
    }
}
