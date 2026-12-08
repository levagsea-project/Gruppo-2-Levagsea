package quorma.backend.engine;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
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
 *   <li>A replay of the current version goes to the current engine. A replay of any other version goes to the engine of
 *       that version at its conventional address ({@code engine.replay-url}, by default
 *       {@code http://engine-<version with dots as dashes>:8081}), or to the address listed for it in
 *       {@code engine.replay-services} when there is one. Nothing is configured per version: starting a container with
 *       that name ({@code deploy/engine.sh up <version>}) makes its replays work, stopping it makes them answer 409.</li>
 * </ul>
 * The current version is asked of the current engine before every replay, so an engine replaced without restarting the
 * backend is seen at once; when the current engine does not answer, the version it reported last time is used
 * ({@link #currentVersion()}, also asked once at startup). While it is unknown (the current engine has not answered since
 * startup) every replay goes to the current engine, so the answer is the honest «engine down».
 */
@Component
public class EngineRouter {

    private static final Logger log = LoggerFactory.getLogger(EngineRouter.class);

    private final HttpGameEngine current;
    private final Map<String, HttpGameEngine> listed;
    private final String replayUrl;
    private final Function<String, HttpGameEngine> client;
    private final Map<String, HttpGameEngine> conventional = new ConcurrentHashMap<>();
    private volatile String currentVersion;

    @Autowired
    public EngineRouter(
            HttpGameEngine current,
            @Value("${engine.replay-services:}") String replayServices,
            @Value("${engine.replay-url:http://engine-{version}:8081}") String replayUrl,
            @Value("${engine.service.timeout:30s}") Duration timeout,
            @Value("${engine.service.connect-timeout:2s}") Duration connectTimeout) {
        this(current, parse(replayServices), replayUrl, url -> new HttpGameEngine(url, timeout, connectTimeout));
    }

    EngineRouter(HttpGameEngine current, Map<String, String> replayServices, String replayUrl,
                 Function<String, HttpGameEngine> client) {
        if (!replayUrl.contains("{version}")) {
            throw new IllegalStateException("engine.replay-url must contain {version}: " + replayUrl);
        }
        this.current = current;
        this.replayUrl = replayUrl;
        this.client = client;
        Map<String, HttpGameEngine> engines = new LinkedHashMap<>();
        replayServices.forEach((version, url) -> engines.put(version, client.apply(url)));
        this.listed = Collections.unmodifiableMap(engines);
        if (!replayServices.isEmpty()) {
            log.info("engines listed for replays: {}", replayServices);
        }
    }

    /** The engine that plays new matches. */
    public HttpGameEngine current() {
        return current;
    }

    /**
     * The engine to replay a match recorded on {@code engineVersion}: the one listed for it, the current one for the
     * current version (or while the current version is unknown), otherwise the one at the conventional address.
     */
    public HttpGameEngine forReplay(String engineVersion) {
        HttpGameEngine engine = listed.get(engineVersion);
        if (engine != null) {
            return engine;
        }
        String now = freshCurrentVersion();
        if (now == null || now.equals(engineVersion)) {
            return current;
        }
        return conventional.computeIfAbsent(engineVersion, v -> client.apply(addressOf(v)));
    }

    /** The conventional address of the engine of {@code engineVersion}, e.g. {@code http://engine-1-0-0-beta-1:8081}. */
    public String addressOf(String engineVersion) {
        return replayUrl.replace("{version}", slug(engineVersion));
    }

    /** {@code 1.0.0-beta.1} → {@code 1-0-0-beta-1}: what {@code deploy/engine.sh} names the container too. */
    static String slug(String engineVersion) {
        return engineVersion.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
    }

    /** The versions listed in {@code engine.replay-services}, in the order configured (usually none). */
    public Set<String> listedVersions() {
        return listed.keySet();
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

    /**
     * Asks the current engine its version again (a small local request), so an engine replaced without restarting the
     * backend is seen at once; when it does not answer, the version it reported last time (or null if none).
     */
    private String freshCurrentVersion() {
        try {
            currentInfo();
        } catch (RuntimeException e) {
            // the current engine is down: the last version it reported still tells old from current
        }
        return currentVersion;
    }

    /** Learns the current version at startup, off the main thread: a stopped engine must not delay the backend. */
    @EventListener(ApplicationReadyEvent.class)
    void learnCurrentVersion() {
        Thread.ofVirtual().name("engine-version").start(() -> {
            try {
                log.info("current engine: {}; other versions replay at {}", currentInfo(), replayUrl);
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
