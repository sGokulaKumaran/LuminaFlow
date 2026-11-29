-- LuminaFlow Local-First SQLite + FTS5 Schema

-- 1. OneNote Hierarchy
CREATE TABLE IF NOT EXISTS notebooks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#4F46E5',
    icon TEXT NOT NULL DEFAULT 'book',
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sections (
    id TEXT PRIMARY KEY,
    notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#22D3EE',
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
    parent_page_id TEXT NULL REFERENCES pages(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Untitled Page',
    content_json TEXT NOT NULL DEFAULT '{"type":"doc","content":[{"type":"paragraph"}]}',
    plain_text TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- FTS5 Full-Text Search (synchronized via triggers; page_id UNINDEXED for UUID lookup)
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
    page_id UNINDEXED,
    title,
    plain_text,
    tags_text,
    tokenize = 'unicode61 remove_diacritics 1'
);

-- Triggers to keep pages_fts synchronized with pages
CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN
    INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
    VALUES (NEW.id, NEW.title, NEW.plain_text, '');
END;

CREATE TRIGGER IF NOT EXISTS pages_au AFTER UPDATE OF title, plain_text ON pages BEGIN
    DELETE FROM pages_fts WHERE page_id = OLD.id;
    INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
    SELECT NEW.id, NEW.title, NEW.plain_text,
           COALESCE((SELECT GROUP_CONCAT(t.name, ' ')
                     FROM page_tags pt JOIN tags t ON t.id = pt.tag_id
                     WHERE pt.page_id = NEW.id), '');
END;

CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN
    DELETE FROM pages_fts WHERE page_id = OLD.id;
END;

-- 2. Shared Tags
CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color TEXT NOT NULL DEFAULT '#4F46E5',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS page_tags (
    page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (page_id, tag_id)
);

CREATE TRIGGER IF NOT EXISTS page_tags_ai AFTER INSERT ON page_tags BEGIN
    DELETE FROM pages_fts WHERE page_id = NEW.page_id;
    INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
    SELECT p.id, p.title, p.plain_text,
           COALESCE((SELECT GROUP_CONCAT(t.name, ' ')
                     FROM page_tags pt JOIN tags t ON t.id = pt.tag_id
                     WHERE pt.page_id = p.id), '')
    FROM pages p WHERE p.id = NEW.page_id;
END;

CREATE TRIGGER IF NOT EXISTS page_tags_ad AFTER DELETE ON page_tags BEGIN
    DELETE FROM pages_fts WHERE page_id = OLD.page_id;
    INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
    SELECT p.id, p.title, p.plain_text,
           COALESCE((SELECT GROUP_CONCAT(t.name, ' ')
                     FROM page_tags pt JOIN tags t ON t.id = pt.tag_id
                     WHERE pt.page_id = p.id), '')
    FROM pages p WHERE p.id = OLD.page_id;
END;

CREATE TRIGGER IF NOT EXISTS tags_au AFTER UPDATE OF name ON tags BEGIN
    DELETE FROM pages_fts WHERE page_id IN (
        SELECT page_id FROM page_tags WHERE tag_id = NEW.id
    );
    INSERT INTO pages_fts(page_id, title, plain_text, tags_text)
    SELECT p.id, p.title, p.plain_text,
           COALESCE((SELECT GROUP_CONCAT(t.name, ' ')
                     FROM page_tags pt JOIN tags t ON t.id = pt.tag_id
                     WHERE pt.page_id = p.id), '')
    FROM pages p
    WHERE p.id IN (SELECT page_id FROM page_tags WHERE tag_id = NEW.id);
END;

-- 3. Strategic & Tactical To-Do System
CREATE TABLE IF NOT EXISTS strategic_goals (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    cadence TEXT NOT NULL CHECK (cadence IN ('weekly', 'monthly', 'quarterly', 'yearly')),
    target_count INTEGER NOT NULL CHECK (target_count > 0),
    unit TEXT NOT NULL DEFAULT 'times',
    color TEXT NOT NULL DEFAULT '#4F46E5',
    digest_per_week INTEGER NOT NULL DEFAULT 3 CHECK (digest_per_week BETWEEN 0 AND 7),
    last_digest_at TEXT NULL,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
    priority INTEGER NOT NULL DEFAULT 4 CHECK (priority BETWEEN 1 AND 4),
    project_name TEXT NULL,
    is_inbox INTEGER NOT NULL DEFAULT 1,
    due_at TEXT NULL,
    reminder_at TEXT NULL,
    reminder_sent_at TEXT NULL,
    due_soon_sent_at TEXT NULL,
    completed_at TEXT NULL,
    strategic_goal_id TEXT NULL REFERENCES strategic_goals(id) ON DELETE SET NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_completed INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_tags (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, tag_id)
);

CREATE TABLE IF NOT EXISTS strategic_checkins (
    id TEXT PRIMARY KEY,
    goal_id TEXT NOT NULL REFERENCES strategic_goals(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'task_auto')),
    task_id TEXT NULL REFERENCES tasks(id) ON DELETE SET NULL,
    checked_in_at TEXT NOT NULL
);

-- Prevent duplicate +1 check-ins for the same task auto-completion
CREATE UNIQUE INDEX IF NOT EXISTS idx_checkins_task_auto
    ON strategic_checkins(task_id) WHERE source = 'task_auto' AND task_id IS NOT NULL;

-- 4. AI Chat, Local Models & Settings
CREATE TABLE IF NOT EXISTS chat_sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    context_type TEXT NULL,
    context_id TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
    content TEXT NOT NULL DEFAULT '',
    provider TEXT NULL,
    model TEXT NULL,
    intent TEXT NULL,
    is_local INTEGER NOT NULL DEFAULT 0,
    tool_calls_json TEXT NULL,
    tool_result_json TEXT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_models (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    family TEXT NOT NULL DEFAULT 'custom',
    file_path TEXT NOT NULL UNIQUE,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    capability_tag TEXT NOT NULL DEFAULT 'fast' CHECK (capability_tag IN ('fast', 'general', 'coding', 'reasoning')),
    ctx_size INTEGER NOT NULL DEFAULT 8192,
    gpu_layers INTEGER NOT NULL DEFAULT 99,
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
