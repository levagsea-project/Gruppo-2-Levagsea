package quorma.backend.pack;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;
import quorma.backend.catalogue.CardPresenter;

/** A pack bought and not opened yet: what it is, what was paid, and the balance right after the purchase. */
public record PackPurchaseResponse(
        @Schema(description = "Id of the pack, made by the server: open it with POST /packs/{packId}/open")
        UUID packId,
        String packType,
        @Schema(description = "The name of the type in the first language of Accept-Language it has, Italian as the fallback; "
                + "null if it has none (then the label pack.type.<code>)", nullable = true)
        String name,
        @Schema(allowableValues = {"POTENZE_ARTIFICIALI", "RESISTENZA_UMANA"})
        String faction,
        @Schema(description = "The set its cards will come from")
        CardPresenter.SetRef set,
        @Schema(description = "Number of cards it holds")
        int size,
        long price,
        @Schema(description = "The balance right after this purchase")
        long creditsAfter,
        Instant purchasedAt) {
}
