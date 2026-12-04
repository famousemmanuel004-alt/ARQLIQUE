# ACADENCE DATABASE SPECIFICATION v1.0

> Last Updated: July 2026
> Status: Approved
> Version: 1.0

---

# Overview

Acadence is a production-grade, multi-tenant academic management platform.

The database is designed to support:

- Universities
- Polytechnics
- Colleges of Education
- Secondary Schools
- Primary Schools
- Training Institutes

The architecture is modular, scalable, secure, and migration-driven.

---

# Design Principles

- Multi-Tenant
- UUID Primary Keys
- PostgreSQL
- Supabase
- Row Level Security (RLS)
- Soft Deletes
- Audit Logging
- Production Ready

---

# Module 1 — Identity & Access

Purpose:

Authentication and authorization.

Tables

- auth.users (Supabase)
- user_profiles
- roles
- permissions
- role_permissions
- user_roles

Status

- ✅ Complete

---

# Module 2 — Institution Management

Purpose

Stores institution hierarchy.

Tables

- institutions
- campuses
- faculties
- departments
- programmes

Relationship

Institution
└── Campus
    └── Faculty
        └── Department
            └── Programme

Status

- ✅ institutions
- ✅ campuses
- ⬜ faculties
- ⬜ departments
- ⬜ programmes

---

# Module 3 — Academic Calendar

Purpose

Defines the academic year.

Tables

- academic_sessions
- academic_terms
- holidays

Relationship

Institution
└── Academic Session
    └── Academic Term

Status

- ✅ academic_sessions
- ⬜ academic_terms
- ⬜ holidays

---

# Module 4 — Curriculum

Purpose

Defines academic offerings.

Tables

- levels
- courses
- course_prerequisites
- course_offerings

Relationship

Programme
└── Level
    └── Course
        └── Course Offering

---

# Module 5 — People

Purpose

Stores institution members.

Tables

- student_profiles
- staff_profiles
- guardian_profiles

All people authenticate using:

- auth.users

Each profile extends auth.users.

---

# Module 6 — Enrollment

Purpose

Academic registration.

Tables

- enrollments
- course_registrations
- student_programmes
- student_levels

---

# Module 7 — Teaching

Purpose

Teaching activities.

Tables

- lecturer_assignments
- classes
- class_members
- lesson_plans
- lesson_resources
- attendance

---

# Module 8 — Assessment

Purpose

Student assessment.

Tables

- assessments
- assessment_questions
- submissions
- results
- grades
- grade_scales
- transcripts

Supports

- Assignments
- Tests
- Quizzes
- Exams
- Projects

---

# Module 9 — Communication

Purpose

Institution communication.

Tables

- announcements
- notifications
- messages
- emails

---

# Module 10 — Storage

Purpose

Supabase Storage.

Buckets

- avatars
- institution-logos
- documents
- assignments
- submissions
- lesson-resources
- videos

Database stores only metadata.

---

# Module 11 — Finance

Purpose

Financial management.

Tables

- fee_categories
- fee_structures
- invoices
- payments
- receipts

---

# Module 12 — Administration

Purpose

Platform administration.

Tables

- audit_logs
- activity_logs
- system_settings
- feature_flags

---

# Standard Columns

Every business table should include:

- id
- institution_id
- created_at
- updated_at
- created_by
- updated_by
- is_active

Exceptions

- roles
- permissions
- role_permissions
- system_settings

---

# UUID Rule

Every table uses:

UUID PRIMARY KEY
DEFAULT gen_random_uuid()

---

# Foreign Key Rule

Use:

<table_name>_id

Examples

- institution_id
- programme_id
- department_id
- course_id

---

# PostgreSQL Enums

- institution_type
- academic_term_type
- academic_session_status
- gender
- attendance_status
- assessment_type
- submission_status
- grade_status
- payment_status
- notification_type
- user_status

---

# Constraints

Every table should define:

- CHECK constraints
- UNIQUE constraints
- Foreign Keys

Avoid relying solely on application validation.

---

# Indexes

Every foreign key receives an index.

Example

CREATE INDEX idx_courses_programme
ON public.courses(programme_id);

---

# Trigger Standard

Every table containing updated_at must use:

public.set_updated_at()

---

# Soft Delete Policy

Business tables are never physically deleted.

Use:

is_active = FALSE

instead.

---

# Row Level Security (RLS)

Every business table will use RLS.

Default Policy

- Users access only their institution.
- Institution Admin manages only their institution.
- Super Admin accesses all institutions.
- Teachers, Students, and Parents receive role-based permissions.

---

# Storage Policy

Database stores metadata only.

Example

Bucket

avatars

Stored Value

avatars/user123/profile.jpg

The file itself remains inside Supabase Storage.

---

# Naming Convention

Tables

snake_case
plural

Example

student_profiles

Columns

snake_case

Example

created_at

Foreign Keys

<table>_id

Example

student_id

Indexes

idx_<table>_<column>

Constraints

chk_<description>

---

# Development Workflow

For every schema change:

1. Create migration.
2. Review migration.
3. Push migration.
4. Verify in Dashboard.
5. Commit to Git.

Never modify the schema directly in production.

---

# Current Build Progress

✅ Foundation

✅ RBAC

✅ Improve Roles

✅ Institutions

✅ Campuses

✅ Academic Sessions

⬜ Academic Terms

⬜ Faculties

⬜ Departments

⬜ Programmes

⬜ Levels

⬜ Courses

⬜ Course Offerings

⬜ Student Profiles

⬜ Staff Profiles

⬜ Guardian Profiles

⬜ Enrollments

⬜ Course Registrations

⬜ Lecturer Assignments

⬜ Classes

⬜ Lesson Plans

⬜ Lesson Resources

⬜ Attendance

⬜ Assessments

⬜ Submissions

⬜ Results

⬜ Grades

⬜ Transcripts

⬜ Announcements

⬜ Notifications

⬜ Messages

⬜ Finance

⬜ Audit Logs

⬜ Activity Logs

⬜ System Settings

---

End of Specification