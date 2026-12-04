alter table public.institutions

add column institution_type_id uuid

references public.institution_types(id)
on delete restrict;