package quorma.backend.trade;

import java.time.Instant;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.common.ErrorCodes;
import quorma.backend.collection.CollectionService;
import quorma.backend.collection.CardInstance;
import quorma.backend.collection.CardOrigin;
import quorma.backend.collection.CardInstanceRepository;
import quorma.backend.collection.CardOwnershipHistory;
import quorma.backend.collection.CardOwnershipHistoryRepository;
import quorma.backend.collection.CollectionCardResponse;
import quorma.backend.collection.OwnershipReason;
import quorma.backend.deck.DeckCardRepository;
import quorma.backend.friend.FriendService;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

@Service
public class TradeService {

    // Application limits for one trade proposal and pending sent trades.
    private static final int MAX_CARDS_PER_SIDE = 10;
    private static final int MAX_PENDING_SENT = 20;

    private final TradeRepository trades;
    private final TradeItemRepository tradeItems;
    private final CardInstanceRepository cards;
    private final UserRepository users;
    private final CardOwnershipHistoryRepository history;
    private final CollectionService collection;
    private final DeckCardRepository deckCards;
    private final FriendService friends;

    public TradeService(TradeRepository trades, TradeItemRepository tradeItems,
                        CardInstanceRepository cards, UserRepository users,
                        DeckCardRepository deckCards, CardOwnershipHistoryRepository history,
                        CollectionService collection, FriendService friends) {
        this.trades = trades;
        this.tradeItems = tradeItems;
        this.cards = cards;
        this.users = users;
        this.deckCards = deckCards;
        this.history = history;
        this.collection = collection;
        this.friends = friends;
    }

