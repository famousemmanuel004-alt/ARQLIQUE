-- =====================================================
-- ACADENCE: STUDENT TRANSCRIPT RECORDS TABLE
-- Purpose:
-- Stores permanent academic history
-- Mainly for universities and higher education
-- =====================================================


create table public.student_transcript_records (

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


    -- Subject/Course
    academic_subject_id uuid not null
        references public.academic_subjects(id)
        on delete cascade,


    -- Course credit/unit
    credit_unit integer default 0,


    -- Final score
    score numeric,


    -- Grade
    grade text,


    -- Grade point
    grade_point numeric,


    -- Quality points
    -- credit_unit × grade_point
    quality_points numeric,


    -- Status
    -- completed
    -- failed
    -- ongoing
    status text not null default 'completed',


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint transcript_record_unique
        unique(
            student_id,
            academic_session_id,
            academic_term_id,
            academic_subject_id
        )

);



create trigger update_student_transcript_records_updated_at
before update on public.student_transcript_records
for each row
execute function public.set_updated_at();



alter table public.student_transcript_records enable row level security;



create policy "Authenticated users can view transcript records"
on public.student_transcript_records
for select
to authenticated
using (true);