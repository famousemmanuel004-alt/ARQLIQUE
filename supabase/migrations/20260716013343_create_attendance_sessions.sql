-- =====================================================
-- ACADENCE: ATTENDANCE SESSIONS TABLE
-- Purpose:
-- Stores attendance events for classes
-- =====================================================


create table public.attendance_sessions (

    id uuid primary key default gen_random_uuid(),


    -- Class being attended
    academic_class_id uuid not null
        references public.academic_classes(id)
        on delete cascade,


    -- Subject being taught
    -- Useful for universities and subject-based classes
    academic_subject_id uuid
        references public.academic_subjects(id)
        on delete set null,


    -- Teacher taking attendance
    staff_id uuid
        references public.staff(id)
        on delete set null,


    -- Date of attendance
    attendance_date date not null,


    -- Attendance period
    -- Example:
    -- First Period
    -- Morning
    session_name text,


    -- Optional notes
    notes text,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint attendance_session_unique
        unique(
            academic_class_id,
            academic_subject_id,
            attendance_date,
            session_name
        )

);



create trigger update_attendance_sessions_updated_at
before update on public.attendance_sessions
for each row
execute function public.set_updated_at();



alter table public.attendance_sessions enable row level security;



create policy "Authenticated users can view attendance sessions"
on public.attendance_sessions
for select
to authenticated
using (true);