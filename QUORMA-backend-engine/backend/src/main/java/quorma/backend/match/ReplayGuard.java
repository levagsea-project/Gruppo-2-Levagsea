package quorma.backend.match;

import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import quorma.backend.common.ErrorCodes;
import quorma.backend.engine.EngineInfo;
import quorma.backend.engine.EngineInfoSource;
import quorma.backend.engine.EngineRouter;
import quorma.backend.engine.EngineUnavailableException;

/**
 * Replay safety: a match is stored as a recipe (decks, seed, ruleset and engine versions, the SHA-256 of the result), and
 * a replay recomputes it. That is only meaningful on the engine build and the rule pack that played it, so before any
 * replay, call {@link #requireSameEngine}: it asks the engine that would replay the match ({@link EngineRouter#forReplay})
 * what it is and fails with a clear, typed error instead of producing another match that merely looks like a replay.
 *
 * <p>Two refusals, so a player knows whether to wait (docs/rules/VERSIONING.md, section 5):
 * <ul>
 *   <li><b>The engine is down</b>: {@link EngineUnavailableException} (503 {@code engine.unavailable}), only when the
 *       match is of the current version, or of a version the backend cannot place because the current engine has not
 *       answered since startup.</li>
 *   <li><b>An older version that is not active now</b>: 409 {@code replay.engine_version_mismatch}, when the engine kept
 *       for that version is stopped, when no engine is kept for it and the current engine is another version (even if
 *       the current one is down: its last known version tells), or when the address kept for it answers as another
 *       version. Another rule pack on the right engine version is 409 {@code replay.ruleset_mismatch}.</li>
 * </ul>
 * The engine enforces the same from its side (an input naming {@code engine_version} and {@code ruleset_hash} that are
 * not its own is refused), so this check is the clear error, not the only protection.
 */
@Component
public class ReplayGuard {

    /** What the guard needs to know about the engines. */
    interface Engines {
        boolean keeps(String engineVersion);

        EngineInfoSource kept(String engineVersion);

        /** @throws EngineUnavailableException if the current engine does not answer */
        EngineInfo currentInfo();

        Optional<String> currentVersion();
    }

    private final Engines engines;

    @Autowired
    public ReplayGuard(EngineRouter router) {
        this(new Engines() {
            public boolean keeps(String v) {
                return router.keeps(v);
            }

            public EngineInfoSource kept(String v) {
                return router.forReplay(v);
            }

            public EngineInfo currentInfo() {
                return router.currentInfo();
            }

            public Optional<String> currentVersion() {
                return router.currentVersion();
            }
        });
    }

    /** One engine for every version, as with no engine kept for replays. */
    ReplayGuard(EngineInfoSource engine) {
        this(new Engines() {
            private volatile String last;

            public boolean keeps(String v) {
                return false;
            }

            public EngineInfoSource kept(String v) {
                throw new IllegalStateException("no engine kept");
            }

            public EngineInfo currentInfo() {
                EngineInfo info = engine.info();
                last = info.engineVersion();
                return info;
            }

            public Optional<String> currentVersion() {
                return Optional.ofNullable(last);
            }
        });
    }

    ReplayGuard(Engines engines) {
        this.engines = engines;
    }

    /**
     * @param match the stored match (its engine version, ruleset version and rule pack hash)
     * @throws ReplayUnavailableException 409 {@code replay.engine_version_mismatch} or {@code replay.ruleset_mismatch}
     * @throws EngineUnavailableException if the engine of the current version cannot say what it is
     */
    public void requireSameEngine(Match match) {
        requireSameEngine(match.getEngineVersion(), match.getRulesetVersion(), match.getRulesetHash());
    }

    /** The same check on the three recorded values. */
    public void requireSameEngine(String engineVersion, String rulesetVersion, String rulesetHash) {
        Map<String, String> stored = Map.of("engineVersion", engineVersion, "rulesetVersion", rulesetVersion,
                "rulesetHash", rulesetHash);
        EngineInfo running;
        if (engines.keeps(engineVersion)) {
            try {
                running = engines.kept(engineVersion).info();
            } catch (EngineUnavailableException e) {
                throw notActive(stored); // kept for replays but stopped now: a choice, not a fault
            }
        } else {
            try {
                running = engines.currentInfo();
            } catch (EngineUnavailableException e) {
                Optional<String> current = engines.currentVersion();
                if (current.isPresent() && !current.get().equals(engineVersion)) {
                    throw notActive(stored); // an older version with no engine kept: down or not, never replayable
                }
                throw e; // the current version, or one the backend cannot place yet: the engine is down
            }
        }
        Map<String, String> now = Map.of("engineVersion", running.engineVersion(), "rulesetVersion", running.rulesetVersion(),
                "rulesetHash", running.rulesetHash());
        if (!engineVersion.equals(running.engineVersion())) {
            throw new ReplayUnavailableException(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, stored, now);
        }
        if (!rulesetVersion.equals(running.rulesetVersion()) || !rulesetHash.equals(running.rulesetHash())) {
            throw new ReplayUnavailableException(ErrorCodes.REPLAY_RULESET_MISMATCH, stored, now);
        }
    }

    /** 409 for a version that is not active now; {@code running} names the current version when it is known. */
    private ReplayUnavailableException notActive(Map<String, String> stored) {
        Map<String, String> running = engines.currentVersion().map(v -> Map.of("engineVersion", v)).orElse(Map.of());
        return new ReplayUnavailableException(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, stored, running, true);
    }
}
