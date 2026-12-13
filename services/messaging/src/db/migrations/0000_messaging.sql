CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  type text NOT NULL CHECK (type IN ('direct', 'group')),
  title text,
  peer_low uuid,
  peer_high uuid,
  last_seq integer NOT NULL DEFAULT 0,
  version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((peer_low IS NULL AND peer_high IS NULL) OR
    (type = 'direct' AND peer_low IS NOT NULL AND peer_high IS NOT NULL)),
  UNIQUE (peer_low, peer_high)
);
CREATE TABLE conversation_members (
  conversation_id uuid REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'incoming', 'outgoing', 'left', 'rejected')),
  left_seq integer,
  left_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_seq integer NOT NULL DEFAULT 0,
  delivered_seq integer NOT NULL DEFAULT 0,
  archived boolean NOT NULL DEFAULT false,
  muted_until timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX conversation_members_viewer ON conversation_members(user_id, archived, conversation_id);
CREATE TABLE messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  sender_id uuid,
  client_message_id uuid,
  kind text NOT NULL CHECK (kind IN ('text', 'image')),
  body text,
  media_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recalled_at timestamptz,
  UNIQUE (conversation_id, seq),
  UNIQUE (sender_id, client_message_id)
);
CREATE INDEX messaging_recall_cleanup ON messages(recalled_at, id) WHERE body IS NOT NULL OR media_id IS NOT NULL;
CREATE TABLE erased_messaging_users (user_id uuid PRIMARY KEY);
CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz,
  retry_after timestamptz
);
CREATE INDEX outbox_pending ON outbox(id) WHERE published_at IS NULL;
CREATE TABLE inbox (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (consumer, event_id)
);
