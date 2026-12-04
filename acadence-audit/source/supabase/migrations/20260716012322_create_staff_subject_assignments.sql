-- =====================================================
-- ACADENCE: STAFF SUBJECT ASSIGNMENTS TABLE
-- Purpose:
-- Assigns teachers/lecturers to subjects
-- within academic structures
-- =====================================================


create table public.staff_subject_assignments (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Staff member
    staff_id uuid not null
        references public.staff(id)
        on delete cascade,


    -- Subject being taught
    academic_subject_id uuid not null
        references public.academic_subjects(id)
        on delete cascade,


    -- Academic offering/class/programme
    academic_offering_id uuid not null
        references public.academic_offerings(id)
        on delete cascade,


    -- Academic level
    academic_level_id uuid not null
        references public.academic_levels(id)
        on delete cascade,


    -- Academic session
    academic_session_id uuid not null
        references public.academic_sessions(id)
        on delete cascade,


    -- Term/semester
    academic_term_id uuid
        references public.academic_terms(id)
        on delete set null,


    -- Main teacher indicator
    is_primary_teacher boolean not null default true,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate assignment
    constraint staff_subject_assignment_unique
        unique(
            staff_id,
            academic_subject_id,
            academic_offering_id,
            academic_level_id,
            academic_session_id,
            academic_term_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_staff_subject_assignments_updated_at
before update on public.staff_subject_assignments
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.staff_subject_assignments enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view staff subject assignments"
on public.staff_subject_assignments
for select
to authenticated
using (true);