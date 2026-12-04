-- =====================================================
-- ACADENCE: GUARDIANS TABLE
-- Purpose:
-- Stores parent/guardian information
-- =====================================================


create table public.guardians (

    id uuid primary key default gen_random_uuid(),


    -- Link to user profile if guardian has an account
    profile_id uuid
        references public.user_profiles(id)
        on delete set null,


    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Guardian details
    first_name text not null,

    last_name text not null,

    phone text,

    email text,


    -- Relationship information
    -- Example:
    -- Father
    -- Mother
    -- Uncle
    relationship text,


    address text,


    is_active boolean not null default true,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now()

);



create trigger update_guardians_updated_at
before update on public.guardians
for each row
execute function public.set_updated_at();



alter table public.guardians enable row level security;



create policy "Authenticated users can view guardians"
on public.guardians
for select
to authenticated
using (true);