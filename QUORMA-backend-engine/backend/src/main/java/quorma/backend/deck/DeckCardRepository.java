package quorma.backend.deck;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;


public interface DeckCardRepository extends JpaRepository<DeckCard, DeckCardId> {

    @Query("select c from DeckCard c where c.id.deckId = :deckId")
    List<DeckCard> findByDeckId(@Param("deckId") UUID deckId);

    @Query("select c from DeckCard c where c.id.deckId in :deckIds")
    List<DeckCard> findByDeckIds(@Param("deckIds") List<UUID> deckIds);

    /** Bulk delete: runs at once, so the same instances can be inserted again in the same transaction. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from DeckCard c where c.id.deckId = :deckId")
    void deleteByDeckId(@Param("deckId") UUID deckId);

    /** Quali di queste carte stanno in un mazzo di difesa. */
    @Query("""
            select dc.id.cardInstanceId from DeckCard dc, Deck d
            where d.id = dc.id.deckId and d.defense = true and dc.id.cardInstanceId in :ids
            """)
    List<UUID> findCardIdsInDefenseDecks(@Param("ids") Collection<UUID> ids);

    /** Toglie queste carte da tutti i mazzi. */
    @Modifying(flushAutomatically = true)
    @Query("delete from DeckCard dc where dc.id.cardInstanceId in :cardIds")
    void deleteByCardInstanceIds(@Param("cardIds") Collection<UUID> cardIds);
}
