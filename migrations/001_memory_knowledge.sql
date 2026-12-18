-- Dedicated PostgreSQL AI database schema. Do not apply to bot business tables.
CREATE TABLE IF NOT EXISTS jester_memories (
 id BIGSERIAL PRIMARY KEY,
 scope TEXT NOT NULL CHECK(scope IN ('user','project','bot','guild','global')),
 scope_id TEXT,
 memory_type TEXT NOT NULL CHECK(memory_type IN ('fact','preference','decision','task')),
 content TEXT NOT NULL,
 metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
 source TEXT NOT NULL DEFAULT 'explicit-user-request',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','deleted')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK((scope='global' AND scope_id IS NULL) OR (scope<>'global' AND scope_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS jester_memories_scope_idx ON jester_memories(scope,scope_id,status,updated_at DESC);
CREATE TABLE IF NOT EXISTS jester_knowledge_documents (
 id BIGSERIAL PRIMARY KEY,
 repository TEXT,
 title TEXT NOT NULL,
 content TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('manual','github','command','policy')),
 scope TEXT NOT NULL CHECK(scope IN ('bot','guild','global')),
 scope_id TEXT,
 status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','rejected','superseded')),
 metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
 reviewed_by TEXT,
 reviewed_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS jester_knowledge_scope_idx ON jester_knowledge_documents(scope,scope_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS jester_knowledge_repository_idx ON jester_knowledge_documents(repository,title);
