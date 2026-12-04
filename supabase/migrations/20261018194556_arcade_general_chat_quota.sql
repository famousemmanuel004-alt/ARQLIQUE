BEGIN;

ALTER TABLE public.arcade_conversations
ALTER COLUMN institution_id DROP NOT NULL;

ALTER TABLE public.arcade_conversation_messages
ALTER COLUMN institution_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.arcade_general_chat_quotas (
user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
period_start date NOT NULL DEFAULT
(date_trunc('month', timezone('utc', now()))::date),
request_count integer NOT NULL DEFAULT 0
CHECK (request_count >= 0),
token_count bigint NOT NULL DEFAULT 0
CHECK (token_count >= 0),
max_requests integer NOT NULL DEFAULT 100
CHECK (max_requests > 0),
max_tokens bigint NOT NULL DEFAULT 100000
CHECK (max_tokens > 0),
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.arcade_general_chat_reservations (
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
user_id uuid NOT NULL
REFERENCES auth.users(id) ON DELETE CASCADE,
period_start date NOT NULL,
reserved_tokens integer NOT NULL
CHECK (reserved_tokens > 0),
actual_tokens integer,
finalized_at timestamptz,
created_at timestamptz NOT NULL DEFAULT now(),
CHECK (actual_tokens IS NULL OR actual_tokens >= 0)
);

CREATE INDEX IF NOT EXISTS
arcade_general_chat_reservations_user_created_idx
ON public.arcade_general_chat_reservations (user_id, created_at DESC);

ALTER TABLE public.arcade_general_chat_quotas
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.arcade_general_chat_reservations
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.arcade_general_chat_quotas
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.arcade_general_chat_reservations
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.arcade_general_chat_quotas TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.arcade_general_chat_reservations TO service_role;

CREATE OR REPLACE FUNCTION public.arcade_reserve_general_chat_quota(
p_user_id uuid,
p_estimated_tokens integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_quota public.arcade_general_chat_quotas%ROWTYPE;
v_period_start date :=
date_trunc('month', timezone('utc', now()))::date;
v_reservation_id uuid;
BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' THEN
RAISE EXCEPTION 'Service role required'
USING ERRCODE = '42501';
END IF;

IF p_user_id IS NULL
   OR p_estimated_tokens IS NULL
   OR p_estimated_tokens < 1 THEN
    RAISE EXCEPTION 'Valid user and token estimate required'
        USING ERRCODE = '22023';
END IF;

INSERT INTO public.arcade_general_chat_quotas (user_id)
VALUES (p_user_id)
ON CONFLICT (user_id) DO NOTHING;

SELECT *
INTO STRICT v_quota
FROM public.arcade_general_chat_quotas
WHERE user_id = p_user_id
FOR UPDATE;

IF v_quota.period_start <> v_period_start THEN
    UPDATE public.arcade_general_chat_quotas
    SET period_start = v_period_start,
        request_count = 0,
        token_count = 0,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING * INTO v_quota;
END IF;

IF v_quota.request_count >= v_quota.max_requests THEN
    RAISE EXCEPTION 'General chat monthly request quota exceeded'
        USING ERRCODE = 'P0001';
END IF;

IF p_estimated_tokens::bigint >
   v_quota.max_tokens - v_quota.token_count THEN
    RAISE EXCEPTION 'General chat monthly token quota exceeded'
        USING ERRCODE = 'P0001';
END IF;

UPDATE public.arcade_general_chat_quotas
SET request_count = request_count + 1,
    token_count = token_count + p_estimated_tokens,
    updated_at = now()
WHERE user_id = p_user_id;

INSERT INTO public.arcade_general_chat_reservations (
    user_id,
    period_start,
    reserved_tokens
)
VALUES (
    p_user_id,
    v_period_start,
    p_estimated_tokens
)
RETURNING id INTO v_reservation_id;

RETURN v_reservation_id;

END;

$$;

CREATE OR REPLACE FUNCTION public.arcade_finish_general_chat_quota(
    p_reservation_id uuid,
    p_actual_tokens integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_reservation public.arcade_general_chat_reservations%ROWTYPE;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required'
            USING ERRCODE = '42501';
    END IF;

    IF p_reservation_id IS NULL
       OR p_actual_tokens IS NULL
       OR p_actual_tokens < 0 THEN
        RAISE EXCEPTION 'Valid reservation and actual token count required'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_reservation
    FROM public.arcade_general_chat_reservations
    WHERE id = p_reservation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Quota reservation not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_reservation.finalized_at IS NOT NULL THEN
        RETURN false;
    END IF;

    UPDATE public.arcade_general_chat_reservations
    SET actual_tokens = p_actual_tokens,
        finalized_at = now()
    WHERE id = p_reservation_id;

    UPDATE public.arcade_general_chat_quotas
    SET token_count = GREATEST(
            0,
            token_count
                + p_actual_tokens::bigint
                - v_reservation.reserved_tokens::bigint
        ),
        updated_at = now()
    WHERE user_id = v_reservation.user_id
      AND period_start = v_reservation.period_start;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION
    public.arcade_reserve_general_chat_quota(uuid, integer)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.arcade_finish_general_chat_quota(uuid, integer)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.arcade_reserve_general_chat_quota(uuid, integer)
    TO service_role;

GRANT EXECUTE ON FUNCTION
    public.arcade_finish_general_chat_quota(uuid, integer)
    TO service_role;

COMMIT;
