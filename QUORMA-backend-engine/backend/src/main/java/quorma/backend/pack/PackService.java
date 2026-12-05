package quorma.backend.pack;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.catalogue.ActiveSnapshotService;
import quorma.backend.catalogue.CardDefinitionRepository;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.CardPresenter;
import quorma.backend.catalogue.CardSet;
import quorma.backend.catalogue.CardSetCard;
import quorma.backend.catalogue.CardSetCardRepository;
import quorma.backend.catalogue.CardSetRepository;
import quorma.backend.catalogue.CardSetStatus;
import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.catalogue.CardRepository;
import quorma.backend.collection.CardInstance;
import quorma.backend.collection.CardInstanceRepository;
import quorma.backend.collection.CardOrigin;
import quorma.backend.collection.CardOwnershipHistory;
import quorma.backend.collection.CardOwnershipHistoryRepository;
import quorma.backend.collection.CollectionService;
import quorma.backend.collection.OwnershipReason;
import quorma.backend.common.ErrorCodes;
import quorma.backend.pack.PackDrawer.PoolCard;
import quorma.backend.user.CreditTransaction;
import quorma.backend.user.CreditTransactionRepository;
import quorma.backend.user.CreditTransactionType;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/**
 * Buying and opening packs. A purchase charges the credits and stores the pack unopened; opening it draws the cards and
 * creates the instances. Both can happen in one call ({@link #open}). Every operation is one transaction under the
 * user's row lock: if anything fails, nothing is kept.
 */
@Service
public class PackService {

    private static final Logger LOG = LoggerFactory.getLogger(PackService.class);

    /** {@code credit_transactions.reference_type} of a pack purchase; its reference_id is the pack id. */
    private static final String LEDGER_REFERENCE_TYPE = "PACK";

    private final UserRepository users;
    private final CreditTransactionRepository ledger;
    private final ActiveSnapshotService activeSnapshots;
    private final CardDefinitionRepository definitions;
    private final CardRepository cards;
    private final CardInstanceRepository instances;
    private final CardOwnershipHistoryRepository history;
    private final PackPurchaseRepository purchases;
    private final PackOpeningRepository openings;
    private final CollectionService collection;
    private final PackDrawer drawer;
    private final StoredPackTypeRepository storedTypes;
    private final CardSetRepository sets;
    private final CardSetCardRepository links;
    private final CardPresenter presenter;
    private final PackTypeTextRepository packTypeTexts;

    public PackService(UserRepository users, CreditTransactionRepository ledger, ActiveSnapshotService activeSnapshots,
                       CardDefinitionRepository definitions, CardRepository cards, CardInstanceRepository instances,
                       CardOwnershipHistoryRepository history, PackPurchaseRepository purchases,
                       PackOpeningRepository openings,
                       CollectionService collection, PackDrawer drawer, StoredPackTypeRepository storedTypes,
                       CardSetRepository sets, CardSetCardRepository links, CardPresenter presenter,
                       PackTypeTextRepository packTypeTexts) {
        this.users = users;
        this.ledger = ledger;
        this.activeSnapshots = activeSnapshots;
        this.definitions = definitions;
        this.cards = cards;
        this.instances = instances;
        this.history = history;
        this.purchases = purchases;
        this.openings = openings;
        this.collection = collection;
        this.drawer = drawer;
        this.storedTypes = storedTypes;
        this.sets = sets;
        this.links = links;
        this.presenter = presenter;
        this.packTypeTexts = packTypeTexts;
    }

    /** The pack types on sale: the ones whose set is {@code IN_VENDITA} and that are not closed, cheapest first, each with the set it draws from. */
    @Transactional(readOnly = true)
    public List<PackTypeResponse> list(PreferredLocales locales) {
        List<StoredPackType> types = storedTypes.findAll();
        Map<UUID, CardSet> setById = new HashMap<>();
        sets.findAllById(types.stream().map(StoredPackType::getSetId).collect(Collectors.toSet()))
                .forEach(s -> setById.put(s.getId(), s));
        Map<UUID, CardPresenter.SetRef> refs = presenter.setRefs(setById.keySet(), locales);
        Map<String, String> names = typeNames(types.stream().map(StoredPackType::getCode).toList(), locales);
        return types.stream()
                .filter(t -> t.isOnSale() && setById.get(t.getSetId()).getStatus() == CardSetStatus.IN_VENDITA)
                .sorted(Comparator.comparingLong(StoredPackType::getPrice).thenComparing(StoredPackType::getCode))
                .map(t -> {
                    PackType type = t.toPackType();
                    return new PackTypeResponse(t.getCode(), names.get(t.getCode()), type.price(), type.size(),
                            type.slots(), type.supportSlots(), type.featured(), refs.get(t.getSetId()));
                })
                .toList();
    }

    /** The packs the user bought and has not opened, oldest first. */
    @Transactional(readOnly = true)
    public List<PackPurchaseResponse> unopened(UUID userId, PreferredLocales locales) {
        return describe(purchases.findUnopened(userId), locales);
    }

