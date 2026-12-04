BEGIN;

-- Remove table-wide SELECT so configuration is not readable
-- through ordinary authenticated database access.
REVOKE SELECT
ON public.institution_integrations
FROM authenticated;

-- Grant access only to non-configuration connection fields.
GRANT SELECT (
    id,
    institution_id,
    integration_definition_id,
    name,
    status,
    external_account_id,
    connected_at,
    last_success_at,
    last_error_at,
    last_error_message,
    created_by,
    updated_by,
    created_at,
    updated_at
)
ON public.institution_integrations
TO authenticated;

-- Allow users to deactivate their own accessible connections.
GRANT UPDATE (status)
ON public.institution_integrations
TO authenticated;

-- Prevent authenticated users from setting connection status to
-- active or error states themselves. Trusted backend operations
-- must handle successful provider authentication and status changes.
CREATE OR REPLACE FUNCTION public.guard_institution_integration_status()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    IF auth.role() = 'authenticated'
       AND NEW.status IS DISTINCT FROM OLD.status
       AND NEW.status NOT IN ('inactive', 'pending')
    THEN
        RAISE EXCEPTION
            'Authenticated users may only deactivate or leave a connection pending';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_institution_integration_status_trigger
ON public.institution_integrations;

CREATE TRIGGER guard_institution_integration_status_trigger
BEFORE UPDATE OF status
ON public.institution_integrations
FOR EACH ROW
EXECUTE FUNCTION public.guard_institution_integration_status();

COMMIT;