-- Users and economy.
-- users.version backs JPA @Version (optimistic locking). credit_transactions is an append-only ledger.

-- Shared guard for append-only tables (ledger, snapshots, matches, ...).
CREATE FUNCTION forbid_update_delete() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    RAISE EXCEPTION '% on % is not allowed: the table is immutable', TG_OP, TG_TABLE_NAME;
END
$$;

CREATE TABLE users
(
    id            uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    username      varchar(32)  NOT NULL CHECK (username ~ '^[A-Za-z0-9_.-]{3,32}$'),
    email         varchar(254) NOT NULL CHECK (position('@' IN email) > 1),
    -- Shown to other players; not unique (the username is the identity). The avatar is a code from data/profile/avatars.json.
    display_name  varchar(32)  NOT NULL CHECK (display_name ~ '^[A-Za-z0-9_.-]{3,32}$'),
    avatar        varchar(32)  NOT NULL,
    password_hash varchar(100) NOT NULL,
    role          varchar(16)  NOT NULL DEFAULT 'PLAYER' CHECK (role IN ('PLAYER', 'ADMIN')),
    credits       bigint       NOT NULL DEFAULT 0 CHECK (credits >= 0),
    version       bigint       NOT NULL DEFAULT 0,
    -- Ranked rating (RankedScoring). Written only by a plain UPDATE (UserRepository.addRating), so it does not touch version.
    rating        integer      NOT NULL DEFAULT 1000 CHECK (rating >= 0),
    -- A password change ends every session opened before it: the token carries this number (claim "tv"), the
    -- resource server refuses a token with another one, and the change adds 1. Written only by a plain UPDATE
    -- (UserRepository.updatePasswordHash), never by saving the entity, so it does not touch version.
    token_version integer      NOT NULL DEFAULT 0,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    -- An admin can disable a player's account: no login, and the sessions already open end (the same statement adds 1
    -- to token_version). Null = active. Written only by a plain UPDATE (UserRepository.disable / enable).
    disabled_at   timestamptz,
    -- Admins manage the game but do not play it: they never hold a credit balance.
    CONSTRAINT users_admin_has_no_credits CHECK (role = 'PLAYER' OR credits = 0),
    CONSTRAINT users_admin_never_disabled CHECK (role = 'PLAYER' OR disabled_at IS NULL)
);
CREATE UNIQUE INDEX users_username_lower_uq ON users (lower(username));
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

CREATE TABLE credit_transactions
(
    id             uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    amount         bigint      NOT NULL CHECK (amount <> 0),
    balance_after  bigint      NOT NULL CHECK (balance_after >= 0),
    type           varchar(24) NOT NULL CHECK (type IN
                                                ('REGISTRATION_BONUS', 'PACK_PURCHASE', 'TRADE', 'MATCH_REWARD',
                                                 'MATCH_WIN_BONUS', 'ADJUSTMENT')),
    reference_type varchar(32),
    reference_id   uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK ((reference_type IS NULL) = (reference_id IS NULL))
);
CREATE INDEX credit_transactions_user_idx ON credit_transactions (user_id, created_at);
-- the credits a player earned with one series (MATCH_REWARD, MATCH_WIN_BONUS: reference_type 'MATCH_SERIES')
CREATE INDEX credit_transactions_reference_idx ON credit_transactions (reference_id) WHERE reference_id IS NOT NULL;

CREATE TRIGGER credit_transactions_immutable
    BEFORE UPDATE OR DELETE
    ON credit_transactions
    FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();

-- What an admin did to an account: to a player's, or to another admin's (created, or given a new password after
-- forgetting it). One row per action, append-only. A credit adjustment also writes its ledger
-- row (type ADJUSTMENT, reference_type 'ADMIN_ACTION', reference_id = this row's id). Publishing the catalogue has its
-- own trail (snapshot_publications).
CREATE TABLE admin_actions
(
    id             uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    admin_id       uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    action         varchar(24) NOT NULL CHECK (action IN ('CREDIT_ADJUSTMENT', 'ACCOUNT_DISABLED', 'ACCOUNT_ENABLED',
                                                            'ADMIN_CREATED', 'ADMIN_PASSWORD_RESET')),
    target_user_id uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    amount         bigint,
    reason         varchar(200) NOT NULL CHECK (length(btrim(reason)) > 0),
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK ((action = 'CREDIT_ADJUSTMENT') = (amount IS NOT NULL))
);
CREATE INDEX admin_actions_target_idx ON admin_actions (target_user_id, created_at);
CREATE INDEX admin_actions_created_idx ON admin_actions (created_at);

CREATE TRIGGER admin_actions_immutable
    BEFORE UPDATE OR DELETE
    ON admin_actions
    FOR EACH ROW
EXECUTE FUNCTION forbid_update_delete();
