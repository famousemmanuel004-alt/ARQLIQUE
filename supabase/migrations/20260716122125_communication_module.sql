/*
|--------------------------------------------------------------------------
| ACADENCE
|--------------------------------------------------------------------------
| Module: Communication
| Migration: communication_module
|
| Description:
| Enterprise communication engine supporting every education institution.
|
| Tables:
| - announcements
| - announcement_recipients
| - notification_templates
| - notifications
| - notification_recipients
| - email_logs
| - sms_logs
| - push_notification_logs
|--------------------------------------------------------------------------
*/

BEGIN;

-- =============================================================================
-- ANNOUNCEMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.announcements (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    content TEXT NOT NULL,

    audience_type TEXT NOT NULL,

    priority TEXT NOT NULL DEFAULT 'normal',

    publish_at TIMESTAMPTZ,

    expires_at TIMESTAMPTZ,

    is_published BOOLEAN NOT NULL DEFAULT FALSE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_announcement_priority
    CHECK (
        priority IN (
            'low',
            'normal',
            'high',
            'urgent'
        )
    )

);

COMMENT ON TABLE public.announcements IS
'Institution announcements.';

-- =============================================================================
-- ANNOUNCEMENT RECIPIENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.announcement_recipients (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    announcement_id UUID NOT NULL
        REFERENCES public.announcements(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    is_read BOOLEAN NOT NULL DEFAULT FALSE,

    read_at TIMESTAMPTZ,

    delivered_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.announcement_recipients IS
'Tracks announcement delivery and read status.';

-- =============================================================================
-- NOTIFICATION TEMPLATES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notification_templates (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    code TEXT NOT NULL,

    channel TEXT NOT NULL,

    subject TEXT,

    body TEXT NOT NULL,

    variables JSONB NOT NULL DEFAULT '[]'::jsonb,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_notification_template
        UNIQUE(institution_id, code)

);

COMMENT ON TABLE public.notification_templates IS
'Reusable templates for email, SMS and push notifications.';

-- =============================================================================
-- NOTIFICATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    template_id UUID
        REFERENCES public.notification_templates(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    message TEXT NOT NULL,

    channel TEXT NOT NULL,

    category TEXT,

    priority TEXT NOT NULL DEFAULT 'normal',

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    scheduled_for TIMESTAMPTZ,

    sent_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'pending',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_notification_channel
        CHECK (
            channel IN (
                'email',
                'sms',
                'push',
                'in_app'
            )
        ),

    CONSTRAINT chk_notification_priority
        CHECK (
            priority IN (
                'low',
                'normal',
                'high',
                'urgent'
            )
        ),

    CONSTRAINT chk_notification_status
        CHECK (
            status IN (
                'pending',
                'queued',
                'sending',
                'sent',
                'failed',
                'cancelled'
            )
        )

);

COMMENT ON TABLE public.notifications IS
'Represents a communication event before delivery to recipients.';

-- =============================================================================
-- NOTIFICATION RECIPIENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notification_recipients (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID NOT NULL
        REFERENCES public.notifications(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    recipient_name TEXT,

    recipient_email TEXT,

    recipient_phone TEXT,

    delivery_status TEXT NOT NULL DEFAULT 'pending',

    delivered_at TIMESTAMPTZ,

    opened_at TIMESTAMPTZ,

    failed_at TIMESTAMPTZ,

    failure_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_delivery_status
        CHECK (
            delivery_status IN (
                'pending',
                'queued',
                'sent',
                'delivered',
                'opened',
                'failed'
            )
        )

);

COMMENT ON TABLE public.notification_recipients IS
'Tracks delivery status for every recipient of a notification.';

CREATE INDEX IF NOT EXISTS idx_notifications_institution
ON public.notifications(institution_id);

CREATE INDEX IF NOT EXISTS idx_notifications_status
ON public.notifications(status);

CREATE INDEX IF NOT EXISTS idx_notifications_channel
ON public.notifications(channel);

CREATE INDEX IF NOT EXISTS idx_notifications_schedule
ON public.notifications(scheduled_for);

CREATE INDEX IF NOT EXISTS idx_notification_recipients_notification
ON public.notification_recipients(notification_id);

CREATE INDEX IF NOT EXISTS idx_notification_recipients_user
ON public.notification_recipients(user_id);

DROP TRIGGER IF EXISTS notification_templates_set_updated_at
ON public.notification_templates;

CREATE TRIGGER notification_templates_set_updated_at
BEFORE UPDATE
ON public.notification_templates
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS notifications_set_updated_at
ON public.notifications;

CREATE TRIGGER notifications_set_updated_at
BEFORE UPDATE
ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- =============================================================================
-- EMAIL LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.email_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID
        REFERENCES public.notifications(id)
        ON DELETE SET NULL,

    recipient_email CITEXT NOT NULL,

    subject TEXT NOT NULL,

    body TEXT NOT NULL,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'pending',

    error_message TEXT,

    sent_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_email_status
        CHECK (
            status IN (
                'pending',
                'queued',
                'sent',
                'delivered',
                'failed'
            )
        )

);

COMMENT ON TABLE public.email_logs IS
'Audit log for all outbound emails.';

-- =============================================================================
-- SMS LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.sms_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID
        REFERENCES public.notifications(id)
        ON DELETE SET NULL,

    recipient_phone TEXT NOT NULL,

    message TEXT NOT NULL,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'pending',

    error_message TEXT,

    sent_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_sms_status
        CHECK (
            status IN (
                'pending',
                'queued',
                'sent',
                'delivered',
                'failed'
            )
        )

);

COMMENT ON TABLE public.sms_logs IS
'Audit log for SMS messages.';

-- =============================================================================
-- PUSH NOTIFICATION LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.push_notification_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    notification_id UUID
        REFERENCES public.notifications(id)
        ON DELETE SET NULL,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    device_token TEXT,

    title TEXT,

    body TEXT,

    provider TEXT,

    provider_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'pending',

    error_message TEXT,

    delivered_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_push_status
        CHECK (
            status IN (
                'pending',
                'queued',
                'sent',
                'delivered',
                'failed'
            )
        )

);

COMMENT ON TABLE public.push_notification_logs IS
'Audit log for push notifications.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_announcements_institution
ON public.announcements(institution_id);

CREATE INDEX IF NOT EXISTS idx_announcements_publish
ON public.announcements(publish_at);

CREATE INDEX IF NOT EXISTS idx_announcement_recipients_user
ON public.announcement_recipients(user_id);

CREATE INDEX IF NOT EXISTS idx_email_logs_notification
ON public.email_logs(notification_id);

CREATE INDEX IF NOT EXISTS idx_sms_logs_notification
ON public.sms_logs(notification_id);

CREATE INDEX IF NOT EXISTS idx_push_logs_notification
ON public.push_notification_logs(notification_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS announcements_set_updated_at
ON public.announcements;

CREATE TRIGGER announcements_set_updated_at
BEFORE UPDATE
ON public.announcements
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;