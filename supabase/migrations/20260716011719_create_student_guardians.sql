-- =====================================================
-- ACADENCE: STUDENT GUARDIANS TABLE
-- Purpose:
-- Connects students with parents/guardians
-- =====================================================


create table public.student_guardians (

    -- Primary identifier
    id uuid primary key default gen_random_uuid(),


    -- Student reference
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Guardian reference
    guardian_id uuid not null
        references public.guardians(id)
        on delete cascade,


    -- Relationship type
    -- Examples:
    -- Father
    -- Mother
    -- Guardian
    relationship text,


    -- Primary contact indicator
    -- Used for communication priority
    is_primary boolean not null default false,


    -- Emergency contact indicator
    is_emergency_contact boolean not null default false,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate links
    constraint student_guardian_unique
        unique(student_id, guardian_id)

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_guardians_updated_at
before update on public.student_guardians
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_guardians enable row level security;



-- Temporary policy
-- RBAC replaces later

create policy "Authenticated users can view student guardians"
on public.student_guardians
for select
to authenticated
using (true);