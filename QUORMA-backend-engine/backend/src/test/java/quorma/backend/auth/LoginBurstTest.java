package quorma.backend.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import quorma.backend.catalogue.publish.CatalogueBootstrap;
import quorma.backend.support.ApiTest;
import quorma.backend.support.BaseSet;

/**
 * Over HTTP, with far more players registering and logging in at once than the pool has connections: no request may
 * hold a connection while it waits for another (the starter decks and the deck migration run in transactions of their
 * own), or the pool deadlocks until its timeout, the starter decks fail and every other request waits.
 */
@TestPropertySource(properties = {
        "spring.datasource.hikari.maximum-pool-size=3",
        "spring.datasource.hikari.connection-timeout=10000"
})
class LoginBurstTest extends ApiTest {

    private static final int PLAYERS = 12;

    @Autowired
    CatalogueBootstrap bootstrap;

    private List<Integer> all(String path, String body) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(PLAYERS);
        try {
            List<Future<Integer>> replies = new ArrayList<>();
            for (int i = 0; i < PLAYERS; i++) {
                String b = body.replace("#", String.valueOf(i));
                Callable<Integer> call = () -> {
                    start.await();
                    return call("POST", path, null, b).status();
                };
                replies.add(pool.submit(call));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : replies) {
                statuses.add(f.get());
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void aBurstOfRegistrationsAndLoginsNeverWaitsForASecondConnection() throws Exception {
        bootstrap.bootstrap(BaseSet.SETS_DIR);

        List<Integer> registered = all("/auth/register",
                "{\"username\": \"folla#\", \"email\": \"folla#@quorma.it\", \"password\": \"password123\"}");
        assertEquals(Collections.nCopies(PLAYERS, 201), registered);
        assertEquals(PLAYERS * 2, count("decks"), "every player has a starter deck per faction");

        List<Integer> loggedIn = all("/auth/login", "{\"username\": \"folla#\", \"password\": \"password123\"}");
        assertEquals(Collections.nCopies(PLAYERS, 200), loggedIn);
        assertEquals(PLAYERS * 2, count("decks"), "a login adds no deck to a player who has both");
    }
}
