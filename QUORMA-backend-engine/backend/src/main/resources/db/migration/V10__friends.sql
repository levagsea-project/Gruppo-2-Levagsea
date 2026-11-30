CREATE TABLE friends_request
(
    id uuid PRIMARY KEY ,
    sender_id uuid NOT NULL REFERENCES users(id),
    recipient_id uuid NOT NULL REFERENCES users(id), 
    status      varchar(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    version     bigint      NOT NULL DEFAULT 0

    CHECK(sender_id <> recipient_id)

);
CREATE INDEX friends_request_recipient_idx ON friend_request( recipient_id,status);
CREATE INDEX friends_request_sender_idx ON friend_request(sender_id,status);


CREATE TABLE friendship
(
    user_a_id uuid  NOT NULL REFERENCES users(id),
    user_b_id uuid  NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(user_a_id < user_b_id)
    CHECK(user_a_id < user_b_id)

);

CREATE INDEX friendship_b_idx ON friendship (user_b_id)

CREATE TABLE user_blocks
(
    blocker_id uuid NOT NULL REFERENCES users(id),
    blocked_id uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()

    
)