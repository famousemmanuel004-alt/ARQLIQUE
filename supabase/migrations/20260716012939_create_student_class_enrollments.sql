-- =====================================================
-- ACADENCE: STUDENT CLASS ENROLLMENTS TABLE
-- Purpose:
-- Assigns students to actual academic classes
-- =====================================================


create table public.student_class_enrollments (

    id uuid primary key default gen_random_uuid(),


    -- Student
    student_id uuid not null
        references public.students(id)
        on delete cascade,


    -- Academic class
    academic_class_id uuid not null
        references public.academic_classes(id)
        on delete cascade,


    -- Student enrollment reference
    student_enrollment_id uuid not null
        references public.student_enrollments(id)
        on delete cascade,


    -- Enrollment status
    -- active
    -- completed
    -- withdrawn
    status text not null default 'active',


    enrolled_at timestamptz not null default now(),


    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now(),



    -- Prevent duplicate class assignment
    constraint student_class_unique
        unique(
            student_id,
            academic_class_id,
            student_enrollment_id
        )

);



-- =====================================================
-- Updated timestamp trigger
-- =====================================================

create trigger update_student_class_enrollments_updated_at
before update on public.student_class_enrollments
for each row
execute function public.set_updated_at();



-- =====================================================
-- Enable RLS
-- =====================================================

alter table public.student_class_enrollments enable row level security;



create policy "Authenticated users can view student class enrollments"
on public.student_class_enrollments
for select
to authenticated
using (true);