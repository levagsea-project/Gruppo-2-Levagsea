package quorma.backend.trade;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import quorma.backend.collection.CollectionCardResponse;

public record TradeResponse(
UUID id ,
TradeStatus status,
String myRole,
TradeUser proposer,
TradeUser recipient,
List<CollectionCardResponse> offer,
List<CollectionCardResponse> request,
Instant createdAt,
Instant resolvedAt ) {

    public record TradeUser(String username, String displayName, String avatar){

    }
}
