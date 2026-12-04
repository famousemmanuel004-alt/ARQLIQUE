-- =====================================================
-- ACADENCE: ACADEMIC OFFERING SUBJECTS TABLE
-- Purpose:
-- Connects academic offerings with subjects/courses
--
-- Examples:
--
-- B.Sc Computer Science
--       |
--       +-- CSC101
--
-- SS1 Science
--       |
--       +-- Physics
--
-- =====================================================


create table public.academic_offering_subjects (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Academic offering
    academic_offering_id uuid not null
        references public.academic_offerings(id)
        on delete cascade,


    -- Subject/course
    academic_subject_id uuid not null
        references public.academic_subjects(id)
        on delete cascade,


    -- Academic level
    -- Example:
    -- 100 Level
    -- SS1
    -- Primary 5
    academic_level_id uuid
        references public.academic_levels(id)
        on delete set null,


    -- Semester/term position
    -- Example:
    -- First Semester
    -- Second Term
    term_id uuid
        references public.academic_terms(id)

        on delete set null,


    -- Whether this subject is compulsory
    is_compulsory boolean not null default true,


    -- Ordering/display position
    order_number integer default 1,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate subject assignment
    constraint offering_subject_unique
        unique(
            academic_offering_id,
            academic_subject_id,
            academic_level_id,
            term_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_academic_offering_subjects_updated_at
before update on public.academic_offering_subjects
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.academic_offering_subjects enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view offering subjects"
on public.academic_offering_subjects
for select
to authenticated
using (true);