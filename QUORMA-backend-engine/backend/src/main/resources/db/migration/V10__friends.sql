CREATE TABLE friends_request
(
    id uuid PRIMARY KEY ,
    sender_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status      varchar(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    version     bigint      NOT NULL DEFAULT 0,

    CHECK(sender_id <> recipient_id),
    CHECK ((status = 'PENDING') = (resolved_at IS NULL))

);
CREATE INDEX friends_request_recipient_idx ON friends_request( recipient_id,status);
CREATE INDEX friends_request_sender_idx ON friends_request(sender_id,status);


-- Al massimo una richiesta PENDING per coppia, in qualsiasi direzione

CREATE UNIQUE INDEX friends_requests_one_pending_idx 
    ON friends_request(LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id))
    WHERE status = 'PENDING';

CREATE TABLE friendship
(
    user_a_id uuid      NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    user_b_id uuid      NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(user_a_id, user_b_id),
    CHECK(user_a_id < user_b_id)

);

CREATE INDEX friendship_b_idx ON friendship (user_b_id);

CREATE TABLE user_blocks
(
    blocker_id uuid     NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    blocked_id uuid     NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)

    
);
CREATE INDEX user_blocks_blocked_idx ON user_blocks(blocked_id);