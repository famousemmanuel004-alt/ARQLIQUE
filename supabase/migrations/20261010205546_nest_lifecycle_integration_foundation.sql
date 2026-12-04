-- ============================================================================
-- ACADENCE PLATFORM
-- Module: ACADENCE NEST
-- Migration: Lifecycle Integration Foundation
-- ============================================================================
--
-- PURPOSE
--   1. Establish indexes for NEST lifecycle-event queries.
--   2. Support application-level lifecycle history retrieval.
--   3. Support student-level lifecycle history retrieval.
--   4. Support institution-scoped lifecycle reporting.
--   5. Prepare the foundation for admissions-to-enrollment orchestration.
--
-- ARCHITECTURAL PRINCIPLES
--   - Reuse existing ACADENCE NEST tables.
--   - Preserve the existing identity and RBAC architecture.
--   - Preserve existing Row-Level Security policies.
--   - Do not recreate existing tables or shared functions.
--   - Do not automatically alter student or application records.
--   - Keep this migration safe to rerun.
--
-- DEPENDENCY
--   public.nest_lifecycle_events
--
-- EXPECTED EXISTING COLUMNS
--   institution_id
--   application_id
--   student_id
--   event_type
--   event_at
--   actor_user_id
--   description
--   metadata
--   created_at
--
-- ============================================================================


-- ============================================================================
-- 1. VALIDATE THE REQUIRED LIFECYCLE TABLE
-- ============================================================================

DO $migration$
BEGIN
    IF to_regclass('public.nest_lifecycle_events') IS NULL THEN
        RAISE EXCEPTION
            'ACADENCE NEST migration aborted: '
            'public.nest_lifecycle_events does not exist.';
    END IF;
END;
$migration$;


-- ============================================================================
-- 2. INDEX LIFECYCLE EVENTS BY INSTITUTION AND TIME
-- ============================================================================
--
-- Supports institution-level lifecycle timelines and reporting.
-- The timestamp ordering allows recent events to be retrieved efficiently.
--

CREATE INDEX IF NOT EXISTS
    idx_nest_lifecycle_events_institution_event_at
ON public.nest_lifecycle_events (
    institution_id,
    event_at DESC
);


-- ============================================================================
-- 3. INDEX APPLICATION LIFECYCLE HISTORY
-- ============================================================================
--
-- Supports retrieving the lifecycle history of an individual application.
-- NULL application references remain valid for other event types.
--

CREATE INDEX IF NOT EXISTS
    idx_nest_lifecycle_events_application_event_at
ON public.nest_lifecycle_events (
    application_id,
    event_at DESC
)
WHERE application_id IS NOT NULL;


-- ============================================================================
-- 4. INDEX STUDENT LIFECYCLE HISTORY
-- ============================================================================
--
-- Supports student onboarding, enrollment, progression, and completion
-- history retrieval without requiring a full lifecycle-table scan.
--

CREATE INDEX IF NOT EXISTS
    idx_nest_lifecycle_events_student_event_at
ON public.nest_lifecycle_events (
    student_id,
    event_at DESC
)
WHERE student_id IS NOT NULL;


-- ============================================================================
-- 5. INDEX LIFECYCLE EVENT TYPES
-- ============================================================================
--
-- Supports filtering lifecycle events by type within an institution.
--

CREATE INDEX IF NOT EXISTS
    idx_nest_lifecycle_events_institution_event_type
ON public.nest_lifecycle_events (
    institution_id,
    event_type
);


-- ============================================================================
-- 6. PRESERVE EXISTING SECURITY CONTROLS
-- ============================================================================
--
-- This migration intentionally does not:
--   - Disable Row-Level Security.
--   - Replace existing RLS policies.
--   - Grant additional table privileges.
--   - Introduce anonymous access.
--   - Change existing admissions or academic workflows.
--
-- Existing tenant-access policies remain responsible for authorization.


-- ============================================================================
-- 7. MIGRATION COMPLETION
-- ============================================================================
--
-- The lifecycle-event table is now indexed for the principal access patterns
-- required by the ACADENCE NEST orchestration layer.
--
-- IMPORTANT:
-- Indexes alone do not implement automatic lifecycle transitions.
-- Admissions-to-onboarding and enrollment-to-learning automation will be
-- implemented in subsequent migrations after the relevant column definitions,
-- constraints, status values, and existing triggers have been verified.
--
-- ============================================================================
-- END OF MIGRATION
-- ============================================================================