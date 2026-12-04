-- =====================================================
-- ACADENCE: STUDENT PROGRESSIONS TABLE
-- Purpose:
-- Stores student academic movement history
-- =====================================================


create table public.student_progressions (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Previous academic level
    from_level_id uuid not null
        references public.academic_levels(id)
        on delete cascade,


    -- New academic level
    to_level_id uuid
        references public.academic_levels(id)
        on delete set null,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Progression type
    -- promoted
    -- repeated
    -- graduated
    -- withdrawn
    progression_type text not null,


    -- Reason or explanation
    remarks text,


    -- Date of movement
    progression_date date not null default current_date,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint student_progression_unique
        unique(
            student_id,
            academic_session_id,
            progression_type
        )

);



create trigger update_student_progressions_updated_at
before update on public.student_progressions
for each row
execute function public.set_updated_at();



alter table public.student_progressions enable row level security;



create policy "Authenticated users can view student progressions"
on public.student_progressions
for select
to authenticated
using (true);