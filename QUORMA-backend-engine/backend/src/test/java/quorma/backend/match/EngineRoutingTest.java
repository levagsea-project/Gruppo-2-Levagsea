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
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import quorma.backend.common.ErrorCodes;
import quorma.backend.engine.EngineRouter;
import quorma.backend.engine.EngineUnavailableException;
import quorma.backend.engine.HttpGameEngine;
import tools.jackson.databind.json.JsonMapper;

/**
 * One engine per version, over real HTTP with fake engine services: new matches only on the current engine, a replay
 * only on the engine of its version, and the two refusals a player must tell apart: the engine is down (503, wait) or
 * the match is of an older version that is not active now (409, waiting does not help). Each fake engine can be
 * switched off (it then answers 500, which the backend treats like a stopped container) and on again.
 */
class EngineRoutingTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String HASH = "ab".repeat(32);
    private static final String OTHER_HASH = "cd".repeat(32);
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final List<HttpServer> servers = new ArrayList<>();

    @AfterEach
    void stop() {
        servers.forEach(s -> s.stop(0));
    }

    /** A fake engine service: says it is {@code version} with {@code hash}, signs its logs with {@code name}. */
    private record FakeEngine(String url, AtomicBoolean up) {
        void off() {
            up.set(false);
        }

        void on() {
            up.set(true);
        }
    }

    private FakeEngine fakeEngine(String name, String version, String hash) throws IOException {
        AtomicBoolean up = new AtomicBoolean(true);
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/engine/info", ex -> answer(ex, up, "{\"engineVersion\":\"" + version
                + "\",\"rulesetVersion\":\"1.0-beta\",\"rulesetHash\":\"" + hash + "\"}"));
        server.createContext("/v1/simulate", ex -> {
            ex.getRequestBody().readAllBytes();
            answer(ex, up, "{\"played_by\":\"" + name + "\"}");
        });
        server.start();
        servers.add(server);
        return new FakeEngine("http://127.0.0.1:" + server.getAddress().getPort(), up);
    }

    private FakeEngine fakeEngine(String name, String version) throws IOException {
        return fakeEngine(name, version, HASH);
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

    private static EngineRouter router(FakeEngine current, String replayServices) {
        return new EngineRouter(new HttpGameEngine(current.url(), TIMEOUT, Duration.ofSeconds(2)), replayServices, TIMEOUT,
                Duration.ofSeconds(2));
    }

    private static ReplayUnavailableException refused(ReplayGuard guard, String engineVersion, String hash) {
        return assertThrows(ReplayUnavailableException.class, () -> guard.requireSameEngine(engineVersion, "1.0-beta", hash));
    }

    // ---- routing ----

    @Test
    void newMatchesGoToTheCurrentEngineAndReplaysToTheEngineOfTheirVersion() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        FakeEngine beta1 = fakeEngine("beta.1", "1.0.0-beta.1");
        EngineRouter router = router(beta2, "1.0.0-beta.1=" + beta1.url());
        ReplayGuard guard = new ReplayGuard(router);

        assertEquals("beta.2", playedBy(router.current()), "a new match is played by the current engine");

        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH));
        assertEquals("beta.1", playedBy(router.forReplay("1.0.0-beta.1")), "an old match replays on its own engine");

        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH));
        assertEquals("beta.2", playedBy(router.forReplay("1.0.0-beta.2")), "a current match replays on the current engine");
        assertEquals(Set.of("1.0.0-beta.1"), router.keptVersions());
    }

    @Test
    void withNoEngineKeptEveryReplayGoesToTheCurrentEngineAsBefore() throws IOException {
        EngineRouter router = router(fakeEngine("beta.1", "1.0.0-beta.1"), "");

        assertSame(router.current(), router.forReplay("1.0.0-beta.1"));
        assertSame(router.current(), router.forReplay("0.9.0"));
        assertTrue(router.keptVersions().isEmpty());
    }

    // ---- the engine is down: 503, wait ----

    @Test
    void aNewMatchNeverFallsBackToAnOlderEngineThatIsUp() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        FakeEngine beta1 = fakeEngine("beta.1", "1.0.0-beta.1");
        EngineRouter router = router(beta2, "1.0.0-beta.1=" + beta1.url());
        beta2.off();

        assertThrows(EngineUnavailableException.class, () -> playedBy(router.current()),
                "the current engine is down: 503, even with beta.1 up");
        assertEquals("beta.1", playedBy(router.forReplay("1.0.0-beta.1")), "beta.1 still replays its own matches");
    }

    @Test
    void aReplayOfTheCurrentVersionWhileTheCurrentEngineIsDownIs503() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        EngineRouter router = router(beta2, "");
        ReplayGuard guard = new ReplayGuard(router);
        guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH); // the router learns the current version
        beta2.off();

        assertThrows(EngineUnavailableException.class, () -> guard.requireSameEngine("1.0.0-beta.2", "1.0-beta", HASH));
    }

    @Test
    void aVersionTheBackendCannotPlaceBecauseTheCurrentEngineNeverAnsweredIs503() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        beta2.off();
        ReplayGuard guard = new ReplayGuard(router(beta2, ""));

        assertThrows(EngineUnavailableException.class, () -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH),
                "with no known current version, 'engine down' is the honest answer");
    }

    // ---- an older version that is not active now: 409, waiting does not help ----

    @Test
    void anOlderVersionWithNoEngineKeptIs409AndNamesTheCurrentVersion() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        ReplayGuard guard = new ReplayGuard(router(beta2, ""));

        ReplayUnavailableException e = refused(guard, "1.0.0-alpha.3", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code());
        assertEquals("1.0.0-alpha.3", e.stored().get("engineVersion"));
        assertEquals("1.0.0-beta.2", e.running().get("engineVersion"));
    }

    @Test
    void anOlderVersionStays409EvenWhileTheCurrentEngineIsDown() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        EngineRouter router = router(beta2, "");
        ReplayGuard guard = new ReplayGuard(router);
        router.currentInfo(); // learned at startup in production
        beta2.off();

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.1", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code(), "old is old, whether the current engine is up or not");
        assertTrue(e.engineStopped());
        assertEquals("1.0.0-beta.2", e.running().get("engineVersion"));
    }

    @Test
    void aKeptEngineThatIsStoppedIs409AndWorksAgainOnceItIsBackWithoutARestart() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        FakeEngine beta1 = fakeEngine("beta.1", "1.0.0-beta.1");
        EngineRouter router = router(beta2, "1.0.0-beta.1=" + beta1.url());
        ReplayGuard guard = new ReplayGuard(router);
        beta1.off(); // the grace period ended, or the event is over

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.1", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code());
        assertTrue(e.engineStopped(), "bringing that engine up makes the replay possible");

        beta1.on(); // brought back for an event: same backend, no restart
        assertDoesNotThrow(() -> guard.requireSameEngine("1.0.0-beta.1", "1.0-beta", HASH));
        assertEquals("beta.1", playedBy(router.forReplay("1.0.0-beta.1")));
    }

    @Test
    void anEngineKeptUnderTheWrongVersionIsRefusedNotTrusted() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2");
        FakeEngine misnamed = fakeEngine("really beta.2", "1.0.0-beta.2");
        ReplayGuard guard = new ReplayGuard(router(beta2, "1.0.0-beta.1=" + misnamed.url()));

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.1", HASH);
        assertEquals(ErrorCodes.REPLAY_ENGINE_VERSION_MISMATCH, e.code(), "the address says another version: no replay there");
        assertFalse(e.engineStopped(), "an engine answered: starting it again would not help");
    }

    @Test
    void anotherRulePackOnTheRightEngineVersionIs409RulesetMismatch() throws IOException {
        FakeEngine beta2 = fakeEngine("beta.2", "1.0.0-beta.2", OTHER_HASH);
        ReplayGuard guard = new ReplayGuard(router(beta2, ""));

        ReplayUnavailableException e = refused(guard, "1.0.0-beta.2", HASH);
        assertEquals(ErrorCodes.REPLAY_RULESET_MISMATCH, e.code());
        assertFalse(e.engineStopped());
    }
}
