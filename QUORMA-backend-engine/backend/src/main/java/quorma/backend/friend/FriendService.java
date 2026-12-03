package quorma.backend.friend;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.collection.CollectionCardResponse;
import quorma.backend.collection.CollectionResponse;
import quorma.backend.collection.CollectionService;
import quorma.backend.common.ErrorCodes;
import quorma.backend.deck.DeckCardRepository;
import quorma.backend.trade.Trade;
import quorma.backend.trade.TradeRepository;
import quorma.backend.trade.TradeStatus;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

@Service
public class FriendService {

    private static final int MAX_FRIENDS = 200;
    private static final int MAX_PENDING_SENT = 50;
    private static final int SEARCH_MIN_LENGTH = 3;
    private static final int SEARCH_MAX_RESULTS = 20;

    /** The result of sending a request: a new request (201) or an immediate friendship (200). */
    public record SendResult(FriendRequestItem request, FriendResponse friend) {
    }

    private final FriendRequestRepository requests;
    private final FriendshipRepository friendships;
    private final UserBlockRepository blocks;
    private final UserRepository users;
    private final TradeRepository trades;
    private final DeckCardRepository deckCards;
    private final CollectionService collection;

    public FriendService(FriendRequestRepository requests, FriendshipRepository friendships,
                         UserBlockRepository blocks, UserRepository users, TradeRepository trades,
                         DeckCardRepository deckCards, CollectionService collection) {
        this.requests = requests;
        this.friendships = friendships;
        this.blocks = blocks;
        this.users = users;
        this.trades = trades;
        this.deckCards = deckCards;
        this.collection = collection;
    }

    // ---------------------------------------------------------------- friends

    @Transactional(readOnly = true)
    public List<FriendResponse> listFriends(UUID me) {
        Map<UUID, Instant> since = new HashMap<>();
        for (Friendship f : friendships.findAllOf(me)) {
            since.put(otherOf(f.getId(), me), f.getCreatedAt());
        }
        Map<UUID, User> byId = userMap(since.keySet());
        return since.entrySet().stream()
                .map(e -> toFriend(byId.get(e.getKey()), e.getValue()))
                .sorted(Comparator.comparing(FriendResponse::username, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    @Transactional
    public void removeFriend(UUID me, String username) {
        User other = users.findByUsernameIgnoreCase(clean(username))
                .orElseThrow(() -> new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.FRIEND_NOT_FOUND));
        FriendshipId id = FriendshipId.of(me, other.getId());
        if (!friendships.existsById(id)) {
            throw new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.FRIEND_NOT_FOUND);
        }
        friendships.deleteById(id);
        cancelPendingTrades(me, other.getId());
    }

    /** The cards of a friend that can be traded: all but the starter cards and the ones in a defense deck. */
    @Transactional(readOnly = true)
    public CollectionResponse friendCollection(UUID me, String username, PreferredLocales locales) {
        UUID friend = users.findByUsernameIgnoreCase(clean(username))
                .map(User::getId)
                .filter(id -> areFriends(me, id))
                .orElseThrow(() -> new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.FRIEND_NOT_FOUND));
        CollectionResponse all = collection.get(friend, locales);
        if (all.cards().isEmpty()) {
            return all;
        }
        Set<UUID> locked = Set.copyOf(deckCards.findCardIdsInDefenseDecks(
                all.cards().stream().map(CollectionCardResponse::cardInstanceId).toList()));
        return new CollectionResponse(all.snapshotIds(),
                all.cards().stream().filter(c -> !locked.contains(c.cardInstanceId()) && !"STARTER".equals(c.originType())).toList());
    }

    /** True if the two are friends and neither has blocked the other. Used by trades. */
    @Transactional(readOnly = true)
    public boolean areFriends(UUID a, UUID b) {
        return friendships.existsById(FriendshipId.of(a, b)) && blocks.countBetween(a, b) == 0;
    }

    // ---------------------------------------------------------------- requests

    @Transactional(readOnly = true)
    public FriendRequestResponse listRequests(UUID me) {
        List<FriendRequest> received =
                requests.findByRecipientIdAndStatusOrderByCreatedAtDesc(me, FriendRequestStatus.PENDING);
        List<FriendRequest> sent =
                requests.findBySenderIdAndStatusOrderByCreatedAtDesc(me, FriendRequestStatus.PENDING);

        Set<UUID> ids = new java.util.HashSet<>();
        received.forEach(r -> ids.add(r.getSenderId()));
        sent.forEach(r -> ids.add(r.getRecipientId()));
        Map<UUID, User> byId = userMap(ids);

        return new FriendRequestResponse(
                received.stream().map(r -> toItem(r, byId.get(r.getSenderId()))).toList(),
                sent.stream().map(r -> toItem(r, byId.get(r.getRecipientId()))).toList());
    }