    /**
     * Buys one pack of the given type and faction and keeps it unopened: the credits are charged now, the cards are
     * drawn when it is opened. The same key again returns the same pack (opened or not) and charges nothing.
     */
    @Transactional
    public PackPurchaseResponse buy(UUID userId, UUID idempotencyKey, PackOpenRequest req, PreferredLocales locales) {
        User user = lockUser(userId);
        PackPurchase purchase = previous(userId, idempotencyKey, req).orElseGet(() -> charge(user, idempotencyKey, req));
        return describe(List.of(purchase), locales).getFirst();
    }

    /**
     * Buys and opens one pack in one transaction. The same key again returns the same pack; a key used by
     * {@link #buy} for a pack not opened yet opens it.
     */
    @Transactional
    public PackOpenResponse open(UUID userId, UUID idempotencyKey, PackOpenRequest req, PreferredLocales locales) {
        User user = lockUser(userId);
        PackPurchase purchase = previous(userId, idempotencyKey, req).orElseGet(() -> charge(user, idempotencyKey, req));
        return openPurchase(purchase, locales);
    }

    /**
     * Opens a pack the user bought. Opening it again returns the same cards (whoever owns them now). 404
     * {@code pack.not_found} for a pack of another user or one that does not exist; 404 {@code pack.no_pool} if the set
     * cannot fill it now (it stays unopened and can be opened later).
     */
    @Transactional
    public PackOpenResponse openBought(UUID userId, UUID packId, PreferredLocales locales) {
        lockUser(userId);
        PackPurchase purchase = purchases.findByIdAndUserId(packId, userId)
                .orElseThrow(() -> new PackException(HttpStatus.NOT_FOUND, ErrorCodes.PACK_NOT_FOUND));
        return openPurchase(purchase, locales);
    }

    // ---- steps ----

    /**
     * Lock the user row before reading the balance or the packs: a concurrent purchase or opening of the same user
     * waits here until this transaction ends, then sees what it left.
     */
    private User lockUser(UUID userId) {
        return users.findByIdForUpdate(userId)
                .orElseThrow(() -> new IllegalStateException("user " + userId + " from a valid JWT not found"));
    }

    /**
     * A repeated request: looked up before the sale and balance checks, so a retry gets its pack even if the type closed
     * or the balance is now too low. The same key for another type or faction is refused.
     */
    private Optional<PackPurchase> previous(UUID userId, UUID idempotencyKey, PackOpenRequest req) {
        Optional<PackPurchase> previous = purchases.findByUserIdAndIdempotencyKey(userId, idempotencyKey);
        previous.ifPresent(p -> {
            if (!p.getPackType().equals(req.packType()) || !p.getFaction().equals(req.faction())) {
                throw new PackException(HttpStatus.UNPROCESSABLE_CONTENT, ErrorCodes.PACK_IDEMPOTENCY_KEY_REUSED);
            }
        });
        return previous;
    }

    /** A new purchase: checks the type, the sale, the balance and that the set can fill the pack now, then charges. */
    private PackPurchase charge(User user, UUID idempotencyKey, PackOpenRequest req) {
        // 1. Pack type: a row of pack_types, which has exactly one set.
        StoredPackType stored = storedTypes.findById(req.packType())
                .orElseThrow(() -> new PackException(HttpStatus.BAD_REQUEST, ErrorCodes.PACK_UNKNOWN_TYPE));
        PackType type = stored.toPackType();

        // 2. Only a type that is on sale, in a set that is on sale, sells packs.
        CardSet set = sets.findById(stored.getSetId()).orElseThrow();
        if (!stored.isOnSale() || set.getStatus() != CardSetStatus.IN_VENDITA) {
            throw new PackException(HttpStatus.CONFLICT, ErrorCodes.PACK_NOT_ON_SALE);
        }

        // 3. Balance.
        if (user.getCredits() < type.price()) {
            throw new PackException(HttpStatus.PAYMENT_REQUIRED, ErrorCodes.PACK_INSUFFICIENT_CREDITS);
        }

        // 4. Never sell a pack that cannot be opened: the same draw as the opening, thrown away. Nothing is written yet.
        UUID snapshotId = activeSnapshot(req.faction());
        draw(pool(set.getId(), snapshotId), type, req.packType(), req.faction());

        // 5. Credits. The purchase's id, generated by the server, is the pack id.
        long creditsAfter = user.getCredits() - type.price();
        PackPurchase purchase = purchases.saveAndFlush(new PackPurchase(user.getId(), idempotencyKey, stored, req.faction(), creditsAfter));
        user.setCredits(creditsAfter);
        ledger.save(new CreditTransaction(user.getId(), -type.price(), creditsAfter, CreditTransactionType.PACK_PURCHASE,
                LEDGER_REFERENCE_TYPE, purchase.getId()));
        return purchase;
    }

