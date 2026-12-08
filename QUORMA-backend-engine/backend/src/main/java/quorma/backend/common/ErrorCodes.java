package quorma.backend.common;

/**
 * Error codes returned to clients instead of translated text. Each one is a key of {@code data/labels/<locale>.json},
 * where the frontend finds the message in the player's language. Never rename one without renaming it there too
 * ({@code data/validate.py} only checks the labels files, not this class).
 *
 * <p>One class for every domain, because label keys are one shared namespace. Add new codes in the section of their
 * domain, and the key to both {@code it.json} and {@code en.json} in the same commit.
 */
public final class ErrorCodes {

    public static final String VALIDATION_FAILED = "validation.failed";
    public static final String REQUIRED = "validation.required";
    public static final String USERNAME_PATTERN = "validation.username.pattern";
    public static final String EMAIL_INVALID = "validation.email.invalid";
    public static final String EMAIL_MAX_LENGTH = "validation.email.max_length";
    public static final String PASSWORD_SIZE = "validation.password.size";
    public static final String MAX_UTF8_BYTES = "validation.max_utf8_bytes";
    public static final String DISPLAY_NAME_PATTERN = "validation.display_name.pattern";
    public static final String AVATAR_UNKNOWN = "validation.avatar.unknown";
    public static final String NAME_NOT_ALLOWED = "validation.name.not_allowed";
    public static final String FACTION_UNKNOWN = "validation.faction.unknown";
    public static final String DECK_NAME_MAX_LENGTH = "validation.deck_name.max_length";
    public static final String REASON_SIZE = "validation.reason.size";
    public static final String AMOUNT_RANGE = "validation.amount.range";
    public static final String VOLUME_RANGE = "validation.volume.range";
    public static final String SPEED_UNKNOWN = "validation.speed.unknown";
    public static final String BATTLE_SPEED_RANGE = "validation.battle_speed.range";
    public static final String LANGUAGE_UNKNOWN = "validation.language.unknown";
    public static final String TOPIC_UNKNOWN = "validation.topic.unknown";
    public static final String MESSAGE_SIZE = "validation.message.size";
    public static final String SUBJECT_MAX_LENGTH = "validation.subject.max_length";
    public static final String TITLE_MAX_LENGTH = "validation.title.max_length";
    public static final String SUMMARY_MAX_LENGTH = "validation.summary.max_length";
    public static final String BODY_MAX_LENGTH = "validation.body.max_length";
    public static final String STATUS_UNKNOWN = "validation.status.unknown";

    public static final String USERNAME_TAKEN = "auth.username_taken";
    public static final String EMAIL_TAKEN = "auth.email_taken";
    public static final String CREDENTIALS_TAKEN = "auth.credentials_taken";
    public static final String CURRENT_PASSWORD_WRONG = "auth.current_password_wrong";
    public static final String INVALID_CREDENTIALS = "auth.invalid_credentials";
    public static final String ACCOUNT_DISABLED = "auth.account_disabled";
    public static final String UNAUTHORIZED = "auth.unauthorized";
    public static final String FORBIDDEN = "auth.forbidden";
    public static final String AUDIENCE_UNKNOWN = "auth.audience_unknown";

    public static final String LABELS_LOCALE_UNKNOWN = "labels.locale_unknown";

    public static final String PACK_UNKNOWN_TYPE = "pack.unknown_type";
    public static final String PACK_INSUFFICIENT_CREDITS = "pack.insufficient_credits";
    public static final String PACK_NO_POOL = "pack.no_pool";
    public static final String PACK_NOT_ON_SALE = "pack.not_on_sale";
    public static final String PACK_NOT_FOUND = "pack.not_found";
    public static final String PACK_IDEMPOTENCY_KEY_INVALID = "pack.idempotency_key_invalid";
    public static final String PACK_IDEMPOTENCY_KEY_REUSED = "pack.idempotency_key_reused";

    public static final String DECK_NOT_FOUND = "deck.not_found";
    public static final String DECK_NAME_TAKEN = "deck.name_taken";
    public static final String DECK_DEFENSE_UNDELETABLE = "deck.defense_undeletable";
    public static final String DECK_OUTDATED = "deck.outdated";
    public static final String DECK_DEFENSE_REQUIRED = "deck.defense_required";
    public static final String DECK_CONFLICT = "deck.conflict";
    public static final String DECK_INVALID = "deck.invalid";
    public static final String DECK_SIZE = "deck.size";
    public static final String DECK_CREATURE_COUNT = "deck.creature_count";
    public static final String DECK_DUPLICATE_SLOT = "deck.duplicate_slot";
    public static final String DECK_INSTANCE_DUPLICATED = "deck.instance_duplicated";
    public static final String DECK_INSTANCE_NOT_FOUND = "deck.instance_not_found";
    public static final String DECK_SNAPSHOT_INVALID = "deck.snapshot_invalid";
    public static final String DECK_CARD_WRONG_FACTION = "deck.card_wrong_faction";
    public static final String DECK_CARD_NO_DEFINITION = "deck.card_no_definition";