    @Transactional
    public SendResult sendRequest(UUID me, String username) {
        User target = findPlayer(username);
        UUID other = target.getId();

        if (other.equals(me)) {
            throw new FriendException(HttpStatus.BAD_REQUEST, ErrorCodes.FRIEND_SELF);
        }
        lockPair(me, other);
        // if the other player blocked me, I must not be able to tell: it looks like the user does not exist
        if (blocks.existsById(new UserBlockId(other, me))) {
            throw new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND);
        }
        if (blocks.existsById(new UserBlockId(me, other))) {
            throw new FriendException(HttpStatus.FORBIDDEN, ErrorCodes.FRIEND_BLOCKED);
        }
        if (friendships.existsById(FriendshipId.of(me, other))) {
            throw new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_ALREADY_FRIENDS);
        }
        if (requests.findBySenderIdAndRecipientIdAndStatus(me, other, FriendRequestStatus.PENDING).isPresent()) {
            throw new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_REQUEST_PENDING);
        }

        // the other player had already invited me: it becomes a friendship right away
        Optional<FriendRequest> reverse =
                requests.findBySenderIdAndRecipientIdAndStatus(other, me, FriendRequestStatus.PENDING);
        if (reverse.isPresent()) {
            checkFriendLimit(me);
            checkFriendLimit(other);
            befriend(reverse.get());
            return new SendResult(null, toFriend(target, Instant.now()));
        }

        checkFriendLimit(me);
        if (requests.countBySenderIdAndStatus(me, FriendRequestStatus.PENDING) >= MAX_PENDING_SENT) {
            throw new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_LIMIT);
        }
        FriendRequest request = requests.save(new FriendRequest(me, other));
        return new SendResult(toItem(request, target), null);
    }

    @Transactional
    public FriendResponse acceptRequest(UUID me, UUID requestId) {
        FriendRequest request = findPendingFor(requestId, me, true);
        checkFriendLimit(me);
        checkFriendLimit(request.getSenderId());
        befriend(request);
        User sender = users.findById(request.getSenderId()).orElseThrow();
        return toFriend(sender, Instant.now());
    }

    @Transactional
    public void declineRequest(UUID me, UUID requestId) {
        FriendRequest request = findPendingFor(requestId, me, true);
        request.setStatus(FriendRequestStatus.DECLINED);
        request.setResolvedAt(Instant.now());
    }

    @Transactional
    public void cancelRequest(UUID me, UUID requestId) {
        FriendRequest request = findPendingFor(requestId, me, false);
        request.setStatus(FriendRequestStatus.CANCELLED);
        request.setResolvedAt(Instant.now());
    }

    // ---------------------------------------------------------------- search

    @Transactional(readOnly = true)
    public List<UserSearchResult> search(UUID me, String q) {
        String prefix = q == null ? "" : q.trim();
        if (prefix.length() < SEARCH_MIN_LENGTH) {
            throw new FriendException(HttpStatus.BAD_REQUEST, ErrorCodes.SEARCH_TOO_SHORT,
                    Map.of("min", SEARCH_MIN_LENGTH));
        }
        String pattern = escapeLike(prefix.toLowerCase(Locale.ROOT)) + "%";
        List<User> found = users.searchPlayers(me, pattern, Role.PLAYER, PageRequest.of(0, SEARCH_MAX_RESULTS));

        Set<UUID> friendIds = friendships.findAllOf(me).stream()
                .map(f -> otherOf(f.getId(), me)).collect(Collectors.toSet());
        Set<UUID> sentTo = requests.findBySenderIdAndStatusOrderByCreatedAtDesc(me, FriendRequestStatus.PENDING)
                .stream().map(FriendRequest::getRecipientId).collect(Collectors.toSet());
        Set<UUID> receivedFrom = requests
                .findByRecipientIdAndStatusOrderByCreatedAtDesc(me, FriendRequestStatus.PENDING)
                .stream().map(FriendRequest::getSenderId).collect(Collectors.toSet());

        return found.stream().map(u -> {
            String relation = "NONE";
            if (friendIds.contains(u.getId())) {
                relation = "FRIEND";
            } else if (sentTo.contains(u.getId())) {
                relation = "REQUEST_SENT";
            } else if (receivedFrom.contains(u.getId())) {
                relation = "REQUEST_RECEIVED";
            }
            return new UserSearchResult(u.getUsername(), u.getDisplayName(), u.getAvatar(), relation);
        }).toList();
    }

    // ---------------------------------------------------------------- blocks

    @Transactional(readOnly = true)
    public List<UserSummary> listBlocks(UUID me) {
        List<UserBlock> list = blocks.findByIdBlockerIdOrderByCreatedAtDesc(me);
        Map<UUID, User> byId = userMap(list.stream().map(b -> b.getId().blockedId()).toList());
        return list.stream()
                .map(b -> byId.get(b.getId().blockedId()))
                .map(u -> new UserSummary(u.getUsername(), u.getDisplayName(), u.getAvatar()))
                .toList();
    }

    @Transactional
    public void block(UUID me, String username) {
        User target = findPlayer(username);
        UUID other = target.getId();
        if (other.equals(me)) {
            throw new FriendException(HttpStatus.BAD_REQUEST, ErrorCodes.FRIEND_SELF);
        }
        lockPair(me, other);
        UserBlockId id = new UserBlockId(me, other);
        if (blocks.existsById(id)) {
            return; // idempotent
        }
        blocks.save(new UserBlock(id));

        FriendshipId friendshipId = FriendshipId.of(me, other);
        if (friendships.existsById(friendshipId)) {
            friendships.deleteById(friendshipId);
        }
        Instant now = Instant.now();
        for (FriendRequest r : requests.findBetween(me, other, FriendRequestStatus.PENDING)) {
            r.setStatus(FriendRequestStatus.CANCELLED);
            r.setResolvedAt(now);
        }
        cancelPendingTrades(me, other);
    }

    @Transactional
    public void unblock(UUID me, String username) {
        // idempotent: if the user does not exist or was not blocked, nothing happens
        users.findByUsernameIgnoreCase(clean(username)).ifPresent(u -> {
            UserBlockId id = new UserBlockId(me, u.getId());
            if (blocks.existsById(id)) {
                blocks.deleteById(id);
            }
        });
    }

    // ---------------------------------------------------------------- helpers

    /** The request exists, I am the recipient (or the sender) and it is PENDING. */
    private FriendRequest findPendingFor(UUID requestId, UUID me, boolean asRecipient) {
        FriendRequest request = requests.findById(requestId)
                .filter(r -> me.equals(asRecipient ? r.getRecipientId() : r.getSenderId()))
                .orElseThrow(() -> new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.FRIEND_REQUEST_NOT_FOUND));
        if (request.getStatus() != FriendRequestStatus.PENDING) {
            throw new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_REQUEST_NOT_PENDING);
        }
        return request;
    }

    /**
     * Locks the two accounts until the transaction ends, so that two operations on the same pair (two requests that
     * cross, a block sent twice) run one after the other. Always in the same order, to avoid deadlocks.
     */
    private void lockPair(UUID a, UUID b) {
        FriendshipId pair = FriendshipId.of(a, b);
        users.findByIdForUpdate(pair.userAId()).orElseThrow();
        users.findByIdForUpdate(pair.userBId()).orElseThrow();
    }

    /** Marks the request ACCEPTED and creates the friendship. */
    private void befriend(FriendRequest request) {
        friendships.save(new Friendship(FriendshipId.of(request.getSenderId(), request.getRecipientId())));
        request.setStatus(FriendRequestStatus.ACCEPTED);
        request.setResolvedAt(Instant.now());
    }

    private void checkFriendLimit(UUID userId) {
        if (friendships.countOf(userId) >= MAX_FRIENDS) {
            throw new FriendException(HttpStatus.CONFLICT, ErrorCodes.FRIEND_LIMIT);
        }
    }

    /** Removing a friend or blocking cancels the PENDING trades between the two. */
    private void cancelPendingTrades(UUID a, UUID b) {
        Instant now = Instant.now();
        for (Trade t : trades.findBetween(a, b, TradeStatus.PENDING)) {
            t.setStatus(TradeStatus.CANCELLED);
            t.setResolvedAt(now);
        }
    }

    /** A player (not an admin) by username; otherwise user.not_found. */
    private User findPlayer(String username) {
        return users.findByUsernameIgnoreCase(clean(username))
                .filter(u -> u.getRole() == Role.PLAYER)
                .orElseThrow(() -> new FriendException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND));
    }

    private static String clean(String username) {
        return username == null ? "" : username.trim();
    }

    private static UUID otherOf(FriendshipId id, UUID me) {
        return id.userAId().equals(me) ? id.userBId() : id.userAId();
    }

    private Map<UUID, User> userMap(java.util.Collection<UUID> ids) {
        return users.findAllById(ids).stream().collect(Collectors.toMap(User::getId, Function.identity()));
    }

    /** Escapes the LIKE wildcards of the text typed by the player ('!' is the escape character). */
    private static String escapeLike(String s) {
        return s.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }

    private FriendResponse toFriend(User u, Instant since) {
        return new FriendResponse(u.getUsername(), u.getDisplayName(), u.getAvatar(), since);
    }

    private FriendRequestItem toItem(FriendRequest r, User other) {
        return new FriendRequestItem(r.getId(), other.getUsername(), other.getDisplayName(), other.getAvatar(),
                r.getCreatedAt());
    }
}