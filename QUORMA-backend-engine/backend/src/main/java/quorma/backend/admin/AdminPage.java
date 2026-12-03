package quorma.backend.admin;

import java.util.List;

/** One page of a list: {@code total} is the number of rows over all the pages. */
public record AdminPage<T>(List<T> items, int page, int size, long total) {

    static final int MAX_SIZE = 100;

    static int clampPage(int page) {
        return Math.max(0, page);
    }

    static int clampSize(int size) {
        return Math.min(MAX_SIZE, Math.max(1, size));
    }
}
