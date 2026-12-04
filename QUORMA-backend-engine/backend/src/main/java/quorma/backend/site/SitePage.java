package quorma.backend.site;

import java.util.List;

/** One page of a list: {@code total} is the number of rows over all the pages. */
public record SitePage<T>(List<T> items, int page, int size, long total) {

    static int clampPage(int page) {
        return Math.max(0, page);
    }

    static int clampSize(int size, int max) {
        return Math.min(max, Math.max(1, size));
    }
}
