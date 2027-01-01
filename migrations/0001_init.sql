-- A vote for a topic is a vote for its first post.
CREATE TABLE votes (
  post_id bigint NOT NULL REFERENCES public.posts ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES public.users ON DELETE CASCADE,
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX votes_user ON votes (user_id);

CREATE TABLE statuses (
  topic_id bigint PRIMARY KEY REFERENCES public.topics ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('planned', 'started', 'done', 'declined')),
  changed_at timestamptz NOT NULL DEFAULT now()
);
