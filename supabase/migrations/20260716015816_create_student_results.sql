-- =====================================================
-- ACADENCE: STUDENT RESULTS TABLE
-- Purpose:
-- Stores calculated academic results
-- =====================================================


create table public.student_results (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Academic class
    academic_class_id uuid not null
        references public.academic_classes(id)
        on delete cascade,


    -- Subject
    academic_subject_id uuid not null
        references public.academic_subjects(id)
        on delete cascade,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Academic term
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Total score obtained
    total_score numeric not null default 0,


    -- Maximum possible score
    max_score numeric not null default 100,


    -- Calculated percentage
    percentage numeric,


    -- Assigned grade
    -- Example:
    -- A
    -- B
    -- C
    grade text,


    -- Grade point
    grade_point numeric,


    -- Teacher remarks
    remarks text,


    -- Result status
    -- draft
    -- published
    status text not null default 'draft',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint student_result_unique
        unique(
            student_id,
            academic_subject_id,
            academic_session_id,
            academic_term_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_results_updated_at
before update on public.student_results
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_results enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view student results"
on public.student_results
for select
to authenticated
using (true);