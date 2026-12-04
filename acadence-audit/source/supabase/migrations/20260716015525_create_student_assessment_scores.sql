-- =====================================================
-- ACADENCE: STUDENT ASSESSMENT SCORES TABLE
-- Purpose:
-- Stores student marks for assessments
-- =====================================================


create table public.student_assessment_scores (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Assessment
    assessment_id uuid not null
        references public.assessments(id)
        on delete cascade,


    -- Score obtained
    score numeric not null default 0,


    -- Optional teacher comment
    comment text,


    -- Publication status
    -- draft
    -- published
    status text not null default 'draft',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- One score per student per assessment
    constraint student_assessment_score_unique
        unique(
            student_id,
            assessment_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_assessment_scores_updated_at
before update on public.student_assessment_scores
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_assessment_scores enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view student assessment scores"
on public.student_assessment_scores
for select
to authenticated
using (true);