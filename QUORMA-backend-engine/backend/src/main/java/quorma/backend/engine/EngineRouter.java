package quorma.backend.engine;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Which engine plays what (docs/rules/VERSIONING.md, section 5).
 * <ul>
 *   <li>New matches, the card check and the simulation endpoint use only the current engine
 *       ({@code engine.service.url}, the {@link HttpGameEngine} bean), never an older one, even one that is up.</li>
 *   <li>A replay goes to the engine kept for the match's {@code engine_version} ({@code engine.replay-services}), or to
 *       the current engine when none is kept for it; with none kept the backend behaves as with one engine.</li>
 * </ul>
 * {@code ReplayGuard} asks the chosen engine what it is before any replay. To tell "the engine is down" (503) from "an
 * older version that is not active now" (409) when the current engine does not answer, the router remembers the
 * version the current engine reported the last time it answered ({@link #currentVersion()}); it asks once at startup,
 * in the background, so a stopped engine never delays the start.
 *
 * <p>{@code engine.replay-services} is {@code <engine version>=<address>} pairs separated by commas, for example
 * {@code 1.0.0-beta.1=http://engine-1-0-0-beta-1:8081}. It is read at startup and nothing is called then, so list every
 * version that may be brought up and start or stop their containers freely.
 */
@Component
public class EngineRouter {

    private static final Logger log = LoggerFactory.getLogger(EngineRouter.class);

    private final HttpGameEngine current;
    private final Map<String, HttpGameEngine> kept;
    private volatile String currentVersion;

    @Autowired
    public EngineRouter(
            HttpGameEngine current,
            @Value("${engine.replay-services:}") String replayServices,
            @Value("${engine.service.timeout:30s}") Duration timeout,
            @Value("${engine.service.connect-timeout:2s}") Duration connectTimeout) {
        this(current, parse(replayServices), url -> new HttpGameEngine(url, timeout, connectTimeout));
    }

    EngineRouter(HttpGameEngine current, Map<String, String> replayServices, Function<String, HttpGameEngine> client) {
        this.current = current;
        Map<String, HttpGameEngine> engines = new LinkedHashMap<>();
        replayServices.forEach((version, url) -> engines.put(version, client.apply(url)));
        this.kept = Collections.unmodifiableMap(engines);
        if (!replayServices.isEmpty()) {
            log.info("engines kept for replays: {}", replayServices);
        }
    }

    /** The engine that plays new matches. */
    public HttpGameEngine current() {
        return current;
    }

    /** The engine to replay a match recorded on {@code engineVersion}: the one kept for it, or the current one. */
    public HttpGameEngine forReplay(String engineVersion) {
        return kept.getOrDefault(engineVersion, current);
    }

    /** True when an engine is kept for {@code engineVersion} ({@code engine.replay-services}). */
    public boolean keeps(String engineVersion) {
        return kept.containsKey(engineVersion);
    }

    /** The versions with an engine kept for replays, in the order configured. */
    public Set<String> keptVersions() {
        return kept.keySet();
    }

    /**
     * {@code GET /engine/info} of the current engine, remembering its version.
     *
     * @throws EngineUnavailableException if the current engine does not answer
     */
    public EngineInfo currentInfo() {
        EngineInfo info = current.info();
        if (info != null && info.engineVersion() != null) {
            currentVersion = info.engineVersion();
        }
        return info;
    }

    /** The version the current engine reported the last time it answered; empty if it has not answered since startup. */
    public Optional<String> currentVersion() {
        return Optional.ofNullable(currentVersion);
    }

    /** Learns the current version at startup, off the main thread: a stopped engine must not delay the backend. */
    @EventListener(ApplicationReadyEvent.class)
    void learnCurrentVersion() {
        Thread.ofVirtual().name("engine-version").start(() -> {
            try {
                log.info("current engine: {}", currentInfo());
            } catch (RuntimeException e) {
                log.info("current engine not answering at startup ({}): its version will be learned at its first answer",
                        e.getMessage());
            }
        });
    }

    /** {@code 1.0.0-beta.1=http://a:8081, 1.0.0-beta.2=http://b:8081} → ordered map; a malformed entry stops the start. */
    static Map<String, String> parse(String spec) {
        Map<String, String> pairs = new LinkedHashMap<>();
        if (spec == null || spec.isBlank()) {
            return pairs;
        }
        for (String entry : spec.split(",")) {
            if (entry.isBlank()) {
                continue;
            }
            int eq = entry.indexOf('=');
            String version = eq < 0 ? "" : entry.substring(0, eq).strip();
            String url = eq < 0 ? "" : entry.substring(eq + 1).strip();
            if (version.isEmpty() || !(url.startsWith("http://") || url.startsWith("https://"))) {
                throw new IllegalStateException("engine.replay-services: '" + entry.strip()
                        + "' is not <engine version>=<http address>");
            }
            if (pairs.putIfAbsent(version, url) != null) {
                throw new IllegalStateException("engine.replay-services: engine version " + version + " is listed twice");
            }
        }
        return pairs;
    }
}
