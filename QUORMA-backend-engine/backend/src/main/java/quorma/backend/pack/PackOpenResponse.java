package quorma.backend.pack;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;
import quorma.backend.collection.CollectionCardResponse;

/** Result of opening a pack: what was paid, the balance right after the purchase and the new card instances. */
public record PackOpenResponse(
        @Schema(description = "Id of the pack, made by the server at the purchase: the origin_ref of the new instances and the reference_id of the ledger row")
        UUID packId,
        String packType,
        @Schema(description = "The snapshot the cards were drawn from: the active one of the faction when the pack was opened")
        UUID snapshotId,
        long price,
        @Schema(description = "The balance right after the purchase (opening a bought pack costs nothing)")
        long creditsAfter,
        List<CollectionCardResponse> cards) {
}
