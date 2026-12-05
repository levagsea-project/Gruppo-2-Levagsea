package quorma.backend.trade;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TradeItemRepository extends JpaRepository<TradeItem, TradeItemId> {
    @Query("select distinct i.id.tradeId from TradeItem i where i.id.cardInstanceId in :cardIds")
    List<UUID> findTradeIdsByCardIds(@Param("cardIds") Collection<UUID> cardIds);
    List<TradeItem> findByIdTradeId(UUID tradeId);
    }
