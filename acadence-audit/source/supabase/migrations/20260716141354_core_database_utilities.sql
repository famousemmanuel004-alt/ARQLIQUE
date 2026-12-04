BEGIN;

-- =============================================================================
-- ACADENCE CORE DATABASE UTILITIES
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- =============================================================================
-- UPDATE TIMESTAMP
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at()
IS 'Automatically updates updated_at before UPDATE operations.';

-- =============================================================================
-- SLUGIFY
-- =============================================================================

CREATE OR REPLACE FUNCTION public.slugify(input TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    RETURN lower(
        regexp_replace(
            unaccent(trim(input)),
            '[^a-zA-Z0-9]+',
            '-',
            'g'
        )
    );
END;
$$;

COMMENT ON FUNCTION public.slugify(TEXT)
IS 'Converts text into URL-friendly slugs.';

-- =============================================================================
-- UUID VALIDATOR
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_valid_uuid(value TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    PERFORM value::UUID;
    RETURN TRUE;
EXCEPTION
    WHEN others THEN
        RETURN FALSE;
END;
$$;

COMMENT ON FUNCTION public.is_valid_uuid(TEXT)
IS 'Returns TRUE when the supplied text is a valid UUID.';

-- =============================================================================
-- GENERATE RANDOM CODE
-- =============================================================================

CREATE OR REPLACE FUNCTION public.generate_code(prefix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
    random_part TEXT;
BEGIN

    random_part :=
        upper(
            substring(
                md5(random()::TEXT || clock_timestamp()::TEXT)
                FROM 1 FOR 8
            )
        );

    RETURN prefix || '-' || random_part;

END;
$$;

COMMENT ON FUNCTION public.generate_code(TEXT)
IS 'Generates unique readable codes.';

-- =============================================================================
-- GENERATE REFERENCE NUMBER
-- =============================================================================

CREATE OR REPLACE FUNCTION public.generate_reference_number(prefix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN

    RETURN
        prefix
        || '-'
        || to_char(NOW(),'YYYYMMDD')
        || '-'
        || upper(substring(md5(random()::TEXT) FROM 1 FOR 6));

END;
$$;

COMMENT ON FUNCTION public.generate_reference_number(TEXT)
IS 'Generates human-readable reference numbers.';

-- =============================================================================
-- CURRENT USER ID
-- =============================================================================

CREATE OR REPLACE FUNCTION public.current_user_uuid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
SELECT auth.uid();
$$;

COMMENT ON FUNCTION public.current_user_uuid()
IS 'Returns the authenticated user UUID.';

-- =============================================================================
-- CREATED BY
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_created_by()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN

    IF NEW.created_by IS NULL THEN
        NEW.created_by := auth.uid();
    END IF;

    RETURN NEW;

END;
$$;

-- =============================================================================
-- UPDATED BY
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_by()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN

    NEW.updated_by := auth.uid();

    RETURN NEW;

END;
$$;

COMMENT ON FUNCTION public.set_created_by()
IS 'Automatically fills created_by.';

COMMENT ON FUNCTION public.set_updated_by()
IS 'Automatically fills updated_by.';
-- =============================================================================
-- RECORD STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.record_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    color TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.record_statuses
IS 'Reusable record statuses across the platform.';

-- =============================================================================
-- APPROVAL STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    color TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- PAYMENT STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.payment_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    color TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- DOCUMENT TYPES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.document_types (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    allowed_extensions TEXT[],

    max_file_size_mb INTEGER,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- NOTIFICATION TYPES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notification_types (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    supports_email BOOLEAN NOT NULL DEFAULT TRUE,

    supports_sms BOOLEAN NOT NULL DEFAULT TRUE,

    supports_push BOOLEAN NOT NULL DEFAULT TRUE,

    supports_in_app BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- EMPLOYMENT STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.employment_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- MAINTENANCE STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.maintenance_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    color TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- INVENTORY STATUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_statuses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    color TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_system BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'record_statuses',
        'approval_statuses',
        'payment_statuses',
        'document_types',
        'notification_types',
        'employment_statuses',
        'maintenance_statuses',
        'inventory_statuses'
    ]
    LOOP

        EXECUTE format(
            'DROP TRIGGER IF EXISTS %I_set_updated_at ON public.%I',
            tbl,
            tbl
        );

        EXECUTE format(
            'CREATE TRIGGER %I_set_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION public.set_updated_at()',
            tbl,
            tbl
        );

    END LOOP;
END;
$$;
-- =============================================================================
-- AUDIT LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    table_name TEXT NOT NULL,

    record_id UUID,

    operation TEXT NOT NULL,

    old_data JSONB,

    new_data JSONB,

    changed_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    ip_address INET,

    user_agent TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_audit_operation
    CHECK (
        operation IN (
            'INSERT',
            'UPDATE',
            'DELETE',
            'RESTORE'
        )
    )

);

COMMENT ON TABLE public.audit_logs IS
'Immutable audit trail for all critical database changes.';

-- =============================================================================
-- ACTIVITY LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.activity_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    activity_type TEXT NOT NULL,

    entity_name TEXT,

    entity_id UUID,

    description TEXT,

    metadata JSONB,

    ip_address INET,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.activity_logs IS
'Tracks user activities throughout the platform.';

-- =============================================================================
-- BACKGROUND JOBS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.background_jobs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    job_name TEXT NOT NULL,

    queue_name TEXT NOT NULL DEFAULT 'default',

    payload JSONB NOT NULL,

    status TEXT NOT NULL DEFAULT 'queued',

    attempts INTEGER NOT NULL DEFAULT 0,

    max_attempts INTEGER NOT NULL DEFAULT 3,

    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    failed_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_background_job_status
    CHECK (
        status IN (
            'queued',
            'processing',
            'completed',
            'failed',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.background_jobs IS
'Queue for asynchronous background processing.';

-- =============================================================================
-- FAILED JOBS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.failed_jobs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    background_job_id UUID
        REFERENCES public.background_jobs(id)
        ON DELETE CASCADE,

    exception_message TEXT,

    stack_trace TEXT,

    payload JSONB,

    failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.failed_jobs IS
'Stores failed background job executions.';

-- =============================================================================
-- FEATURE FLAGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.feature_flags (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL,

    description TEXT,

    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    rollout_percentage INTEGER NOT NULL DEFAULT 100,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_rollout_percentage
    CHECK (
        rollout_percentage BETWEEN 0 AND 100
    )

);

COMMENT ON TABLE public.feature_flags IS
'Controls staged rollout of application features.';

-- =============================================================================
-- SYSTEM VARIABLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.system_variables (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    key TEXT NOT NULL UNIQUE,

    value TEXT,

    description TEXT,

    is_encrypted BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.system_variables IS
'System-wide configurable settings.';

-- =============================================================================
-- SCHEDULED TASKS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.scheduled_tasks (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    task_name TEXT NOT NULL,

    cron_expression TEXT NOT NULL,

    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,

    last_run_at TIMESTAMPTZ,

    next_run_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.scheduled_tasks IS
'Recurring scheduled jobs executed by the platform.';

-- =============================================================================
-- API KEYS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.api_keys (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    key_hash TEXT NOT NULL UNIQUE,

    permissions JSONB NOT NULL DEFAULT '{}'::JSONB,

    expires_at TIMESTAMPTZ,

    last_used_at TIMESTAMPTZ,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.api_keys IS
'API credentials for secure integrations.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_audit_logs_table
ON public.audit_logs(table_name);

CREATE INDEX IF NOT EXISTS idx_audit_logs_record
ON public.audit_logs(record_id);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user
ON public.activity_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_background_jobs_status
ON public.background_jobs(status);

CREATE INDEX IF NOT EXISTS idx_background_jobs_queue
ON public.background_jobs(queue_name);

CREATE INDEX IF NOT EXISTS idx_api_keys_institution
ON public.api_keys(institution_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS background_jobs_set_updated_at
ON public.background_jobs;

CREATE TRIGGER background_jobs_set_updated_at
BEFORE UPDATE
ON public.background_jobs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS feature_flags_set_updated_at
ON public.feature_flags;

CREATE TRIGGER feature_flags_set_updated_at
BEFORE UPDATE
ON public.feature_flags
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS system_variables_set_updated_at
ON public.system_variables;

CREATE TRIGGER system_variables_set_updated_at
BEFORE UPDATE
ON public.system_variables
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS scheduled_tasks_set_updated_at
ON public.scheduled_tasks;

CREATE TRIGGER scheduled_tasks_set_updated_at
BEFORE UPDATE
ON public.scheduled_tasks
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS api_keys_set_updated_at
ON public.api_keys;

CREATE TRIGGER api_keys_set_updated_at
BEFORE UPDATE
ON public.api_keys
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- NOTIFICATION QUEUE (MASTER)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notification_queue (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    recipient_user_id UUID
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    notification_type_id UUID
        REFERENCES public.notification_types(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    message TEXT NOT NULL,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    priority TEXT NOT NULL DEFAULT 'normal',

    scheduled_at TIMESTAMPTZ DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    read_at TIMESTAMPTZ,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_notification_priority
    CHECK (
        priority IN (
            'low',
            'normal',
            'high',
            'critical'
        )
    )

);

COMMENT ON TABLE public.notification_queue IS
'Master notification table shared by all delivery channels.';

-- =============================================================================
-- EMAIL DELIVERIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.email_deliveries (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID NOT NULL
        REFERENCES public.notification_queue(id)
        ON DELETE CASCADE,

    recipient_email CITEXT NOT NULL,

    subject TEXT NOT NULL,

    html_body TEXT,

    text_body TEXT,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'queued',

    attempts INTEGER NOT NULL DEFAULT 0,

    last_attempt_at TIMESTAMPTZ,

    sent_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ

);

COMMENT ON TABLE public.email_deliveries IS
'Email delivery records.';

-- =============================================================================
-- SMS DELIVERIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.sms_deliveries (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID NOT NULL
        REFERENCES public.notification_queue(id)
        ON DELETE CASCADE,

    recipient_phone TEXT NOT NULL,

    message TEXT NOT NULL,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'queued',

    attempts INTEGER NOT NULL DEFAULT 0,

    sent_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ

);

COMMENT ON TABLE public.sms_deliveries IS
'SMS delivery records.';

-- =============================================================================
-- PUSH DELIVERIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.push_deliveries (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID NOT NULL
        REFERENCES public.notification_queue(id)
        ON DELETE CASCADE,

    device_token TEXT NOT NULL,

    platform TEXT,

    title TEXT NOT NULL,

    body TEXT NOT NULL,

    payload JSONB DEFAULT '{}'::jsonb,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'queued',

    sent_at TIMESTAMPTZ,

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ

);

COMMENT ON TABLE public.push_deliveries IS
'Push notification delivery records.';
-- =============================================================================
-- APPROVAL WORKFLOWS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_workflows (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    module_name TEXT NOT NULL,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    version INTEGER NOT NULL DEFAULT 1,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT uq_workflow UNIQUE (
        institution_id,
        campus_id,
        module_name,
        code,
        version
    )

);

COMMENT ON TABLE public.approval_workflows IS
'Defines reusable approval workflows across all ACADENCE modules.';

-- =============================================================================
-- APPROVAL STEPS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_steps (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workflow_id UUID NOT NULL
        REFERENCES public.approval_workflows(id)
        ON DELETE CASCADE,

    step_number INTEGER NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    approval_mode TEXT NOT NULL DEFAULT 'sequential',

    minimum_approvals INTEGER NOT NULL DEFAULT 1,

    allow_delegation BOOLEAN NOT NULL DEFAULT TRUE,

    allow_self_approval BOOLEAN NOT NULL DEFAULT FALSE,

    auto_approve BOOLEAN NOT NULL DEFAULT FALSE,

    timeout_hours INTEGER,

    escalation_after_hours INTEGER,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_step_mode
    CHECK (
        approval_mode IN (
            'sequential',
            'parallel',
            'first_response'
        )
    ),

    CONSTRAINT uq_step_number
    UNIQUE (
        workflow_id,
        step_number
    )

);

COMMENT ON TABLE public.approval_steps IS
'Defines the ordered approval steps within a workflow.';

-- =============================================================================
-- APPROVAL STEP APPROVERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_step_approvers (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    approval_step_id UUID NOT NULL
        REFERENCES public.approval_steps(id)
        ON DELETE CASCADE,

    role_id UUID
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    priority INTEGER NOT NULL DEFAULT 1,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_role_or_user
    CHECK (
        role_id IS NOT NULL
        OR
        user_id IS NOT NULL
    )

);

COMMENT ON TABLE public.approval_step_approvers IS
'Assigns approvers to each workflow step by role or by individual user.';

-- =============================================================================
-- APPROVAL CONDITIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_conditions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workflow_id UUID NOT NULL
        REFERENCES public.approval_workflows(id)
        ON DELETE CASCADE,

    approval_step_id UUID
        REFERENCES public.approval_steps(id)
        ON DELETE CASCADE,

    field_name TEXT NOT NULL,

    operator TEXT NOT NULL,

    comparison_value TEXT NOT NULL,

    logical_group INTEGER NOT NULL DEFAULT 1,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_operator
    CHECK (
        operator IN (
            '=',
            '!=',
            '>',
            '<',
            '>=',
            '<=',
            'IN',
            'NOT IN',
            'LIKE'
        )
    )

);

COMMENT ON TABLE public.approval_conditions IS
'Conditional rules controlling whether approval steps execute.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_workflow_module
ON public.approval_workflows(module_name);

CREATE INDEX IF NOT EXISTS idx_workflow_active
ON public.approval_workflows(is_active);

CREATE INDEX IF NOT EXISTS idx_step_workflow
ON public.approval_steps(workflow_id);

CREATE INDEX IF NOT EXISTS idx_step_number
ON public.approval_steps(step_number);

CREATE INDEX IF NOT EXISTS idx_step_approvers_role
ON public.approval_step_approvers(role_id);

CREATE INDEX IF NOT EXISTS idx_step_approvers_user
ON public.approval_step_approvers(user_id);

CREATE INDEX IF NOT EXISTS idx_conditions_workflow
ON public.approval_conditions(workflow_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS approval_workflows_set_updated_at
ON public.approval_workflows;

CREATE TRIGGER approval_workflows_set_updated_at
BEFORE UPDATE
ON public.approval_workflows
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS approval_steps_set_updated_at
ON public.approval_steps;

CREATE TRIGGER approval_steps_set_updated_at
BEFORE UPDATE
ON public.approval_steps
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- APPROVAL REQUESTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_requests (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE CASCADE,

    workflow_id UUID NOT NULL
        REFERENCES public.approval_workflows(id)
        ON DELETE RESTRICT,

    entity_type TEXT NOT NULL,

    entity_id UUID NOT NULL,

    reference_number TEXT,

    title TEXT NOT NULL,

    description TEXT,

    submitted_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    current_step_number INTEGER NOT NULL DEFAULT 1,

    status TEXT NOT NULL DEFAULT 'pending',

    priority TEXT NOT NULL DEFAULT 'normal',

    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    cancelled_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_request_status
    CHECK (
        status IN (
            'draft',
            'pending',
            'approved',
            'rejected',
            'cancelled',
            'expired'
        )
    ),

    CONSTRAINT chk_request_priority
    CHECK (
        priority IN (
            'low',
            'normal',
            'high',
            'critical'
        )
    )

);

COMMENT ON TABLE public.approval_requests IS
'Approval requests created by any ACADENCE module.';

-- =============================================================================
-- APPROVAL REQUEST STEPS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_request_steps (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    approval_request_id UUID NOT NULL
        REFERENCES public.approval_requests(id)
        ON DELETE CASCADE,

    approval_step_id UUID NOT NULL
        REFERENCES public.approval_steps(id)
        ON DELETE RESTRICT,

    step_number INTEGER NOT NULL,

    assigned_to UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL DEFAULT 'pending',

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    due_at TIMESTAMPTZ,

    remarks TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_request_step_status
    CHECK (
        status IN (
            'pending',
            'in_progress',
            'approved',
            'rejected',
            'skipped',
            'expired'
        )
    )

);

COMMENT ON TABLE public.approval_request_steps IS
'Runtime execution of workflow steps.';

-- =============================================================================
-- APPROVAL ACTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_actions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    approval_request_step_id UUID NOT NULL
        REFERENCES public.approval_request_steps(id)
        ON DELETE CASCADE,

    action_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    action TEXT NOT NULL,

    comments TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_action
    CHECK (
        action IN (
            'approved',
            'rejected',
            'returned',
            'delegated',
            'cancelled',
            'escalated'
        )
    )

);

COMMENT ON TABLE public.approval_actions IS
'Immutable history of every approval decision.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_approval_requests_status
ON public.approval_requests(status);

CREATE INDEX IF NOT EXISTS idx_approval_requests_workflow
ON public.approval_requests(workflow_id);

CREATE INDEX IF NOT EXISTS idx_approval_requests_entity
ON public.approval_requests(entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_approval_request_steps_request
ON public.approval_request_steps(approval_request_id);

CREATE INDEX IF NOT EXISTS idx_approval_request_steps_assigned
ON public.approval_request_steps(assigned_to);

CREATE INDEX IF NOT EXISTS idx_approval_actions_step
ON public.approval_actions(approval_request_step_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS approval_requests_set_updated_at
ON public.approval_requests;

CREATE TRIGGER approval_requests_set_updated_at
BEFORE UPDATE
ON public.approval_requests
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS approval_request_steps_set_updated_at
ON public.approval_request_steps;

CREATE TRIGGER approval_request_steps_set_updated_at
BEFORE UPDATE
ON public.approval_request_steps
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- APPROVAL DELEGATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.approval_delegations (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    delegated_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    delegated_to UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    start_date TIMESTAMPTZ NOT NULL,

    end_date TIMESTAMPTZ NOT NULL,

    reason TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_delegation_dates
    CHECK (end_date > start_date),

    CONSTRAINT chk_self_delegation
    CHECK (delegated_by <> delegated_to)

);

COMMENT ON TABLE public.approval_delegations IS
'Temporary delegation of approval authority between users.';

-- =============================================================================
-- ENTERPRISE INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_approval_delegations_from
ON public.approval_delegations(delegated_by);

CREATE INDEX IF NOT EXISTS idx_approval_delegations_to
ON public.approval_delegations(delegated_to);

CREATE INDEX IF NOT EXISTS idx_approval_delegations_active
ON public.approval_delegations(is_active);

CREATE INDEX IF NOT EXISTS idx_notification_queue_user
ON public.notification_queue(recipient_user_id);

CREATE INDEX IF NOT EXISTS idx_notification_queue_schedule
ON public.notification_queue(scheduled_at);

CREATE INDEX IF NOT EXISTS idx_email_deliveries_status
ON public.email_deliveries(status);

CREATE INDEX IF NOT EXISTS idx_sms_deliveries_status
ON public.sms_deliveries(status);

CREATE INDEX IF NOT EXISTS idx_push_deliveries_status
ON public.push_deliveries(status);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS approval_delegations_set_updated_at
ON public.approval_delegations;

CREATE TRIGGER approval_delegations_set_updated_at
BEFORE UPDATE
ON public.approval_delegations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- FINAL COMMENTS
-- =============================================================================

COMMENT ON SCHEMA public IS
'ACADENCE Enterprise Education Management Platform - Core Infrastructure';

-- =============================================================================
-- END OF CORE DATABASE UTILITIES
-- =============================================================================

COMMIT;