    public static final String CATALOGUE_DRAFT_NOT_FOUND = "catalogue.draft_not_found";
    public static final String CATALOGUE_DRAFT_OPEN_EXISTS = "catalogue.draft_open_exists";
    public static final String CATALOGUE_DRAFT_CLOSED = "catalogue.draft_closed";
    public static final String CATALOGUE_DRAFT_STALE = "catalogue.draft_stale";
    public static final String CATALOGUE_DRAFT_INVALID = "catalogue.draft_invalid";
    public static final String CATALOGUE_ITEM_INVALID = "catalogue.item_invalid";
    public static final String CATALOGUE_IMPORT_INVALID = "catalogue.import_invalid";
    public static final String CATALOGUE_IMPORT_TOO_LARGE = "catalogue.import_too_large";
    public static final String CATALOGUE_ABILITIES_INVALID = "catalogue.abilities_invalid";
    public static final String CATALOGUE_CARD_NOT_FOUND = "catalogue.card_not_found";
    public static final String CATALOGUE_SET_NOT_FOUND = "catalogue.set_not_found";
    public static final String CATALOGUE_SET_INVALID = "catalogue.set_invalid";
    public static final String CATALOGUE_TEXT_INVALID = "catalogue.text_invalid";
    public static final String CATALOGUE_TEXT_NAME_TAKEN = "catalogue.text_name_taken";
    public static final String CATALOGUE_PACK_TYPE_NOT_FOUND = "catalogue.pack_type_not_found";
    public static final String CATALOGUE_PACK_TYPE_INVALID = "catalogue.pack_type_invalid";
    public static final String CATALOGUE_PACK_TYPE_CONFLICT = "catalogue.pack_type_conflict";

    public static final String REPLAY_ENGINE_VERSION_MISMATCH = "replay.engine_version_mismatch";
    public static final String REPLAY_RULESET_MISMATCH = "replay.ruleset_mismatch";
    public static final String REPLAY_RESULT_MISMATCH = "replay.result_mismatch";

    public static final String CHALLENGE_NOT_FOUND = "challenge.not_found";
    public static final String CHALLENGE_NOT_PENDING = "challenge.not_pending";
    public static final String CHALLENGE_EXPIRED = "challenge.expired";
    public static final String CHALLENGE_SELF = "challenge.self";
    public static final String CHALLENGE_OPPONENT_NOT_FOUND = "challenge.opponent_not_found";
    public static final String CHALLENGE_ALREADY_PENDING = "challenge.already_pending";
    public static final String CHALLENGE_DECKS_INVALID = "challenge.decks_invalid";

    public static final String ROOM_NOT_FOUND = "room.not_found";
    public static final String ROOM_NOT_OPEN = "room.not_open";
    public static final String ROOM_EXPIRED = "room.expired";
    public static final String ROOM_OWN_ROOM = "room.own_room";
    public static final String ROOM_ALREADY_OPEN = "room.already_open";

    public static final String MATCHMAKING_NO_OPPONENT = "matchmaking.no_opponent";
    public static final String MATCH_NOT_FOUND = "match.not_found";

    public static final String TRADE_EMPTY = "trade.empty";
    public static final String TRADE_TOO_MANY_CARDS = "trade.too_many_cards";
    public static final String TRADE_CARD_NOT_OWNED = "trade.card_not_owned";
    public static final String TRADE_INVALID_ROLE = "trade.invalid_role";
    public static final String TRADE_NOT_FRIENDS = "trade.not_friends";
    public static final String TRADE_CARD_IN_DEFENSE_DECK = "trade.card_in_defense_deck";
    /** A card of a starter deck (origin STARTER) never leaves its first owner. */
    public static final String TRADE_CARD_STARTER = "trade.card_starter";
    public static final String TRADE_LIMIT = "trade.limit";
    public static final String TRADE_NOT_FOUND = "trade.not_found";
    public static final String TRADE_NOT_PENDING = "trade.not_pending";
    public static final String TRADE_CARD_UNAVAILABLE = "trade.card_unavailable";

    public static final String USER_NOT_FOUND = "user.not_found";

    public static final String ADMIN_NOT_A_PLAYER = "admin.not_a_player";
    public static final String ADMIN_AMOUNT_ZERO = "admin.amount_zero";
    public static final String ADMIN_BALANCE_NEGATIVE = "admin.balance_negative";
    public static final String ADMIN_RANGE_INVALID = "admin.range_invalid";
    public static final String ADMIN_NOT_AN_ADMIN = "admin.not_an_admin";
    public static final String ADMIN_OWN_PASSWORD = "admin.own_password";

    public static final String NEWS_NOT_FOUND = "news.not_found";
    public static final String NEWS_ITALIAN_REQUIRED = "news.italian_required";
    public static final String NEWS_LOCALE_INVALID = "news.locale_invalid";

    public static final String CONTACT_NOT_FOUND = "contact.not_found";
    public static final String CONTACT_RATE_LIMITED = "contact.rate_limited";

    public static final String ENGINE_INPUT_INVALID = "engine.input_invalid";
    public static final String ENGINE_UNAVAILABLE = "engine.unavailable";

    public static final String NOT_IMPLEMENTED = "error.not_implemented";

    public static final String DECK_INCOMPLETE = "deck.incomplete";

    public static final String FRIEND_SELF = "friend.self";
    public static final String FRIEND_ALREADY_FRIENDS = "friend.already_friends";
    public static final String FRIEND_REQUEST_PENDING = "friend.request_pending";
    public static final String FRIEND_BLOCKED = "friend.blocked";
    public static final String FRIEND_LIMIT = "friend.limit";
    public static final String FRIEND_REQUEST_NOT_FOUND = "friend.request_not_found";
    public static final String FRIEND_REQUEST_NOT_PENDING = "friend.request_not_pending";
    public static final String FRIEND_NOT_FOUND = "friend.not_found";
    public static final String SEARCH_TOO_SHORT = "search.too_short";

    private ErrorCodes() {
    }
}
