-- =====================================================
-- ACADENCE: ACADEMIC LEVELS TABLE
-- Purpose:
-- Stores educational levels/classes for all institution types
--
-- Examples:
-- University:
--   100 Level, 200 Level, 300 Level
--
-- Secondary School:
--   JSS1, JSS2, SS1, SS2
--
-- Primary School:
--   Primary 1, Primary 2
-- =====================================================


create table public.academic_levels (

    -- Unique identifier
    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus ownership
    campus_id uuid
        references public.campuses(id)
        on delete cascade,


    -- Level name
    -- Example: 100 Level, SS1, Primary 5
    name text not null,


    -- Short identifier
    -- Example: L100, SS1, P5
    code text not null,


    -- Education category
    -- Examples:
    -- higher_education
    -- secondary
    -- primary
    -- nursery
    category text not null,


    -- Controls ordering
    -- Example:
    -- Primary 1 = 1
    -- Primary 2 = 2
    order_number integer not null default 1,


    -- Allows disabling without deleting
    is_active boolean not null default true,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate levels inside the same campus
    constraint academic_levels_campus_code_unique
        unique(campus_id, code)

);



-- =====================================================
-- Automatically update updated_at
-- =====================================================

create trigger update_academic_levels_updated_at
before update on public.academic_levels
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable Row Level Security
-- =====================================================

alter table public.academic_levels enable row level security;



-- =====================================================
-- Temporary access policy
-- RBAC will replace this later
-- =====================================================

create policy "Authenticated users can view academic levels"
on public.academic_levels
for select
to authenticated
using (true);