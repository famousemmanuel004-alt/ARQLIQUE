-- =====================================================
-- ACADENCE: INSTITUTION TYPES
-- Purpose:
-- Defines supported education systems
-- =====================================================


create table public.institution_types (

    id uuid primary key default gen_random_uuid(),

    name text not null unique,

    description text,

    created_at timestamptz not null default now()

);



-- Enable RLS

alter table public.institution_types enable row level security;



create policy "Authenticated users can view institution types"
on public.institution_types
for select
to authenticated
using (true);



-- =====================================================
-- Seed default institution types
-- =====================================================

insert into public.institution_types
(name, description)
values

('University',
'Higher education institution offering undergraduate and postgraduate programmes'),

('Polytechnic',
'Technical higher education institution'),

('College',
'College level educational institution'),

('Secondary School',
'Junior and senior secondary education'),

('Primary School',
'Primary education institution'),

('Nursery School',
'Early childhood education'),

('Training Centre',
'Professional or vocational training institution');