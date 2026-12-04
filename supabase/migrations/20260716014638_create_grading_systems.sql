-- =====================================================
-- ACADENCE: GRADING SYSTEMS TABLE
-- Purpose:
-- Stores institution grading configurations
-- =====================================================


create table public.grading_systems (

    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Name of grading system
    -- Examples:
    -- University GPA System
    -- WAEC Grading
    -- Primary School Scale
    name text not null,


    -- Description
    description text,


    -- Whether this grading system is active
    is_active boolean not null default true,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint grading_system_unique
        unique(
            institution_id,
            name
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_grading_systems_updated_at
before update on public.grading_systems
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.grading_systems enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view grading systems"
on public.grading_systems
for select
to authenticated
using (true);