-- =====================================================
-- ACADENCE: ACADEMIC SUBJECTS TABLE
-- Purpose:
-- Stores subjects/courses taught by institutions
-- =====================================================


create table public.academic_subjects (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Optional department ownership
    -- Mainly used for universities
    department_id uuid
        references public.departments(id)
        on delete set null,


    -- Subject/Course name
    -- Examples:
    -- Mathematics
    -- CSC101 Introduction to Computing
    name text not null,


    -- Subject code
    -- Examples:
    -- MAT101
    -- CSC101
    code text not null,


    -- Subject type
    -- Examples:
    -- core
    -- elective
    -- compulsory
    subject_type text not null default 'core',


    -- Credit unit
    -- Mainly higher education
    credit_unit integer default 0,


    -- Description
    description text,


    -- Status
    is_active boolean not null default true,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate subject codes
    constraint academic_subjects_code_unique
        unique(institution_id, code)

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_academic_subjects_updated_at
before update on public.academic_subjects
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.academic_subjects enable row level security;



-- Temporary policy
-- RBAC replaces this later

create policy "Authenticated users can view academic subjects"
on public.academic_subjects
for select
to authenticated
using (true);