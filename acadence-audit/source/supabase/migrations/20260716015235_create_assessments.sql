-- =====================================================
-- ACADENCE: ASSESSMENTS TABLE
-- Purpose:
-- Stores tests, exams, assignments and other evaluations
-- =====================================================


create table public.assessments (

    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Class being assessed
    academic_class_id uuid not null
        references public.academic_classes(id)
        on delete cascade,


    -- Subject being assessed
    academic_subject_id uuid not null
        references public.academic_subjects(id)
        on delete cascade,


    -- Teacher/Staff who created assessment
    staff_id uuid
        references public.staff(id)
        on delete set null,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Term/Semester
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Assessment title
    -- Examples:
    -- First CA
    -- Final Examination
    -- Quiz 1
    name text not null,


    -- Assessment category
    -- Examples:
    -- assignment
    -- test
    -- exam
    -- practical
    -- project
    assessment_type text not null,


    -- Maximum score
    max_score numeric not null default 100,


    -- Weight percentage
    -- Example:
    -- Exam = 70%
    weight numeric,


    -- Assessment date
    assessment_date date,


    -- Status
    -- draft
    -- published
    -- closed
    status text not null default 'draft',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now()



);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_assessments_updated_at
before update on public.assessments
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.assessments enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view assessments"
on public.assessments
for select
to authenticated
using (true);