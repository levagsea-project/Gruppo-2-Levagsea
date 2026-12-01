package quorma.backend.site;

import java.time.Instant;
import java.util.UUID;

/** A published news post in the language asked ({@code textLocale} says which one; Italian is the fallback). {@code body} is only in the detail. */
public record NewsItem(UUID id, Instant publishedAt, String title, String summary, String body, String textLocale) {
}
