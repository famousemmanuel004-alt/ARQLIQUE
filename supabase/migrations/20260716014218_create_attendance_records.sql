-- =====================================================
-- ACADENCE: ATTENDANCE RECORDS TABLE
-- Purpose:
-- Stores individual student attendance status
-- =====================================================


create table public.attendance_records (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Attendance session
    attendance_session_id uuid not null
        references public.attendance_sessions(id)
        on delete cascade,


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Attendance status
    -- Examples:
    -- present
    -- absent
    -- late
    -- excused
    status text not null default 'present',


    -- Optional notes
    notes text,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate attendance records
    constraint attendance_record_unique
        unique(
            attendance_session_id,
            student_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_attendance_records_updated_at
before update on public.attendance_records
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable Row Level Security
-- =====================================================

alter table public.attendance_records enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view attendance records"
on public.attendance_records
for select
to authenticated
using (true);