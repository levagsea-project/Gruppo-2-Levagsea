-- Pack types: one row per kind of pack. A pack type has exactly one set; its pool is the definitions of the active
-- snapshot of the faction that belong to that set (card_set_cards). A pack type is on sale while its set is
-- IN_VENDITA and its on_sale flag is true (an admin closes one type by hand; the set's other types stay on sale).
--   slots_tier_N : number of creatures of Tier N (1: ranks 2-6, 2: 7-10, 3: J/Q/K, 4: Ace); support_slots: extra cards
--   that are a spell or an equipment (no Tier). A pack holds at least one card.
CREATE TABLE pack_types
(
    code          varchar(32) PRIMARY KEY CHECK (code ~ '^[a-z0-9_]+$'),
    set_id        uuid        NOT NULL REFERENCES card_sets (id) ON DELETE RESTRICT,
    price         bigint      NOT NULL CHECK (price > 0),
    slots_tier_1  smallint    NOT NULL DEFAULT 0 CHECK (slots_tier_1 >= 0),
    slots_tier_2  smallint    NOT NULL DEFAULT 0 CHECK (slots_tier_2 >= 0),
    slots_tier_3  smallint    NOT NULL DEFAULT 0 CHECK (slots_tier_3 >= 0),
    slots_tier_4  smallint    NOT NULL DEFAULT 0 CHECK (slots_tier_4 >= 0),
    support_slots smallint    NOT NULL DEFAULT 0 CHECK (support_slots >= 0),
    featured      boolean     NOT NULL DEFAULT false,
    on_sale       boolean     NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CHECK (slots_tier_1 + slots_tier_2 + slots_tier_3 + slots_tier_4 + support_slots >= 1),
    -- Lets pack_purchases tie a purchase to the set the type had.
    UNIQUE (code, set_id)
);

-- The name of a pack type in each language, like card_set_texts for a set. Mutable, outside every snapshot. Optional:
-- a type with no name in the language asked for falls back to Italian, then to no name (the client shows its own).
CREATE TABLE pack_type_texts
(
    pack_type_code varchar(32)  NOT NULL REFERENCES pack_types (code) ON DELETE CASCADE,
    locale         varchar(8)   NOT NULL CHECK (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
    name           varchar(100) NOT NULL CHECK (btrim(name) <> ''),
    updated_at     timestamptz  NOT NULL DEFAULT now(),
    PRIMARY KEY (pack_type_code, locale)
);

-- Pack purchases: one row per pack bought, opened or not. Append-only.
-- id is the pack id: credit_transactions.reference_id of the purchase and card_instances.origin_ref of its cards point to it.
-- idempotency_key is chosen by the client and is only meaningful together with user_id: a retry of the same
-- purchase sends the same key and gets the same pack back instead of buying a second one.
-- The contents (slots, support_slots) are the type's at the purchase: an admin may change the type later, a pack keeps
-- what was paid for. The cards are drawn only when the pack is opened (pack_openings).
CREATE TABLE pack_purchases
(
    id              uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    idempotency_key uuid        NOT NULL,
    pack_type       varchar(32) NOT NULL,
    set_id          uuid        NOT NULL,
    faction         varchar(24) NOT NULL CHECK (faction IN ('RESISTENZA_UMANA', 'POTENZE_ARTIFICIALI')),
    slots_tier_1    smallint    NOT NULL CHECK (slots_tier_1 >= 0),
    slots_tier_2    smallint    NOT NULL CHECK (slots_tier_2 >= 0),
    slots_tier_3    smallint    NOT NULL CHECK (slots_tier_3 >= 0),
    slots_tier_4    smallint    NOT NULL CHECK (slots_tier_4 >= 0),
    support_slots   smallint    NOT NULL CHECK (support_slots >= 0),
    price           bigint      NOT NULL CHECK (price > 0),
    credits_after   bigint      NOT NULL CHECK (credits_after >= 0),
    created_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (slots_tier_1 + slots_tier_2 + slots_tier_3 + slots_tier_4 + support_slots >= 1),
    -- The set is the pack type's own: a type cannot change set, nor be deleted, once packs were sold (create a new type).
    FOREIGN KEY (pack_type, set_id) REFERENCES pack_types (code, set_id) ON DELETE RESTRICT,
    -- One pack per user and key: defence against a double charge.
    CONSTRAINT pack_purchases_user_key_uq UNIQUE (user_id, idempotency_key),
    -- Lets pack_openings repeat the faction for its snapshot.
    UNIQUE (id, faction)
);
CREATE INDEX pack_purchases_user_idx ON pack_purchases (user_id, created_at);

CREATE TRIGGER pack_purchases_immutable
    BEFORE UPDATE OR DELETE
    ON pack_purchases
    FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

-- Pack openings: at most one per purchase, written when the player opens the pack. Append-only, so a pack is opened
-- once: an unopened pack is a purchase with no row here. The cards are drawn from the active snapshot of the faction
-- at that moment (snapshot_id), among the cards of the purchase's set.
CREATE TABLE pack_openings
(
    pack_id     uuid PRIMARY KEY,
    faction     varchar(24) NOT NULL,
    snapshot_id uuid        NOT NULL,
    opened_at   timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (pack_id, faction) REFERENCES pack_purchases (id, faction) ON DELETE RESTRICT,
    -- The snapshot must be of the pack's faction.
    FOREIGN KEY (snapshot_id, faction) REFERENCES pool_snapshots (id, faction) ON DELETE RESTRICT
);

CREATE TRIGGER pack_openings_immutable
    BEFORE UPDATE OR DELETE
    ON pack_openings
    FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();
