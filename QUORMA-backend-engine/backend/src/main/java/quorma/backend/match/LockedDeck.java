package quorma.backend.match;

import java.util.UUID;
import quorma.backend.catalogue.Faction;

/**
 * A deck frozen at the moment it was put up: the pool snapshot it uses and the engine's {@code player.deck} array
 * (full card definitions) as JSON. The backend stores and passes it on without interpreting it. {@code name} is the
 * deck's name at that moment, shown to its owner in the match history; {@code null} where it does not matter (replay).
 */
public record LockedDeck(Faction faction, UUID poolSnapshotId, String deck, String name) {

    public LockedDeck(Faction faction, UUID poolSnapshotId, String deck) {
        this(faction, poolSnapshotId, deck, null);
    }
}
