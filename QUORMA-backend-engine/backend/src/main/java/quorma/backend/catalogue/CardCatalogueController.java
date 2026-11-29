package quorma.backend.catalogue;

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

@RestController
@Tag(name = "Game text", description = "Text a client shows, served localized. Public: needed before login.")
public class CardCatalogueController {

    private final CardCatalogueService catalogue;

    public CardCatalogueController(CardCatalogueService catalogue) {
        this.catalogue = catalogue;
    }

    @GetMapping("/cards")
    @Operation(operationId = "listCards", summary = "The public card catalogue",
            description = "Every card of the active snapshots that belongs to at least one released set (not a draft, `BOZZA`), by `cardCode`: faction, subfaction, kind, suit, rank, `tier` (creatures), printed `atk` and `def`, `name` and `flavour` in `textLocale` (`Accept-Language`, Italian as the fallback, per card), the released `sets` it belongs to and its `abilities` resolved as in the collection (`CardAbility`). Nothing of a draft is here, and no design data. Public; `ETag` is `revision`, 304 on `If-None-Match`.")
    @ApiResponse(responseCode = "200", description = "The released cards.",
            content = @Content(schema = @Schema(implementation = CardCatalogueService.Catalogue.class)))
    @ApiResponse(responseCode = "304", description = "The `If-None-Match` ETag is still current.")
    public ResponseEntity<CardCatalogueService.Catalogue> list(
            @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
            @RequestHeader(value = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch) {
        CardCatalogueService.Catalogue c = catalogue.released(PreferredLocales.parse(acceptLanguage));
        String etag = "\"" + c.revision() + "\"";
        if (etag.equals(ifNoneMatch)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(CacheControl.noCache()).build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(CacheControl.noCache()).body(c);
    }
}
