-- =====================================================
-- ACADENCE: ACADEMIC PROGRESSION RULES TABLE
-- Purpose:
-- Defines promotion and graduation requirements
-- =====================================================


create table public.academic_progression_rules (

    id uuid primary key default gen_random_uuid(),


    -- Institution ownership
    institution_id uuid not null
        references public.institutions(id)
        on delete cascade,


    -- Current level
    from_level_id uuid not null
        references public.academic_levels(id)
        on delete cascade,


    -- Next level
    to_level_id uuid
        references public.academic_levels(id)
        on delete set null,


    -- Minimum average score
    minimum_average numeric,


    -- Minimum GPA
    minimum_gpa numeric,


    -- Minimum credits required
    minimum_credit_units integer,


    -- Maximum failed subjects allowed
    maximum_failed_subjects integer,


    -- Rule type
    -- promotion
    -- graduation
    rule_type text not null default 'promotion',


    is_active boolean not null default true,


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    constraint progression_rule_unique
        unique(
            institution_id,
            from_level_id,
            to_level_id,
            rule_type
        )

);



create trigger update_academic_progression_rules_updated_at
before update on public.academic_progression_rules
for each row
execute function public.set_updated_at();



alter table public.academic_progression_rules enable row level security;



create policy "Authenticated users can view progression rules"
on public.academic_progression_rules
for select
to authenticated
using (true);