    /** Opens a purchase, or returns the cards it gave if it was opened already. */
    private PackOpenResponse openPurchase(PackPurchase purchase, PreferredLocales locales) {
        Optional<PackOpening> done = openings.findById(purchase.getId());
        if (done.isPresent()) {
            // Whoever owns them now: the cards of the pack are returned even if they were traded since.
            return response(purchase, done.get().getSnapshotId(), instances.findByOriginRef(purchase.getId()), locales);
        }

        // The pool is read now: the active snapshot of the faction, the cards of the purchase's set (closed or not: the
        // pack was paid for). The contents are the purchase's own, whatever the type says today.
        UUID snapshotId = activeSnapshot(purchase.getFaction());
        List<UUID> drawn = draw(pool(purchase.getSetId(), snapshotId), purchase.contents(), purchase.getPackType(),
                purchase.getFaction());
        openings.save(new PackOpening(purchase.getId(), purchase.getFaction(), snapshotId));

        // One instance per drawn card, even for duplicates. Instances first, the history needs their ids.
        UUID userId = purchase.getUserId();
        Instant now = Instant.now();
        List<CardInstance> created = new ArrayList<>(drawn.size());
        for (UUID cardId : drawn) {
            created.add(new CardInstance(userId, cardId, CardOrigin.PACK, purchase.getId(), now));
        }
        instances.saveAll(created);
        List<CardOwnershipHistory> entries = new ArrayList<>(created.size());
        for (CardInstance instance : created) {
            entries.add(new CardOwnershipHistory(instance.getId(), null, userId, OwnershipReason.PACK, null));
        }
        history.saveAll(entries);

        // Flush so a constraint violation (a second opening of the same pack) surfaces here, inside the transaction.
        instances.flush();
        return response(purchase, snapshotId, created, locales);
    }

    private UUID activeSnapshot(String faction) {
        return activeSnapshots.activeId(faction).orElseThrow(() -> new PackException(HttpStatus.NOT_FOUND, ErrorCodes.PACK_NO_POOL));
    }

    /**
     * The pool of a pack: the cards of its set that are in the snapshot (the set's link to a card is what puts it in a
     * pack; a card in no set is in the game but in no pack).
     */
    private List<PoolCard> pool(UUID setId, UUID snapshotId) {
        Set<UUID> inSet = links.findBySetId(setId).stream().map(CardSetCard::getCardId).collect(Collectors.toSet());
        List<UUID> poolCardIds = definitions.findBySnapshotId(snapshotId).stream()
                .map(c -> c.getCardId())
                .filter(inSet::contains)
                .toList();
        return cards.findAllById(poolCardIds).stream()
                .map(card -> new PoolCard(card.getId(), card.getKind(),
                        card.getKind() == CardKind.CREATURE ? Tier.ofRank(card.getRank()) : null))
                .toList();
    }

    private List<UUID> draw(List<PoolCard> pool, PackType contents, String packType, String faction) {
        try {
            return drawer.draw(pool, contents);
        } catch (IllegalStateException e) {
            // The pool of the set cannot fill a slot of the pack (a card was taken out of the set since it was published).
            // The engine checks this at every publish; here it is a clean refusal, not a failure.
            LOG.warn("pack {} cannot be filled for {}: {}", packType, faction, e.getMessage());
            throw new PackException(HttpStatus.NOT_FOUND, ErrorCodes.PACK_NO_POOL);
        }
    }

    // ---- responses ----

    private PackOpenResponse response(PackPurchase purchase, UUID snapshotId, List<CardInstance> packCards, PreferredLocales locales) {
        return new PackOpenResponse(purchase.getId(), purchase.getPackType(), snapshotId,
                purchase.getPrice(), purchase.getCreditsAfter(), collection.toViews(packCards, locales));
    }

    private List<PackPurchaseResponse> describe(List<PackPurchase> packs, PreferredLocales locales) {
        Map<UUID, CardPresenter.SetRef> refs = presenter.setRefs(packs.stream().map(PackPurchase::getSetId).collect(Collectors.toSet()), locales);
        Map<String, String> names = typeNames(packs.stream().map(PackPurchase::getPackType).distinct().toList(), locales);
        return packs.stream()
                .map(p -> new PackPurchaseResponse(p.getId(), p.getPackType(), names.get(p.getPackType()), p.getFaction(),
                        refs.get(p.getSetId()), p.contents().size(), p.getPrice(), p.getCreditsAfter(), p.getCreatedAt()))
                .toList();
    }

    /** The name of each type in the first language of the list it has (Italian last); absent if it has no name at all. */
    private Map<String, String> typeNames(List<String> codes, PreferredLocales locales) {
        List<String> candidates = locales.candidates();
        Map<String, PackTypeText> best = new HashMap<>();
        for (PackTypeText row : packTypeTexts.findByPackTypeCodeIn(codes)) {
            PackTypeText current = best.get(row.getPackTypeCode());
            int rank = candidates.indexOf(row.getLocale());
            if (rank >= 0 && (current == null || rank < candidates.indexOf(current.getLocale()))) {
                best.put(row.getPackTypeCode(), row);
            }
        }
        Map<String, String> names = new HashMap<>();
        best.forEach((code, row) -> names.put(code, row.getName()));
        return names;
    }
}
