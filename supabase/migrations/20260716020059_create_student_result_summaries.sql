-- =====================================================
-- ACADENCE: STUDENT RESULT SUMMARIES TABLE
-- Purpose:
-- Stores overall student performance summaries
-- =====================================================


create table public.student_result_summaries (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Class
    academic_class_id uuid not null
        references public.academic_classes(id)
        on delete cascade,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Academic term
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Calculated average score
    average_score numeric,


    -- Total subjects taken
    total_subjects integer default 0,


    -- Position/rank
    position integer,


    -- Overall remark
    remarks text,


    -- Promotion status
    -- promoted
    -- repeated
    -- graduated
    promotion_status text,


    status text not null default 'draft',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint student_result_summary_unique
        unique(
            student_id,
            academic_session_id,
            academic_term_id
        )

);



create trigger update_student_result_summaries_updated_at
before update on public.student_result_summaries
for each row
execute function public.set_updated_at();



alter table public.student_result_summaries enable row level security;



create policy "Authenticated users can view result summaries"
on public.student_result_summaries
for select
to authenticated
using (true);