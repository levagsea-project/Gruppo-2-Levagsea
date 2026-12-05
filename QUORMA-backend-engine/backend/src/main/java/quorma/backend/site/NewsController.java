package quorma.backend.site;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.catalogue.PreferredLocales;

@RestController
@RequestMapping("/news")
@Tag(name = "News", description = "The game's news, public. Written by admins (`/admin/news`).")
public class NewsController {

    private final NewsService news;

    public NewsController(NewsService news) {
        this.news = news;
    }

    @GetMapping
    @Operation(operationId = "listNews", summary = "The latest news",
            description = "Published posts, newest first, `{items, page, size, total}` (`size` at most 50). Each item has `id`, `publishedAt`, `title`, `summary` (may be null) and `textLocale`, the language of the text: the first of `Accept-Language` that the post has, Italian as the fallback, never an error. `body` is null here: it is in the detail. Public.")
    @ApiResponse(responseCode = "200", description = "A page of posts (empty when there is no news)")
    public SitePage<NewsItem> list(
            @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 50") @RequestParam(name = "size", defaultValue = "10") int size) {
        return news.list(PreferredLocales.parse(acceptLanguage), page, size);
    }

    @GetMapping("/{id}")
    @Operation(operationId = "getNews", summary = "One news post",
            description = "A published post with its `body`, in the language of `Accept-Language` (Italian as the fallback). A post that does not exist or is not published yet is 404 `news.not_found`. Public.")
    @ApiResponse(responseCode = "200", description = "The post")
    @ApiResponse(responseCode = "404", description = "Body `code`: news.not_found", content = @Content)
    public NewsItem get(@PathVariable("id") UUID id,
                        @RequestHeader(value = HttpHeaders.ACCEPT_LANGUAGE, required = false) String acceptLanguage) {
        return news.get(id, PreferredLocales.parse(acceptLanguage));
    }
}
