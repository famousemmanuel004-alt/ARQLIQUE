-- =====================================================
-- ACADENCE: STUDENTS TABLE
-- Purpose:
-- Stores student-specific educational information
--
-- Identity is handled by user_profiles.
-- This table stores academic/student records.
-- =====================================================


create table public.students (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Link to user profile
    -- A student is a user profile with student information
    profile_id uuid not null
        references public.user_profiles(id)
        on delete cascade,


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Campus ownership
    campus_id uuid
        references public.campuses(id)
        on delete set null,


    -- Student identification
    -- Example:
    -- AC/2026/001
    admission_number text not null,


    -- Optional registration number
    registration_number text,


    -- Student status
    -- Examples:
    -- active
    -- graduated
    -- suspended
    -- withdrawn
    status text not null default 'active',


    -- Personal academic information
    date_of_birth date,


    gender text,


    -- Optional profile information
    blood_group text,


    -- Audit fields
    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate admission numbers
    constraint students_admission_number_unique
        unique(institution_id, admission_number)

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_students_updated_at
before update on public.students
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.students enable row level security;



-- Temporary policy
-- RBAC and institution isolation will replace this later

create policy "Authenticated users can view students"
on public.students
for select
to authenticated
using (true);