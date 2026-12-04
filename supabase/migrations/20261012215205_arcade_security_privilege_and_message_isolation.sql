BEGIN;

-- ============================================================
-- ACADENCE ARCADE SECURITY HARDENING
-- 1. Restrict direct ARCADE table access.
-- 2. Preserve service-role CRUD access for the API.
-- 3. Correct conversation-message institution isolation.
-- ============================================================


-- ============================================================
-- 1. RESTRICT DIRECT TABLE PRIVILEGES
--
-- ARCADE requests are handled through the existing API.
-- Remove direct table privileges from anon/authenticated.
-- Preserve service_role's existing privileges and ensure
-- the API retains the required CRUD permissions.
-- ============================================================

DO $migration$
DECLARE
    v_table RECORD;
BEGIN
    FOR v_table IN
        SELECT tablename
        FROM pg_catalog.pg_tables
        WHERE schemaname = 'public'
          AND tablename LIKE 'arcade\_%' ESCAPE '\'
    LOOP
        EXECUTE format(
            'REVOKE ALL PRIVILEGES ON TABLE %I.%I FROM anon, authenticated',
            'public',
            v_table.tablename
        );

        EXECUTE format(
            'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO service_role',
            'public',
            v_table.tablename
        );
    END LOOP;
END;
$migration$;


-- ============================================================
-- 2. FIX MESSAGE INSERT POLICY
--
-- A user may insert only their own user-role message into
-- their own conversation, provided that the conversation
-- and message belong to the same institution.
-- ============================================================

DROP POLICY IF EXISTS
    arcade_messages_insert_user
ON public.arcade_conversation_messages;

CREATE POLICY arcade_messages_insert_user
ON public.arcade_conversation_messages
FOR INSERT
TO authenticated
WITH CHECK (
    role = 'user'
    AND EXISTS (
        SELECT 1
        FROM public.arcade_conversations AS c
        WHERE c.id = arcade_conversation_messages.conversation_id
          AND c.institution_id =
              arcade_conversation_messages.institution_id
          AND c.user_id = (SELECT auth.uid())
          AND public.arcade_has_institution_access(
              arcade_conversation_messages.institution_id
          )
    )
);


-- ============================================================
-- 3. FIX MESSAGE SELECT POLICY
--
-- A user may read messages only when they belong to their
-- own conversation and the institution IDs match.
-- ============================================================

DROP POLICY IF EXISTS
    arcade_messages_select_owner
ON public.arcade_conversation_messages;

CREATE POLICY arcade_messages_select_owner
ON public.arcade_conversation_messages
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.arcade_conversations AS c
        WHERE c.id = arcade_conversation_messages.conversation_id
          AND c.institution_id =
              arcade_conversation_messages.institution_id
          AND c.user_id = (SELECT auth.uid())
          AND public.arcade_has_institution_access(
              arcade_conversation_messages.institution_id
          )
    )
);


COMMIT;