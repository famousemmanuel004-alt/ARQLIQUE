
-- ============================================================
-- ACADENCE ARCADE: Knowledge Base, Vector Search and Agents
-- Migration: 20261011005419_arcade_knowledge_and_agents.sql
-- ============================================================

BEGIN;

-- 1. Enable vector search.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 2. Institution membership helper.
-- Checks membership without exposing user_roles to clients.
CREATE OR REPLACE FUNCTION public.arcade_has_institution_access(
    p_institution_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = (SELECT auth.uid())
          AND ur.institution_id = p_institution_id
    );
$function$;

REVOKE ALL ON FUNCTION public.arcade_has_institution_access(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.arcade_has_institution_access(uuid)
TO authenticated;

-- ============================================================
-- 3. Knowledge collections
-- ============================================================

CREATE TABLE public.arcade_knowledge_collections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (institution_id, id),
    UNIQUE (institution_id, name)
);

CREATE INDEX idx_arcade_knowledge_collections_institution
ON public.arcade_knowledge_collections(institution_id);

-- ============================================================
-- 4. Knowledge sources and documents
-- ============================================================

CREATE TABLE public.arcade_knowledge_sources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    collection_id uuid,
    title text NOT NULL,
    source_type text NOT NULL DEFAULT 'text'
        CHECK (source_type IN (
            'text', 'pdf', 'docx', 'html', 'url',
            'image', 'audio', 'video', 'other'
        )),
    source_uri text,
    content_hash text,
    processing_status text NOT NULL DEFAULT 'pending'
        CHECK (processing_status IN (
            'pending', 'processing', 'completed', 'failed'
        )),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (institution_id, id),

    CONSTRAINT arcade_knowledge_sources_collection_fk
        FOREIGN KEY (institution_id, collection_id)
        REFERENCES public.arcade_knowledge_collections
            (institution_id, id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_arcade_knowledge_sources_institution
ON public.arcade_knowledge_sources(institution_id);

CREATE INDEX idx_arcade_knowledge_sources_collection
ON public.arcade_knowledge_sources(institution_id, collection_id);

CREATE INDEX idx_arcade_knowledge_sources_status
ON public.arcade_knowledge_sources(institution_id, processing_status);

-- ============================================================
-- 5. Document ingestion jobs
-- ============================================================

CREATE TABLE public.arcade_knowledge_ingestion_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    source_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued', 'processing', 'completed', 'failed', 'cancelled'
        )),
    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),
    started_at timestamptz,
    completed_at timestamptz,
    error_message text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT arcade_ingestion_source_fk
        FOREIGN KEY (institution_id, source_id)
        REFERENCES public.arcade_knowledge_sources
            (institution_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_arcade_ingestion_jobs_queue
ON public.arcade_knowledge_ingestion_jobs(status, created_at);

CREATE INDEX idx_arcade_ingestion_jobs_institution
ON public.arcade_knowledge_ingestion_jobs(institution_id);

-- ============================================================
-- 6. Knowledge chunks and vector embeddings
--
-- Initial dimension: 1536.
-- The configured embedding model MUST return 1536 dimensions.
-- ============================================================

CREATE TABLE public.arcade_knowledge_chunks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    source_id uuid NOT NULL,
    collection_id uuid,
    chunk_index integer NOT NULL CHECK (chunk_index >= 0),
    content text NOT NULL,
    token_count integer CHECK (token_count IS NULL OR token_count >= 0),
    embedding_model text,
    embedding extensions.vector(1536),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (source_id, chunk_index),
    UNIQUE (institution_id, id),

    CONSTRAINT arcade_chunks_source_fk
        FOREIGN KEY (institution_id, source_id)
        REFERENCES public.arcade_knowledge_sources
            (institution_id, id)
        ON DELETE CASCADE,

    CONSTRAINT arcade_chunks_collection_fk
        FOREIGN KEY (institution_id, collection_id)
        REFERENCES public.arcade_knowledge_collections
            (institution_id, id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_arcade_knowledge_chunks_institution
ON public.arcade_knowledge_chunks(institution_id);

CREATE INDEX idx_arcade_knowledge_chunks_source
ON public.arcade_knowledge_chunks(institution_id, source_id);

CREATE INDEX idx_arcade_knowledge_chunks_collection
ON public.arcade_knowledge_chunks(institution_id, collection_id);

CREATE INDEX idx_arcade_knowledge_chunks_embedding
ON public.arcade_knowledge_chunks
USING hnsw (embedding extensions.vector_cosine_ops);

-- ============================================================
-- 7. Conversations
-- Conversations are private to their owner.
-- ============================================================

CREATE TABLE public.arcade_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    title text,
    conversation_type text NOT NULL DEFAULT 'chat'
        CHECK (conversation_type IN (
            'chat', 'research', 'knowledge', 'agent', 'other'
        )),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'archived', 'deleted')),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (institution_id, id)
);

CREATE INDEX idx_arcade_conversations_owner
ON public.arcade_conversations(
    institution_id, user_id, updated_at DESC
);

-- ============================================================
-- 8. Conversation messages
-- ============================================================

