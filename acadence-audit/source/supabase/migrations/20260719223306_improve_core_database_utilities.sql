BEGIN;

-- =============================================================================
-- IMPROVE CORE DATABASE UTILITIES
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Multi-tenant support for background jobs
-- ---------------------------------------------------------------------------

ALTER TABLE public.background_jobs
ADD COLUMN IF NOT EXISTS institution_id UUID
REFERENCES public.institutions(id)
ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_background_jobs_institution_status
ON public.background_jobs(institution_id, status);

-- ---------------------------------------------------------------------------
-- 2. Improve API key lifecycle
-- ---------------------------------------------------------------------------

ALTER TABLE public.api_keys
ADD COLUMN IF NOT EXISTS last_rotated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_api_keys_active
ON public.api_keys(institution_id, is_active);

-- ---------------------------------------------------------------------------
-- 3. Improve notification queue
-- ---------------------------------------------------------------------------

ALTER TABLE public.notification_queue
ADD COLUMN IF NOT EXISTS delivery_channel TEXT,
ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS max_retry_count INTEGER NOT NULL DEFAULT 3;

ALTER TABLE public.notification_queue
DROP CONSTRAINT IF EXISTS chk_notification_delivery_channel;

ALTER TABLE public.notification_queue
ADD CONSTRAINT chk_notification_delivery_channel
CHECK (
    delivery_channel IS NULL OR
    delivery_channel IN (
        'email',
        'sms',
        'push',
        'webhook',
        'in_app',
        'whatsapp'
    )
);

CREATE INDEX IF NOT EXISTS idx_notification_channel
ON public.notification_queue(delivery_channel);

-- ---------------------------------------------------------------------------
-- 4. Improve approval step approvers
-- ---------------------------------------------------------------------------

ALTER TABLE public.approval_step_approvers
ADD COLUMN IF NOT EXISTS institution_id UUID
REFERENCES public.institutions(id)
ON DELETE CASCADE;

ALTER TABLE public.approval_step_approvers
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_step_approver_institution
ON public.approval_step_approvers(institution_id);

-- ---------------------------------------------------------------------------
-- 5. Improve approval requests
-- ---------------------------------------------------------------------------

ALTER TABLE public.approval_requests
ADD COLUMN IF NOT EXISTS approval_status_id UUID
REFERENCES public.approval_statuses(id)
ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_approval_requests_status_lookup
ON public.approval_requests(approval_status_id);

COMMIT;