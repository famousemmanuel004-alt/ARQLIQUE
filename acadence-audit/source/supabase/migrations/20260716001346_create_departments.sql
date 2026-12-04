-- =====================================================
-- ACADENCE: DEPARTMENTS TABLE
-- Purpose:
-- Stores academic departments under faculties
-- =====================================================

create table public.departments (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus ownership
    campus_id uuid not null
        references public.campuses(id)
        on delete cascade,


    -- Faculty ownership
    faculty_id uuid not null
        references public.faculties(id)
        on delete cascade,


    -- Department name
    name text not null,


    -- Department short code
    -- Example: CSC, PHY, MTH
    code text not null,


    -- Optional description
    description text,


    -- Enable/disable department
    is_active boolean not null default true,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),


    -- Prevent duplicate department codes
    -- inside the same faculty
    constraint departments_faculty_code_unique
        unique(faculty_id, code)

);


-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_departments_updated_at
before update on public.departments
for each row
execute function public.set_updated_at();



-- =====================================================
-- Row Level Security
-- =====================================================

alter table public.departments enable row level security;



-- Temporary policy
-- Will later be replaced with RBAC policies

create policy "Authenticated users can view departments"
on public.departments
for select
to authenticated
using (true);