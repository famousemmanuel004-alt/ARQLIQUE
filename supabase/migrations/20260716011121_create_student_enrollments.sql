-- =====================================================
-- ACADENCE: STUDENT ENROLLMENTS TABLE
-- Purpose:
-- Connects students to academic structures
-- across sessions and levels
-- =====================================================


create table public.student_enrollments (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Student reference
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus
    campus_id uuid
        references public.campuses(id)
        on delete set null,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Academic term
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Academic offering
    -- Example:
    -- B.Sc Computer Science
    -- SS1 Science
    academic_offering_id uuid not null
        references public.academic_offerings(id)
        on delete cascade,


    -- Academic level
    -- Example:
    -- 100 Level
    -- SS1
    academic_level_id uuid not null
        references public.academic_levels(id)
        on delete cascade,


    -- Enrollment status
    -- active, completed, withdrawn
    status text not null default 'active',


    -- Enrollment date
    enrolled_at timestamptz not null default now(),


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate enrollment
    constraint student_unique_enrollment
        unique(
            student_id,
            academic_session_id,
            academic_offering_id,
            academic_level_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_enrollments_updated_at
before update on public.student_enrollments
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_enrollments enable row level security;



-- Temporary policy
-- RBAC will replace this later

create policy "Authenticated users can view student enrollments"
on public.student_enrollments
for select
to authenticated
using (true);