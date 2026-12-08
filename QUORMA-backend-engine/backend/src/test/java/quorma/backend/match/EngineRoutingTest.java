package quorma.backend.match;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import quorma.backend.common.ErrorCodes;
import quorma.backend.engine.EngineRouter;
import quorma.backend.engine.EngineUnavailableException;
import quorma.backend.engine.HttpGameEngine;
import tools.jackson.databind.json.JsonMapper;

/**
 * One engine per version, over real HTTP with fake engine services on one local server, each under its own path the way
 * each engine has its own name on the Docker network ({@code engine.replay-url} = {@code http://127.0.0.1:<port>/{version}}
 * here, {@code http://engine-{version}:8081} in production). New matches only on the current engine, a replay only on
 * the engine of its version, and the two refusals a player must tell apart: the engine is down (503, wait) or the match
 * is of another version that is not active now (409, waiting does not help). A fake engine can be switched off (it then
 * answers 500, which the backend treats like a stopped container) and on again; a version never added is a name that
 * does not exist.
 */
class EngineRoutingTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String HASH = "ab".repeat(32);
    private static final String OTHER_HASH = "cd".repeat(32);
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private HttpServer server;
    private String base;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    /** A fake engine under {@code /<path>}: says it is {@code version} with {@code hash}, signs its logs with its path. */
    private AtomicBoolean engine(String path, String version, String hash) {
        AtomicBoolean up = new AtomicBoolean(true);
        server.createContext("/" + path + "/engine/info", ex -> answer(ex, up, "{\"engineVersion\":\"" + version
                + "\",\"rulesetVersion\":\"1.0-beta\",\"rulesetHash\":\"" + hash + "\"}"));
        server.createContext("/" + path + "/v1/simulate", ex -> {
            ex.getRequestBody().readAllBytes();
            answer(ex, up, "{\"played_by\":\"" + path + "\"}");
        });
        return up;
    }

    private AtomicBoolean engine(String path, String version) {
        return engine(path, version, HASH);
    }

    private static void answer(HttpExchange ex, AtomicBoolean up, String body) throws IOException {
        byte[] bytes = (up.get() ? body : "{}").getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders(up.get() ? 200 : 500, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }

    private static String playedBy(HttpGameEngine engine) {
        return engine.simulate(MAPPER.readTree("{\"seed\":1}")).document().get("played_by").asString();
    }

    /** The router of a backend whose current engine is under {@code /current}, other versions under their slug. */
    private EngineRouter router(String replayServices) {
        return new EngineRouter(new HttpGameEngine(base + "/current", TIMEOUT, Duration.ofSeconds(2)), replayServices,
                base + "/{version}", TIMEOUT, Duration.ofSeconds(2));
    }

    private EngineRouter router() {
        return router("");
    }

    private static ReplayUnavailableException refused(ReplayGuard guard, String engineVersion, String hash) {
        return assertThrows(ReplayUnavailableException.class, () -> guard.requireSameEngine(engineVersion, "1.0-beta", hash));
    }

    // ---- routing ----

    @Test
    void newMatchesGoToTheCurrentEngineAndReplaysToTheEngineOfTheirVersionByName() {
        engine("current", "1.0.0-beta.2");
        engine("1-0-0-beta-1", "1.0.0-beta.1");
        EngineRouter router = router();
        ReplayGuard guard = new ReplayGuard(router);

        assertEquals("current", playedBy(router.current()), "a new match is played by the current engine");

        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH));
        assertEquals("1-0-0-beta-1", playedBy(router.forReplay("1.0.0-beta.1")),
                "an old match replays on the engine named after its version, with nothing configured for it");

        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH));
        assertSame(router.current(), router.forReplay("1.0.0-beta.2"), "a current match replays on the current engine");
    }

    @Test
    void theConventionalNameIsTheVersionWithDashes() {
        EngineRouter router = new EngineRouter(new HttpGameEngine("http://engine:8081", TIMEOUT, Duration.ofSeconds(2)), "",
                "http://engine-{version}:8081", TIMEOUT, Duration.ofSeconds(2));
        assertEquals("http://engine-1-0-0-beta-1:8081", router.addressOf("1.0.0-beta.1"));
        assertEquals("http://engine-2-10-3:8081", router.addressOf("2.10.3"));
        assertEquals("http://engine-1-0-0-rc-1:8081", router.addressOf("1.0.0-RC.1"));
    }

    @Test
    void aListedAddressWinsOverTheConvention() {
        engine("current", "1.0.0-beta.2");
        engine("elsewhere", "1.0.0-beta.1");
        EngineRouter router = router("1.0.0-beta.1=" + base + "/elsewhere");

        assertEquals("elsewhere", playedBy(router.forReplay("1.0.0-beta.1")));
    }

    @Test
    void anEngineReplacedWithoutRestartingTheBackendIsSeenAtOnce() {
        AtomicReference<String> version = new AtomicReference<>("1.0.0-beta.1");
        server.createContext("/current/engine/info", ex -> answer(ex, new AtomicBoolean(true), "{\"engineVersion\":\""
                + version.get() + "\",\"rulesetVersion\":\"1.0-beta\",\"rulesetHash\":\"" + HASH + "\"}"));
        EngineRouter router = router();
        ReplayGuard guard = new ReplayGuard(router);
        guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH);

        version.set("1.0.0-beta.2"); // the current engine is swapped, the backend keeps running

        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH),
                "a match of the new current version replays on the current engine, not at another address");
        assertSame(router.current(), router.forReplay("1.0.0-beta.2"));
    }

    // ---- the engine is down: 503, wait ----

    @Test
    void aNewMatchNeverFallsBackToAnOlderEngineThatIsUp() {
        AtomicBoolean current = engine("current", "1.0.0-beta.2");
        engine("1-0-0-beta-1", "1.0.0-beta.1");
        EngineRouter router = router();
        router.currentInfo();
        current.set(false);

        assertThrows(EngineUnavailableException.class, () -> playedBy(router.current()),
                "the current engine is down: 503, even with beta.1 up");
        assertEquals("1-0-0-beta-1", playedBy(router.forReplay("1.0.0-beta.1")), "beta.1 still replays its own matches");
    }

    @Test
    void aReplayOfTheCurrentVersionWhileTheCurrentEngineIsDownIs503() {
        AtomicBoolean current = engine("current", "1.0.0-beta.2");
        ReplayGuard guard = new ReplayGuard(router());
        guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH); // the router learns the current version
        current.set(false);

        assertThrows(EngineUnavailableException.class, () -> guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH));
    }

    @Test
    void whileTheCurrentVersionIsUnknownAndItsEngineDownEveryReplayIs503() {
        engine("current", "1.0.0-beta.2").set(false);
        engine("1-0-0-beta-1", "1.0.0-beta.1");
        ReplayGuard guard = new ReplayGuard(router());

        assertThrows(EngineUnavailableException.class, () -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH),
                "the backend cannot tell old from current: 'engine down' is the honest answer");
    }

    // ---- another version, not active now: 409, waiting does not help ----

    @Test
    void anOlderVersionWhoseEngineWasNeverStartedIs409AndNamesTheCurrentVersion() {
        engine("current", "1.0.0-beta.2");
        ReplayGuard guard = new ReplayGuard(router());

        ReplayUnavailableException e = refused(guard, "1.0.0-alpha.3", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code());
        assertTrue(e.engineStopped(), "starting that engine would make the replay possible");
        assertEquals("1.0.0-alpha.3", e.stored().get("engineVersion"));
        assertEquals("1.0.0-beta.2", e.running().get("engineVersion"));
    }

    @Test
    void anOlderVersionStays409EvenWhileTheCurrentEngineIsDown() {
        AtomicBoolean current = engine("current", "1.0.0-beta.2");
        EngineRouter router = router();
        ReplayGuard guard = new ReplayGuard(router);
        router.currentInfo(); // learned at startup in production
        current.set(false);

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.1", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code(), "old is old, whether the current engine is up or not");
        assertTrue(e.engineStopped());
    }

    @Test
    void anOlderEngineStoppedIs409AndWorksAgainOnceItIsBackWithoutARestart() {
        engine("current", "1.0.0-beta.2");
        AtomicBoolean beta1 = engine("1-0-0-beta-1", "1.0.0-beta.1");
        EngineRouter router = router();
        ReplayGuard guard = new ReplayGuard(router);
        beta1.set(false); // the grace period ended, or the event is over

        assertTrue(refused(guard, "1.0.0-beta.1", HASH).engineStopped());

        beta1.set(true); // brought back for an event: same backend, nothing configured
        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH));
        assertEquals("1-0-0-beta-1", playedBy(router.forReplay("1.0.0-beta.1")));
    }

    @Test
    void anEngineThatAnswersAsAnotherVersionIsRefusedNotTrusted() {
        engine("current", "1.0.0-beta.2");
        engine("1-0-0-beta-1", "1.0.0-beta.2"); // a container started from the wrong image
        ReplayGuard guard = new ReplayGuard(router());

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.1", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code());
        assertFalse(e.engineStopped(), "an engine answered: starting it again would not help");
    }

    @Test
    void anotherRulePackOnTheRightEngineVersionIs409RulesetMismatch() {
        engine("current", "1.0.0-beta.2", OTHER_HASH);
        ReplayGuard guard = new ReplayGuard(router());

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.2", HASH);
        assertEquals(ErrorCodes.REPLAY_RULESET_MISMATCH, e.code());
        assertFalse(e.engineStopped());
    }
}
