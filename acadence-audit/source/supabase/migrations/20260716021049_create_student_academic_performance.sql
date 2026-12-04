-- =====================================================
-- ACADENCE: STUDENT ACADEMIC PERFORMANCE TABLE
-- Purpose:
-- Stores calculated academic performance
-- GPA, CGPA and overall standing
-- =====================================================


create table public.student_academic_performance (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Academic term/semester
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Total registered units
    total_credit_units integer default 0,


    -- Total quality points
    total_quality_points numeric default 0,


    -- Grade Point Average
    gpa numeric,


    -- Cumulative GPA
    cgpa numeric,


    -- Number of courses/subjects
    total_subjects integer default 0,


    -- Academic standing
    -- Examples:
    -- excellent
    -- good_standing
    -- probation
    -- failed
    academic_standing text,


    -- Position/ranking
    position integer,


    -- General remarks
    remarks text,


    status text not null default 'draft',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint student_academic_performance_unique
        unique(
            student_id,
            academic_session_id,
            academic_term_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_academic_performance_updated_at
before update on public.student_academic_performance
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_academic_performance enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view academic performance"
on public.student_academic_performance
for select
to authenticated
using (true);