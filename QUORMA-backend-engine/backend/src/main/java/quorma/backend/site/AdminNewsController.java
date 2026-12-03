package quorma.backend.site;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/admin/news")
@Tag(name = "Admin news", description = "Write the game's news. Admins only (covered by `/admin/**`). Readers see them at `GET /news`.")
public class AdminNewsController {

    private final NewsService news;

    public AdminNewsController(NewsService news) {
        this.news = news;
    }

    @GetMapping
    @Operation(operationId = "listAdminNews", summary = "Every post, with every language",
            description = "Newest date first, including posts not published yet (`published: false`). `{items, page, size, total}`.")
    @ApiResponse(responseCode = "200", description = "A page of posts")
    public SitePage<AdminNews> list(@RequestParam(name = "page", defaultValue = "0") int page,
                                    @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        return news.adminList(page, size);
    }

    @GetMapping("/{id}")
    @Operation(operationId = "getAdminNews", summary = "One post with every language")
    @ApiResponse(responseCode = "200", description = "The post")
    @ApiResponse(responseCode = "404", description = "Body `code`: news.not_found", content = @Content)
    public AdminNews get(@PathVariable("id") UUID id) {
        return news.adminGet(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(operationId = "createNews", summary = "Write a post",
            description = "`texts` is by language tag (`it`, `en`, `pt-BR`) with `{title, summary, body}` (`title` 1 to 120 characters, `summary` at most 500, `body` at most 20,000; the last two may be left out). Italian is required: it is what every other language falls back to. `publishedAt` left out means now; a date in the future hides the post until then.")
    @ApiResponse(responseCode = "201", description = "The post as stored")
    @ApiResponse(responseCode = "400", description = "`validation.failed` with `fieldErrors`, or `news.italian_required`, or `news.locale_invalid` for a key that is not a language tag", content = @Content)
    public AdminNews create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody NewsRequest request) {
        return news.create(UUID.fromString(jwt.getSubject()), request);
    }

    @PutMapping("/{id}")
    @Operation(operationId = "updateNews", summary = "Replace a post",
            description = "Replaces the texts (a language left out is removed; Italian stays required). `publishedAt` left out keeps the date.")
    @ApiResponse(responseCode = "200", description = "The post as stored")
    @ApiResponse(responseCode = "400", description = "As for creating", content = @Content)
    @ApiResponse(responseCode = "404", description = "Body `code`: news.not_found", content = @Content)
    public AdminNews update(@PathVariable("id") UUID id, @Valid @RequestBody NewsRequest request) {
        return news.replace(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(operationId = "deleteNews", summary = "Delete a post")
    @ApiResponse(responseCode = "204", description = "Deleted")
    @ApiResponse(responseCode = "404", description = "Body `code`: news.not_found", content = @Content)
    public void delete(@PathVariable("id") UUID id) {
        news.delete(id);
    }
}