CREATE TABLE public.arcade_conversation_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    conversation_id uuid NOT NULL,
    role text NOT NULL
        CHECK (role IN ('system', 'user', 'assistant', 'tool')),
    content text NOT NULL DEFAULT '',
    model_id uuid
        REFERENCES public.arcade_ai_models(id) ON DELETE SET NULL,
    provider_id uuid
        REFERENCES public.arcade_ai_providers(id) ON DELETE SET NULL,
    input_tokens integer
        CHECK (input_tokens IS NULL OR input_tokens >= 0),
    output_tokens integer
        CHECK (output_tokens IS NULL OR output_tokens >= 0),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT arcade_messages_conversation_fk
        FOREIGN KEY (institution_id, conversation_id)
        REFERENCES public.arcade_conversations(institution_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_arcade_messages_conversation
ON public.arcade_conversation_messages(
    institution_id, conversation_id, created_at
);

-- ============================================================
-- 9. LangGraph agent runs
-- ============================================================

CREATE TABLE public.arcade_agent_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    conversation_id uuid,
    agent_name text NOT NULL,
    graph_thread_id text NOT NULL,
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued', 'running', 'waiting', 'completed',
            'failed', 'cancelled'
        )),
    input_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    output_data jsonb,
    state_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    started_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (institution_id, id),
    UNIQUE (institution_id, graph_thread_id),

    CONSTRAINT arcade_agent_conversation_fk
        FOREIGN KEY (institution_id, conversation_id)
        REFERENCES public.arcade_conversations(institution_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_arcade_agent_runs_status
ON public.arcade_agent_runs(
    institution_id, status, created_at DESC
);

CREATE INDEX idx_arcade_agent_runs_user
ON public.arcade_agent_runs(
    institution_id, user_id, created_at DESC
);

-- ============================================================
-- 10. LangGraph checkpoint persistence
-- Checkpoints are internal workflow state.
-- ============================================================

CREATE TABLE public.arcade_agent_checkpoints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id uuid NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,
    run_id uuid NOT NULL,
    thread_id text NOT NULL,
    checkpoint_id text NOT NULL,
    parent_checkpoint_id text,
    checkpoint_data jsonb NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),

    UNIQUE (institution_id, thread_id, checkpoint_id),

    CONSTRAINT arcade_checkpoint_run_fk
        FOREIGN KEY (institution_id, run_id)
        REFERENCES public.arcade_agent_runs(institution_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_arcade_agent_checkpoints_run
ON public.arcade_agent_checkpoints(
    institution_id, run_id, created_at
);

-- ============================================================
-- 11. Enable RLS
-- ============================================================

ALTER TABLE public.arcade_knowledge_collections
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_knowledge_sources
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_knowledge_ingestion_jobs
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_knowledge_chunks
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_conversations
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_conversation_messages
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_agent_runs
    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arcade_agent_checkpoints
    ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 12. Knowledge base read policies
-- Authenticated institution members may read knowledge records.
-- Writes are reserved for trusted server-side processing.
-- ============================================================

CREATE POLICY arcade_knowledge_collections_select
ON public.arcade_knowledge_collections
FOR SELECT TO authenticated
USING (
    public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_knowledge_sources_select
ON public.arcade_knowledge_sources
FOR SELECT TO authenticated
USING (
    public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_knowledge_jobs_select
ON public.arcade_knowledge_ingestion_jobs
FOR SELECT TO authenticated
USING (
    public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_knowledge_chunks_select
ON public.arcade_knowledge_chunks
FOR SELECT TO authenticated
USING (
    public.arcade_has_institution_access(institution_id)
);

-- ============================================================
-- 13. Private conversation policies
-- ============================================================

CREATE POLICY arcade_conversations_select_owner
ON public.arcade_conversations
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_conversations_insert_owner
ON public.arcade_conversations
FOR INSERT TO authenticated
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_conversations_update_owner
ON public.arcade_conversations
FOR UPDATE TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
)
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
);

CREATE POLICY arcade_conversations_delete_owner
ON public.arcade_conversations
FOR DELETE TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
);

-- Users can read messages only in their own conversations.
CREATE POLICY arcade_messages_select_owner
ON public.arcade_conversation_messages
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.arcade_conversations c
        WHERE c.id = conversation_id
          AND c.institution_id = institution_id
          AND c.user_id = (SELECT auth.uid())
    )
);

-- Authenticated clients may submit user messages only.
-- Assistant/tool/system messages must be created server-side.
CREATE POLICY arcade_messages_insert_user
ON public.arcade_conversation_messages
FOR INSERT TO authenticated
WITH CHECK (
    role = 'user'
    AND EXISTS (
        SELECT 1
        FROM public.arcade_conversations c
        WHERE c.id = conversation_id
          AND c.institution_id = institution_id
          AND c.user_id = (SELECT auth.uid())
    )
);

-- ============================================================
-- 14. Agent run policies
-- Runs are visible only to their owner.
-- Creation and state changes are performed server-side.
-- ============================================================

CREATE POLICY arcade_agent_runs_select_owner
ON public.arcade_agent_runs
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    AND public.arcade_has_institution_access(institution_id)
);

-- ============================================================
-- 15. Checkpoint access
-- No authenticated client policies or grants are provided.
-- Trusted server-side code manages checkpoint state.
-- ============================================================

-- ============================================================
-- 16. Minimum client grants
-- RLS policies remain in force for all granted operations.
-- ============================================================

GRANT SELECT
ON public.arcade_knowledge_collections,
   public.arcade_knowledge_sources,
   public.arcade_knowledge_ingestion_jobs,
   public.arcade_knowledge_chunks,
   public.arcade_agent_runs
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.arcade_conversations
TO authenticated;

GRANT SELECT, INSERT
ON public.arcade_conversation_messages
TO authenticated;

-- Deliberately no direct authenticated grants for:
-- ingestion writes, chunk writes, agent-run writes,
-- or agent checkpoint reads/writes.

COMMIT;

