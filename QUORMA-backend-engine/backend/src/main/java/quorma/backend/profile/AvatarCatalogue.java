package quorma.backend.profile;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The predefined avatars, from {@code data/profile/avatars.json} (copied into the jar at build time, read once at
 * startup). Each code is the id of a portrait the frontend draws, which reads the same file at its own build; the
 * first code is every new player's avatar. A missing, empty or malformed list stops the backend from starting.
 */
@Component
public class AvatarCatalogue {

    static final String RESOURCE = "profile/avatars.json";

    private final List<String> avatars;

    public AvatarCatalogue() {
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            this.avatars = parse(JsonMapper.builder().build().readTree(in));
        } catch (IOException e) {
            throw new UncheckedIOException(RESOURCE + " is missing from the classpath", e);
        }
    }

    static List<String> parse(JsonNode root) {
        JsonNode list = root == null ? null : root.get("avatars");
        if (list == null || !list.isArray() || list.isEmpty()) {
            throw new IllegalStateException(RESOURCE + ": avatars must list at least one avatar code");
        }
        List<String> codes = new ArrayList<>();
        for (JsonNode node : list) {
            String code = node.isString() ? node.asString() : null;
            if (code == null || !code.matches("^[a-z0-9_-]{1,32}$")) {
                throw new IllegalStateException(RESOURCE + ": \"" + node + "\" is not a valid code (a-z, 0-9, _ and -, up to 32)");
            }
            codes.add(code);
        }
        if (new HashSet<>(codes).size() != codes.size()) {
            throw new IllegalStateException(RESOURCE + ": avatars has a duplicate code");
        }
        return List.copyOf(codes);
    }

    /** Every code, in display order. */
    public List<String> avatars() {
        return avatars;
    }

    /** The avatar a new player gets: the first of the list. */
    public String defaultAvatar() {
        return avatars.get(0);
    }

    public boolean isKnown(String code) {
        return avatars.contains(code);
    }
}
