package quorma.backend.trade;

import java.util.List;
import java.util.UUID;

public record TradeRequest(
    String recipientUsername,
    List<UUID> offer, 
    List<UUID> request) {
}
