package quorma.backend.admin;

import java.util.List;
import java.util.UUID;

/**
 * A trade with its cards. {@code side} is {@code OFFER} (given by the proposer) or {@code REQUEST} (asked from the
 * recipient); {@code ownerId} is who owns the card instance now: after an accepted trade, the other player.
 */
public record AdminTradeDetail(AdminTradeSummary trade, List<Item> items) {

    public record Item(UUID cardInstanceId, String side, String cardCode, UUID ownerId, String ownerUsername) {
    }
}
