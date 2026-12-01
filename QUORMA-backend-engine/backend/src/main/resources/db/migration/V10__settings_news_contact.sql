-- Player settings, news and contact messages.

-- ---------------------------------------------------------------------------------------------------------------------
-- Player settings: what the web app kept in the browser. One row per player, created by the first save; a player with
-- no row has the defaults (the service answers them). Values are language-neutral: the speed is SLOW, NORMAL or FAST,
-- the language a code of the labels files. `battle_speed` is the replay multiplier (the web app offers 1, 2 and 4).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE user_settings
(
    user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    music         integer     NOT NULL CHECK (music BETWEEN 0 AND 100),
    effects       integer     NOT NULL CHECK (effects BETWEEN 0 AND 100),
    mute_all      boolean     NOT NULL,
    speed         varchar(6)  NOT NULL CHECK (speed IN ('SLOW', 'NORMAL', 'FAST')),
    battle_speed  integer     NOT NULL CHECK (battle_speed BETWEEN 1 AND 4),
    show_hands    boolean     NOT NULL,
    confirm_play  boolean     NOT NULL,
    reduce_motion boolean     NOT NULL,
    high_contrast boolean     NOT NULL,
    language      varchar(2)  NOT NULL CHECK (language IN ('it', 'en')),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------------------------------------------------
-- News. A post is a date and its texts per language, Italian required (the fallback of every language, as for cards).
-- A post whose date is in the future is not shown yet.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE news_posts
(
    id           uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    published_at timestamptz NOT NULL,
    created_by   uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX news_posts_published_idx ON news_posts (published_at DESC, id);

-- Locale is a language tag as the Accept-Language header writes it: 'it', 'en', 'pt-BR'.
CREATE TABLE news_texts
(
    news_id uuid          NOT NULL REFERENCES news_posts (id) ON DELETE CASCADE,
    locale  varchar(8)    NOT NULL CHECK (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
    title   varchar(120)  NOT NULL CHECK (length(btrim(title)) > 0),
    summary varchar(500),
    body    varchar(20000),
    PRIMARY KEY (news_id, locale)
);

-- A post cannot exist without its Italian text: checked when the transaction that creates the post ends.
CREATE FUNCTION require_italian_news_text() RETURNS trigger
    LANGUAGE plpgsql AS
$$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM news_texts WHERE news_id = NEW.id AND locale = 'it') THEN
        RAISE EXCEPTION 'news post % has no Italian text (news_texts, locale it)', NEW.id;
    END IF;
    RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER news_posts_require_italian_text
    AFTER INSERT
    ON news_posts
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
EXECUTE FUNCTION require_italian_news_text();

-- ---------------------------------------------------------------------------------------------------------------------
-- Contact messages from the public form. There is no mail service: an admin reads them in the backoffice and marks
-- them handled. The topic is a code (the web app translates it).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE contact_messages
(
    id         uuid PRIMARY KEY     DEFAULT gen_random_uuid(),
    topic      varchar(10)   NOT NULL CHECK (topic IN ('ACCOUNT', 'PAYMENTS', 'PROBLEM', 'OTHER')),
    email      varchar(254)  NOT NULL,
    subject    varchar(120),
    message    varchar(4000) NOT NULL CHECK (length(btrim(message)) > 0),
    status     varchar(8)    NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'HANDLED')),
    created_at timestamptz   NOT NULL DEFAULT now(),
    handled_by uuid REFERENCES users (id) ON DELETE RESTRICT,
    handled_at timestamptz,
    CHECK ((status = 'HANDLED') = (handled_at IS NOT NULL)),
    CHECK ((status = 'HANDLED') = (handled_by IS NOT NULL))
);
CREATE INDEX contact_messages_status_idx ON contact_messages (status, created_at DESC);
CREATE INDEX contact_messages_email_idx ON contact_messages (lower(email), created_at);
