BEGIN;

-- Allow authenticated users to read integration records.
GRANT SELECT
ON public.institution_integrations
TO authenticated;

-- Allow creation of connections using approved columns only.
-- Do not grant access to the configuration column, which must not
-- be used to store secrets or credentials.
GRANT INSERT (
    institution_id,
    integration_definition_id,
    name,
    status,
    external_account_id,
    created_by,
    updated_by
)
ON public.institution_integrations
TO authenticated;

-- Allow users to update only basic connection details.
GRANT UPDATE (
    name,
    external_account_id,
    updated_by
)
ON public.institution_integrations
TO authenticated;

-- Restrict new connections to institutions the user can access.
DROP POLICY IF EXISTS institution_integrations_tenant_insert
ON public.institution_integrations;

CREATE POLICY institution_integrations_tenant_insert
ON public.institution_integrations
FOR INSERT
TO authenticated
WITH CHECK (
    public.user_has_institution_access(institution_id)
    AND (created_by IS NULL OR created_by = auth.uid())
    AND (updated_by IS NULL OR updated_by = auth.uid())
    AND status IN ('inactive', 'pending')
);

-- Restrict updates to connections belonging to accessible institutions.
DROP POLICY IF EXISTS institution_integrations_tenant_update
ON public.institution_integrations;

CREATE POLICY institution_integrations_tenant_update
ON public.institution_integrations
FOR UPDATE
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
    AND (updated_by IS NULL OR updated_by = auth.uid())
);

COMMIT;