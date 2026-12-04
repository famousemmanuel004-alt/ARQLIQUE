-- =====================================================
-- ACADENCE: ACADEMIC CLASSES TABLE
-- Purpose:
-- Represents actual student groups/classes
-- =====================================================


create table public.academic_classes (

    id uuid primary key default gen_random_uuid(),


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


    -- Offering/programme/class type
    academic_offering_id uuid not null
        references public.academic_offerings(id)
        on delete cascade,


    -- Level
    academic_level_id uuid not null
        references public.academic_levels(id)
        on delete cascade,


    -- Class name
    -- Examples:
    -- SS1 Science A
    -- Primary 5 Blue
    -- CSC 100 Level Group A
    name text not null,


    -- Class code
    -- Examples:
    -- SS1-SCI-A
    -- PRI5-BLUE
    code text not null,


    -- Maximum capacity
    capacity integer,


    -- Active status
    is_active boolean not null default true,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint academic_classes_unique
        unique(
            institution_id,
            academic_session_id,
            code
        )

);



create trigger update_academic_classes_updated_at
before update on public.academic_classes
for each row
execute function public.set_updated_at();



alter table public.academic_classes enable row level security;



create policy "Authenticated users can view academic classes"
on public.academic_classes
for select
to authenticated
using (true);