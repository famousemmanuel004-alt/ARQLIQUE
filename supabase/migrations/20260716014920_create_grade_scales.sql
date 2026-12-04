-- =====================================================
-- ACADENCE: GRADE SCALES TABLE
-- Purpose:
-- Stores grading rules inside grading systems
-- =====================================================


create table public.grade_scales (

    id uuid primary key default gen_random_uuid(),


    -- Grading system reference
    grading_system_id uuid not null
        references public.grading_systems(id)
        on delete cascade,


    -- Grade label
    -- Examples:
    -- A
    -- B
    -- A1
    -- F
    grade text not null,


    -- Minimum mark
    min_score numeric not null,


    -- Maximum mark
    max_score numeric not null,


    -- Grade point
    -- Used for GPA systems
    grade_point numeric,


    -- Optional description
    description text,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint grade_scale_range_unique
        unique(
            grading_system_id,
            grade
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_grade_scales_updated_at
before update on public.grade_scales
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.grade_scales enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view grade scales"
on public.grade_scales
for select
to authenticated
using (true);