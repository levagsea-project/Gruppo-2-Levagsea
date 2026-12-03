package quorma.backend.pack;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;
import quorma.backend.catalogue.CardPresenter;

/** A pack type on sale, as shown to the player: {@code set} is the set it draws from, named in the language asked for. */
public record PackTypeResponse(String code,
                               @Schema(description = "The name of the type in the first language of Accept-Language it has, Italian as the fallback; "
                                       + "null if it has no name at all (show a name of your own, for example the label pack.type.<code>)", nullable = true)
                               String name,
                               long price, int size, Map<Tier, Integer> slots,
                               int supportSlots, boolean featured, CardPresenter.SetRef set) {
}