    @Transactional
    public TradeResponse create(UUID proposerId, TradeRequest req, PreferredLocales locales) {
       List<UUID> offer = req.offer() == null ? List.of() : req.offer();
       List<UUID> request = req.request() == null ? List.of() : req.request();
       
       // A proposal must contain at least one card on either side.
       if (offer.isEmpty() && request.isEmpty()) {
            throw new TradeException(HttpStatus.BAD_REQUEST, ErrorCodes.TRADE_EMPTY);
       }
       // Each side of the trade has an independent card limit.
       if (offer.size() > MAX_CARDS_PER_SIDE || request.size() > MAX_CARDS_PER_SIDE) {
            throw new TradeException(HttpStatus.BAD_REQUEST, ErrorCodes.TRADE_TOO_MANY_CARDS);
       }

       User recipient = findPlayer(req.recipientUsername());
       UUID recipientId = recipient.getId();

       if(recipientId.equals(proposerId) || !areFriends(proposerId, recipientId)){
            throw new TradeException(HttpStatus.FORBIDDEN, ErrorCodes.TRADE_NOT_FRIENDS);
       }

       // Verify that the IDs exist and belong to the two expected participants.
       checkOwner(offer, proposerId);
       checkOwner(request, recipientId);

       // Starter cards never leave their first owner, so a new account cannot be farmed for them.
       checkNotStarter(offer);
       checkNotStarter(request);

       // Cards assigned to a defense deck cannot be traded.
       checkNotInDefenseDeck(offer);
       checkNotInDefenseDeck(request);

       // Prevent a user from accumulating an unlimited number of pending proposals.
       if (trades.countByProposerIdAndStatus(proposerId, TradeStatus.PENDING) >= MAX_PENDING_SENT) {
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_LIMIT);
       }
       // Save the trade entity before its items, which reference the trade ID.
       Trade trade = trades.save(new Trade(proposerId, recipientId, TradeStatus.PENDING));
       for (UUID cardId : offer) {
            tradeItems.save(new TradeItem(new TradeItemId(trade.getId(), cardId),TradeSide.OFFER));     
       }
       for (UUID cardId : request) {
            tradeItems.save(new TradeItem(new TradeItemId(trade.getId(), cardId),TradeSide.REQUEST));     
       }
       return toResponse(trade, proposerId, locales);
    }

    @Transactional(readOnly = true)
    public TradeResponse get(UUID me, UUID tradeId, PreferredLocales locales){
        return toResponse(findMine(me, tradeId), me, locales);
    }
    @Transactional(readOnly = true)
    public List<TradeResponse> list(UUID me, TradeStatus status, String role, int page, int size,
                                    PreferredLocales locales){
        Collection<TradeStatus> statuses = status == null ? EnumSet.allOf(TradeStatus.class) : EnumSet.of(status);
        if (role != null && !role.equals("SENT") && !role.equals("RECEIVED")) {
            throw new TradeException(HttpStatus.BAD_REQUEST, ErrorCodes.TRADE_INVALID_ROLE, Map.of("role", role));
        }
        boolean sent = !"RECEIVED".equals(role);
        boolean received = !"SENT".equals(role);
        int safeSize = Math.max(1, Math.min(size, 100));
        return trades.findMine(me, statuses, sent, received, PageRequest.of(Math.max(page, 0), safeSize))
                .stream().map(t -> toResponse(t, me, locales)).toList();
    }

    /** Cancels the trades still PENDING since before the cutoff; returns how many. */
    @Transactional
    public int expirePending(Instant cutoff) {
        Instant now = Instant.now();
        List<Trade> stale = trades.findByStatusAndCreatedAtBefore(TradeStatus.PENDING, cutoff);
        for (Trade t : stale) {
            t.setStatus(TradeStatus.CANCELLED);
            t.setResolvedAt(now);
        }
        return stale.size();
    }

    @Transactional
    public TradeResponse decline(UUID me, UUID tradeId, PreferredLocales locales){
        return resolve(me, tradeId, false, TradeStatus.REJECTED, locales);
    }

    @Transactional
    public TradeResponse cancel(UUID me, UUID tradeId, PreferredLocales locales){
        return resolve(me, tradeId, true, TradeStatus.CANCELLED, locales);
    }

    private TradeResponse resolve(UUID me, UUID tradeId, boolean byProposer, TradeStatus newStatus,
                                  PreferredLocales locales){
        Trade trade = findMine(me, tradeId);
        UUID allowed = byProposer ? trade.getProposerId() : trade.getRecipientId();
        if(!me.equals(allowed)){
            throw new TradeException(HttpStatus.NOT_FOUND, ErrorCodes.TRADE_NOT_FOUND);
        }
        if(trade.getStatus() != TradeStatus.PENDING){
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_NOT_PENDING);
        }
        trade.setStatus(newStatus);
        trade.setResolvedAt(Instant.now());
        return toResponse(trade, me, locales);
    }

    @Transactional(noRollbackFor = TradeException.class)
    public TradeResponse accept(UUID me, UUID tradeId, PreferredLocales locales){
        Trade trade = findMine(me, tradeId);
        if(!me.equals(trade.getRecipientId())){
            throw new TradeException(HttpStatus.NOT_FOUND, ErrorCodes.TRADE_NOT_FOUND);
        }
        if(trade.getStatus() != TradeStatus.PENDING){
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_NOT_PENDING);
        }
        // Removing a friend or blocking cancels the pending trades; this covers one proposed at that same moment.
        if(!areFriends(trade.getProposerId(), me)){
            trade.setStatus(TradeStatus.CANCELLED);
            trade.setResolvedAt(Instant.now());
            throw new TradeException(HttpStatus.FORBIDDEN, ErrorCodes.TRADE_NOT_FRIENDS);
        }

        // The items describe each card and the side of the trade it belongs to.
        List<TradeItem> items = tradeItems.findByIdTradeId(trade.getId());
        List<UUID> cardIds = items.stream().map(i -> i.getId().cardInstanceId()).toList();
        
        // Locking prevents concurrent changes to the involved card instances.
        Map<UUID, CardInstance> locked = cards.findAllForUpdate(cardIds).stream()
                .collect(Collectors.toMap(CardInstance::getId, Function.identity()));
        // Revalidate ownership when accepting, since owners may have changed after the proposal.
        for (TradeItem item : items) {
            UUID expectedOwner = item.getSide() == TradeSide.OFFER
            ? trade.getProposerId() : trade.getRecipientId();
            CardInstance card = locked.get(item.getId().cardInstanceId());
            if(card == null || !card.getOwnerId().equals(expectedOwner)){
                trade.setStatus(TradeStatus.CANCELLED);
                trade.setResolvedAt(Instant.now());
                throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_CARD_UNAVAILABLE);
            }
            // a proposal made before starter cards were blocked
            if (card.getOriginType() == CardOrigin.STARTER) {
                trade.setStatus(TradeStatus.CANCELLED);
                trade.setResolvedAt(Instant.now());
                throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_CARD_STARTER);
            }
        }
        // A card may have joined a defense deck since the proposal.
        if (!deckCards.findCardIdsInDefenseDecks(cardIds).isEmpty()) {
            trade.setStatus(TradeStatus.CANCELLED);
            trade.setResolvedAt(Instant.now());
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_CARD_IN_DEFENSE_DECK);
        }
        // First: a deck row repeats the owner of its card, so it must go before the owner changes.
        deckCards.deleteByCardInstanceIds(cardIds);

        Instant now = Instant.now();
        // Transfer each card and separately record the movement in the ownership history.
        for (TradeItem item : items) {
            CardInstance card = locked.get(item.getId().cardInstanceId());
            UUID from = card.getOwnerId();
            UUID to = item.getSide() == TradeSide.OFFER
                    ? trade.getRecipientId() : trade.getProposerId();
            card.setOwnerId(to);
            card.setAcquiredAt(now);
            history.save(new CardOwnershipHistory(card.getId(), from, to, OwnershipReason.TRADE, trade.getId()));
        }

        // A traded card cannot remain reserved by other pending trades.
        for (UUID otherId : tradeItems.findTradeIdsByCardIds(cardIds)) {
            if (otherId.equals(trade.getId())) {
                continue;
            }
            trades.findById(otherId)
                    .filter(t -> t.getStatus() == TradeStatus.PENDING)
                    .ifPresent(t -> {
                        t.setStatus(TradeStatus.CANCELLED);
                        t.setResolvedAt(now);
                    });
        }

        trade.setStatus(TradeStatus.ACCEPTED);
        trade.setResolvedAt(now);
        return toResponse(trade, me, locales);
    }
    
      /** The trade exists and I am part of it, otherwise 404 (we do not reveal that it exists). */
    private Trade findMine(UUID me, UUID tradeId) {
        return trades.findById(tradeId)
                .filter(t -> me.equals(t.getProposerId()) || me.equals(t.getRecipientId()))
                .orElseThrow(() -> new TradeException(HttpStatus.NOT_FOUND, ErrorCodes.TRADE_NOT_FOUND));
    }

     /** Finds a player by username; if missing or an admin: user.not_found. */
    private User findPlayer(String username) {
        if (username == null || username.isBlank()) {
            throw new TradeException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND);
        }
        return users.findByUsernameIgnoreCase(username.trim())
                .filter(u -> u.getRole() == Role.PLAYER)
                .orElseThrow(() -> new TradeException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND));
    }

    /** Every id must exist and belong to expectedOwner, otherwise trade.card_not_owned. */
    private void checkOwner(List<UUID> ids, UUID expectedOwner) {
        if (new HashSet<>(ids).size() != ids.size()) {
            // la stessa carta due volte nella stessa lista
            throw new TradeException(HttpStatus.BAD_REQUEST, ErrorCodes.TRADE_CARD_NOT_OWNED,
                    Map.of("instanceId", ids.get(0)));
        }
        Map<UUID, CardInstance> found = cards.findAllById(ids).stream()
                .collect(Collectors.toMap(CardInstance::getId, Function.identity()));
        for (UUID id : ids) {
            CardInstance card = found.get(id);
            if (card == null || !card.getOwnerId().equals(expectedOwner)) {
                throw new TradeException(HttpStatus.BAD_REQUEST, ErrorCodes.TRADE_CARD_NOT_OWNED,
                        Map.of("instanceId", id));
            }
        }
    }

    private boolean areFriends(UUID a, UUID b) {
        return friends.areFriends(a, b);
    }

    /** Starter cards cannot be traded (the ids are already known to exist). */
    private void checkNotStarter(List<UUID> cardIds) {
        if (!cardIds.isEmpty() && cards.findAllById(cardIds).stream().anyMatch(c -> c.getOriginType() == CardOrigin.STARTER)) {
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_CARD_STARTER);
        }
    }

      /** Defense deck cards cannot be traded. */
    private void checkNotInDefenseDeck(List<UUID> cardIds) {
        if (!cardIds.isEmpty() && !deckCards.findCardIdsInDefenseDecks(cardIds).isEmpty()) {
            throw new TradeException(HttpStatus.CONFLICT, ErrorCodes.TRADE_CARD_IN_DEFENSE_DECK);
        }
    }

    private TradeResponse toResponse(Trade trade, UUID currentUserId, PreferredLocales locales) {
        User proposer = users.findById(trade.getProposerId()).orElseThrow();
        User recipient = users.findById(trade.getRecipientId()).orElseThrow();
        String myRole = currentUserId.equals(trade.getProposerId()) ? "PROPOSER" : "RECIPIENT";

        List<TradeItem> items = tradeItems.findByIdTradeId(trade.getId());
        List<UUID> offerIds = items.stream().filter(i -> i.getSide() == TradeSide.OFFER)
                .map(i -> i.getId().cardInstanceId()).toList();
        List<UUID> requestIds = items.stream().filter(i -> i.getSide() == TradeSide.REQUEST)
                .map(i -> i.getId().cardInstanceId()).toList();

        return new TradeResponse(trade.getId(), trade.getStatus(), myRole,
                toUser(proposer), toUser(recipient),
                cardsOf(offerIds, locales), cardsOf(requestIds, locales),
                trade.getCreatedAt(), trade.getResolvedAt());
    }

    /** Trasforma gli id delle carte nella stessa forma di GET /collection. */
    private List<CollectionCardResponse> cardsOf(List<UUID> ids, PreferredLocales locales) {
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<UUID, CardInstance> byId = cards.findAllById(ids).stream()
                .collect(Collectors.toMap(CardInstance::getId, Function.identity()));
        // findAllById non garantisce l'ordine: lo rimetto come nello scambio
        List<CardInstance> ordered = ids.stream().map(byId::get).filter(Objects::nonNull).toList();
        return collection.toViews(ordered, locales);
    }

    private TradeResponse.TradeUser toUser(User u) {
        return new TradeResponse.TradeUser(u.getUsername(), u.getDisplayName(), u.getAvatar());
    }

}
