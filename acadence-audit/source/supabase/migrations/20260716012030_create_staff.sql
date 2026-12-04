-- =====================================================
-- ACADENCE: STAFF TABLE
-- Purpose:
-- Stores institution staff members
--
-- Supports:
-- Teachers
-- Lecturers
-- Administrators
-- Non-teaching staff
-- =====================================================


create table public.staff (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Link to user profile
    profile_id uuid not null
        references public.user_profiles(id)
        on delete cascade,


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus assignment
    campus_id uuid
        references public.campuses(id)
        on delete set null,


    -- Staff identification
    staff_number text not null,


    -- Employment details
    first_name text not null,

    last_name text not null,


    -- Staff category
    -- Examples:
    -- teacher
    -- lecturer
    -- administrator
    -- non_teaching
    staff_type text not null,


    -- Employment status
    -- active
    -- inactive
    -- resigned
    status text not null default 'active',


    -- Date joined institution
    joined_date date,


    -- Optional information
    phone text,

    email text,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Unique staff number per institution
    constraint staff_institution_number_unique
        unique(institution_id, staff_number)

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_staff_updated_at
before update on public.staff
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.staff enable row level security;



-- Temporary policy
-- RBAC will replace later

create policy "Authenticated users can view staff"
on public.staff
for select
to authenticated
using (true);