package quorma.backend.match;

import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import quorma.backend.common.ErrorCodes;
import quorma.backend.engine.EngineInfo;
import quorma.backend.engine.EngineInfoSource;
import quorma.backend.engine.EngineRouter;
import quorma.backend.engine.EngineUnavailableException;
import quorma.backend.engine.HttpGameEngine;

/**
 * Replay safety: a match is stored as a recipe (decks, seed, ruleset and engine versions, the SHA-256 of the result), and
 * a replay recomputes it. That is only meaningful on the engine build and the rule pack that played it, so before any
 * replay, call {@link #requireSameEngine}: it asks the engine that would replay the match ({@link EngineRouter#forReplay})
 * what it is and fails with a clear, typed error instead of producing another match that merely looks like a replay.
 *
 * <p>Two refusals, so a player knows whether to wait (docs/rules/VERSIONING.md, section 5):
 * <ul>
 *   <li><b>The engine is down</b>: {@link EngineUnavailableException} (503 {@code engine.unavailable}) when the engine
 *       that does not answer is the current one: a match of the current version, or any match while the current
 *       version is unknown (the current engine has not answered since startup).</li>
 *   <li><b>Another version, not active now</b>: 409 {@code replay.engine_version_mismatch} when the engine of an older
 *       version does not answer (its container is stopped or was never started), also while the current engine is down,
 *       or when the engine that answers is another version. Another rule pack on the right engine version is 409
 *       {@code replay.ruleset_mismatch}.</li>
 * </ul>
 * The engine enforces the same from its side (an input naming {@code engine_version} and {@code ruleset_hash} that are
 * not its own is refused), so this check is the clear error, not the only protection.
 */
@Component
public class ReplayGuard {

    /** The engine that would replay a version: how to ask what it is, and whether it is the current engine. */
    record Target(Supplier<EngineInfo> info, boolean current) {
    }

    /** What the guard needs to know about the engines. */
    interface Engines {
        Target target(String engineVersion);

        Optional<String> currentVersion();
    }

    private final Engines engines;

    @Autowired
    public ReplayGuard(EngineRouter router) {
        this(new Engines() {
            public Target target(String v) {
                HttpGameEngine engine = router.forReplay(v);
                return engine == router.current() ? new Target(router::currentInfo, true) : new Target(engine::info, false);
            }

            public Optional<String> currentVersion() {
                return router.currentVersion();
            }
        });
    }

    /** One engine for every version, as with a single engine. */
    ReplayGuard(EngineInfoSource engine) {
        this(new Engines() {
            private volatile String last;

            public Target target(String v) {
                return new Target(() -> {
                    EngineInfo info = engine.info();
                    last = info.engineVersion();
                    return info;
                }, true);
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
     * @throws EngineUnavailableException if the current engine is the one to ask and it does not answer
     */
    public void requireSameEngine(Match match) {
        requireSameEngine(match.getEngineVersion(), match.getRulesetVersion(), match.getRulesetHash());
    }

    /** The same check on the three recorded values. */
    public void requireSameEngine(String engineVersion, String rulesetVersion, String rulesetHash) {
        Map<String, String> stored = Map.of("engineVersion", engineVersion, "rulesetVersion", rulesetVersion,
                "rulesetHash", rulesetHash);
        Target target = engines.target(engineVersion);
        EngineInfo running;
        try {
            running = target.info().get();
        } catch (EngineUnavailableException e) {
            if (target.current()) {
                throw e; // the current engine is down: wait and retry
            }
            Map<String, String> now = engines.currentVersion().map(v -> Map.of("engineVersion", v)).orElse(Map.of());
            throw new ReplayUnavailableException(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, stored, now, true);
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
}
