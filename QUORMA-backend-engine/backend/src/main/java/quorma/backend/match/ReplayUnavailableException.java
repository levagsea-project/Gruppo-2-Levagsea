package quorma.backend.match;

import java.util.Map;

/**
 * A match cannot be replayed on the engine that is running: it was played by another engine build or another rule pack,
 * and the same input could play differently there. The message is an {@code ErrorCodes} code; {@code stored} is what the
 * match recorded and {@code running} what the engine says it is, for the person who has to start the right engine.
 */
public class ReplayUnavailableException extends RuntimeException {

    private final Map<String, String> stored;
    private final Map<String, String> running;
    private final boolean engineStopped;

    public ReplayUnavailableException(String code, Map<String, String> stored, Map<String, String> running) {
        this(code, stored, running, false);
    }

    /** @param engineStopped no engine of that version answered (not active now), as opposed to one that answered as another */
    public ReplayUnavailableException(String code, Map<String, String> stored, Map<String, String> running,
                                      boolean engineStopped) {
        super(code);
        this.stored = Map.copyOf(stored);
        this.running = Map.copyOf(running);
        this.engineStopped = engineStopped;
    }

    /** True when no engine of the match's version answered: bringing that engine up makes the replay possible. */
    public boolean engineStopped() {
        return engineStopped;
    }

    public String code() {
        return getMessage();
    }

    public Map<String, String> stored() {
        return stored;
    }

    public Map<String, String> running() {
        return running;
    }
}
