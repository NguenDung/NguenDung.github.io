-- SuiiKawaii Social Community, Reactions & Notification D1 Schema
-- Run: npx wrangler d1 execute suiikawaii-community --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_slug TEXT NOT NULL,
  post_title TEXT NOT NULL,
  parent_id TEXT,
  reply_to_name TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL,
  author_email TEXT DEFAULT '',
  client_id TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL DEFAULT '',
  media_url TEXT NOT NULL DEFAULT '',
  media_kind TEXT NOT NULL DEFAULT '', -- '' | 'gif' | 'image'
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_slug ON comments(post_slug, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id);

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  reaction_key TEXT NOT NULL DEFAULT 'like', -- 'like' | 'love' | 'stellar' | 'haha' | 'wow'
  created_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, client_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_likes_cid ON comment_likes(comment_id);

CREATE TABLE IF NOT EXISTS post_reactions (
  post_slug TEXT NOT NULL,
  reaction_key TEXT NOT NULL, -- 'like' | 'love' | 'stellar' | 'fire' | 'haha' | 'wow'
  client_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_slug, client_id)
);
CREATE INDEX IF NOT EXISTS idx_reactions_slug ON post_reactions(post_slug);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,          -- 'comment' | 'reply' | 'like' | 'reaction'
  actor_name TEXT NOT NULL,
  target_client_id TEXT DEFAULT '',
  post_slug TEXT NOT NULL,
  post_title TEXT NOT NULL,
  comment_id TEXT DEFAULT '',
  preview TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifs_created ON notifications(created_at DESC);

CREATE TABLE IF NOT EXISTS subscribers (
  email TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'unsubscribed'
  token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);

CREATE TABLE IF NOT EXISTS tetris_scores (
  id TEXT PRIMARY KEY,
  player_name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  lines INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tetris_top ON tetris_scores(score DESC, created_at ASC);

CREATE TABLE IF NOT EXISTS guestbook_notes (
  id TEXT PRIMARY KEY,
  author_name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  signature_url TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'sapphire',
  sticker TEXT NOT NULL DEFAULT '☄️',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guestbook_created ON guestbook_notes(created_at DESC);

CREATE TABLE IF NOT EXISTS progress_sync (
  code_hash TEXT PRIMARY KEY,
  solved_json TEXT NOT NULL DEFAULT '[]',
  badges_json TEXT NOT NULL DEFAULT '{}',
  bookmarks_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
