-- =====================================================
-- ACADENCE: ACADEMIC OFFERINGS TABLE
-- Purpose:
-- Stores programmes/classes offered by institutions
-- across different education systems
-- =====================================================


create table public.academic_offerings (

    -- Primary key
    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus ownership
    campus_id uuid
        references public.campuses(id)
        on delete cascade,


    -- Optional department link
    -- Used mainly by universities
    department_id uuid
        references public.departments(id)
        on delete set null,


    -- Offering name
    -- Examples:
    -- B.Sc Computer Science
    -- SS Science
    -- Primary Education
    name text not null,


    -- Short code
    -- Examples:
    -- CSC
    -- SS-SCI
    -- PRI
    code text not null,


    -- Type of offering
    -- Examples:
    -- programme
    -- class
    -- course
    -- training
    offering_type text not null,


    -- Description
    description text,


    -- Status
    is_active boolean not null default true,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate offerings
    constraint academic_offerings_code_unique
        unique(institution_id, code)

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_academic_offerings_updated_at
before update on public.academic_offerings
for each row
execute function public.set_updated_at();



-- =====================================================
-- Row Level Security
-- =====================================================

alter table public.academic_offerings enable row level security;



create policy "Authenticated users can view academic offerings"
on public.academic_offerings
for select
to authenticated
using (true);