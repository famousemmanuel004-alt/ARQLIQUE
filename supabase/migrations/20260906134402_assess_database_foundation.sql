BEGIN;

-- ============================================================
-- ACADENCE ASSESS
-- Standalone Assessment Platform Foundation
--
-- IMPORTANT:
-- Existing tables such as:
-- assessments
-- student_assessment_scores
-- grading_systems
-- grade_scales
-- student_results
-- student_result_summaries
-- student_transcript_records
-- student_academic_performance
-- are NOT recreated here.
--
-- This migration adds the Assess-specific capabilities around
-- the existing academic assessment foundation.
-- ============================================================


-- ============================================================
-- 1. ASSESSMENT BANKS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_banks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,
    description TEXT,

    bank_type TEXT NOT NULL DEFAULT 'general'
        CHECK (
            bank_type IN (
                'general',
                'subject',
                'course',
                'department',
                'exam',
                'practice',
                'question_pool',
                'other'
            )
        ),

    academic_subject_id UUID
        REFERENCES public.academic_subjects(id)
        ON DELETE SET NULL,

    academic_level_id UUID
        REFERENCES public.academic_levels(id)
        ON DELETE SET NULL,

    is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 2. QUESTION BANK QUESTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    bank_id UUID NOT NULL
        REFERENCES public.assess_banks(id)
        ON DELETE CASCADE,

    question_code TEXT,

    question_text TEXT NOT NULL,

    question_type TEXT NOT NULL DEFAULT 'multiple_choice'
        CHECK (
            question_type IN (
                'multiple_choice',
                'multiple_select',
                'true_false',
                'short_answer',
                'long_answer',
                'essay',
                'numeric',
                'fill_blank',
                'matching',
                'ordering',
                'coding',
                'file_upload',
                'other'
            )
        ),

    difficulty TEXT NOT NULL DEFAULT 'medium'
        CHECK (
            difficulty IN (
                'very_easy',
                'easy',
                'medium',
                'hard',
                'very_hard'
            )
        ),

    points NUMERIC(10,2) NOT NULL DEFAULT 1
        CHECK (points >= 0),

    explanation TEXT,

    instructions TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],

    version INTEGER NOT NULL DEFAULT 1
        CHECK (version > 0),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'review',
                'published',
                'retired',
                'archived'
            )
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 3. QUESTION OPTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_question_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    question_id UUID NOT NULL
        REFERENCES public.assess_questions(id)
        ON DELETE CASCADE,

    option_order INTEGER NOT NULL
        CHECK (option_order > 0),

    option_text TEXT NOT NULL,

    is_correct BOOLEAN NOT NULL DEFAULT FALSE,

    explanation TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (question_id, option_order)
);


-- ============================================================
-- 4. QUESTION MEDIA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_question_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    question_id UUID NOT NULL
        REFERENCES public.assess_questions(id)
        ON DELETE CASCADE,

    media_type TEXT NOT NULL
        CHECK (
            media_type IN (
                'image',
                'audio',
                'video',
                'document',
                'other'
            )
        ),

    storage_path TEXT,

    external_url TEXT,

    mime_type TEXT,

    file_size_bytes BIGINT
        CHECK (
            file_size_bytes IS NULL
            OR file_size_bytes >= 0
        ),

    display_order INTEGER NOT NULL DEFAULT 1
        CHECK (display_order > 0),

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        storage_path IS NOT NULL
        OR external_url IS NOT NULL
    )
);


-- ============================================================
-- 5. ASSESSMENT QUESTION MAP
--
-- Connects the existing assessments table to the new
-- reusable question bank.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_assessment_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assessment_id UUID NOT NULL
        REFERENCES public.assessments(id)
        ON DELETE CASCADE,

    question_id UUID NOT NULL
        REFERENCES public.assess_questions(id)
        ON DELETE RESTRICT,

    question_order INTEGER NOT NULL
        CHECK (question_order > 0),

    points_override NUMERIC(10,2)
        CHECK (
            points_override IS NULL
            OR points_override >= 0
        ),

    is_required BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (assessment_id, question_id),
    UNIQUE (assessment_id, question_order)
);


-- ============================================================
-- 6. ASSESSMENT ATTEMPTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assessment_id UUID NOT NULL
        REFERENCES public.assessments(id)
        ON DELETE CASCADE,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    attempt_number INTEGER NOT NULL DEFAULT 1
        CHECK (attempt_number > 0),

    status TEXT NOT NULL DEFAULT 'started'
        CHECK (
            status IN (
                'started',
                'in_progress',
                'submitted',
                'graded',
                'cancelled',
                'expired',
                'abandoned'
            )
        ),

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    submitted_at TIMESTAMPTZ,

    graded_at TIMESTAMPTZ,

    score NUMERIC(10,2),

    percentage NUMERIC(5,2)
        CHECK (
            percentage IS NULL
            OR (
                percentage >= 0
                AND percentage <= 100
            )
        ),

    passed BOOLEAN,

    time_spent_seconds INTEGER
        CHECK (
            time_spent_seconds IS NULL
            OR time_spent_seconds >= 0
        ),

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (assessment_id, student_id, attempt_number)
);


-- ============================================================
-- 7. ATTEMPT ANSWERS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_attempt_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    attempt_id UUID NOT NULL
        REFERENCES public.assess_attempts(id)
        ON DELETE CASCADE,

    question_id UUID NOT NULL
        REFERENCES public.assess_questions(id)
        ON DELETE RESTRICT,

    selected_option_id UUID
        REFERENCES public.assess_question_options(id)
        ON DELETE SET NULL,

    answer_text TEXT,

    answer_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    is_correct BOOLEAN,

    points_awarded NUMERIC(10,2),

    feedback TEXT,

    answered_at TIMESTAMPTZ,

    graded_at TIMESTAMPTZ,

    graded_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (attempt_id, question_id)
);


-- ============================================================
-- 8. ASSESSMENT RUBRICS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_rubrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    total_points NUMERIC(10,2) NOT NULL DEFAULT 0
        CHECK (total_points >= 0),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 9. RUBRIC CRITERIA
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_rubric_criteria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    rubric_id UUID NOT NULL
        REFERENCES public.assess_rubrics(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    criterion_order INTEGER NOT NULL
        CHECK (criterion_order > 0),

    max_points NUMERIC(10,2) NOT NULL DEFAULT 0
        CHECK (max_points >= 0),

    performance_levels JSONB NOT NULL DEFAULT '[]'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (rubric_id, criterion_order)
);


-- ============================================================
-- 10. ASSESSMENT RUBRIC ASSIGNMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_assessment_rubrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    assessment_id UUID NOT NULL
        REFERENCES public.assessments(id)
        ON DELETE CASCADE,

    rubric_id UUID NOT NULL
        REFERENCES public.assess_rubrics(id)
        ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (assessment_id, rubric_id)
);


-- ============================================================
-- 11. ASSESSMENT SECURITY / MONITORING EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_integrity_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assessment_id UUID
        REFERENCES public.assessments(id)
        ON DELETE SET NULL,

    attempt_id UUID
        REFERENCES public.assess_attempts(id)
        ON DELETE SET NULL,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    event_type TEXT NOT NULL
        CHECK (
            event_type IN (
                'session_started',
                'session_ended',
                'focus_lost',
                'focus_returned',
                'fullscreen_entered',
                'fullscreen_exited',
                'network_disconnected',
                'network_reconnected',
                'time_warning',
                'submission_attempted',
                'suspicious_activity',
                'other'
            )
        ),

    severity TEXT NOT NULL DEFAULT 'info'
        CHECK (
            severity IN (
                'info',
                'low',
                'medium',
                'high',
                'critical'
            )
        ),

    event_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 12. ASSESSMENT ANALYTICS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.assess_analytics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assessment_id UUID
        REFERENCES public.assessments(id)
        ON DELETE CASCADE,

    academic_subject_id UUID
        REFERENCES public.academic_subjects(id)
        ON DELETE SET NULL,

    academic_class_id UUID
        REFERENCES public.academic_classes(id)
        ON DELETE SET NULL,

    period_start DATE NOT NULL,

    period_end DATE NOT NULL,

    total_attempts INTEGER NOT NULL DEFAULT 0
        CHECK (total_attempts >= 0),

    completed_attempts INTEGER NOT NULL DEFAULT 0
        CHECK (completed_attempts >= 0),

    passed_attempts INTEGER NOT NULL DEFAULT 0
        CHECK (passed_attempts >= 0),

    average_score NUMERIC(10,2),

    average_percentage NUMERIC(5,2)
        CHECK (
            average_percentage IS NULL
            OR (
                average_percentage >= 0
                AND average_percentage <= 100
            )
        ),

    highest_score NUMERIC(10,2),

    lowest_score NUMERIC(10,2),

    pass_rate NUMERIC(5,2)
        CHECK (
            pass_rate IS NULL
            OR (
                pass_rate >= 0
                AND pass_rate <= 100
            )
        ),

    analytics_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (period_end >= period_start)
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_assess_banks_institution
    ON public.assess_banks(institution_id);

CREATE INDEX IF NOT EXISTS idx_assess_banks_subject
    ON public.assess_banks(academic_subject_id);

CREATE INDEX IF NOT EXISTS idx_assess_questions_institution
    ON public.assess_questions(institution_id);

CREATE INDEX IF NOT EXISTS idx_assess_questions_bank
    ON public.assess_questions(bank_id);

CREATE INDEX IF NOT EXISTS idx_assess_questions_type
    ON public.assess_questions(question_type);

CREATE INDEX IF NOT EXISTS idx_assess_questions_difficulty
    ON public.assess_questions(difficulty);

CREATE INDEX IF NOT EXISTS idx_assess_questions_status
    ON public.assess_questions(status);


CREATE INDEX IF NOT EXISTS idx_assess_question_options_question
    ON public.assess_question_options(question_id);


CREATE INDEX IF NOT EXISTS idx_assess_question_media_question
    ON public.assess_question_media(question_id);


CREATE INDEX IF NOT EXISTS idx_assess_assessment_questions_assessment
    ON public.assess_assessment_questions(assessment_id);

CREATE INDEX IF NOT EXISTS idx_assess_assessment_questions_question
    ON public.assess_assessment_questions(question_id);


CREATE INDEX IF NOT EXISTS idx_assess_attempts_institution
    ON public.assess_attempts(institution_id);

CREATE INDEX IF NOT EXISTS idx_assess_attempts_assessment
    ON public.assess_attempts(assessment_id);

CREATE INDEX IF NOT EXISTS idx_assess_attempts_student
    ON public.assess_attempts(student_id);

CREATE INDEX IF NOT EXISTS idx_assess_attempts_user
    ON public.assess_attempts(user_id);

CREATE INDEX IF NOT EXISTS idx_assess_attempts_status
    ON public.assess_attempts(status);


CREATE INDEX IF NOT EXISTS idx_assess_attempt_answers_attempt
    ON public.assess_attempt_answers(attempt_id);

CREATE INDEX IF NOT EXISTS idx_assess_attempt_answers_question
    ON public.assess_attempt_answers(question_id);


CREATE INDEX IF NOT EXISTS idx_assess_rubrics_institution
    ON public.assess_rubrics(institution_id);


CREATE INDEX IF NOT EXISTS idx_assess_rubric_criteria_rubric
    ON public.assess_rubric_criteria(rubric_id);


CREATE INDEX IF NOT EXISTS idx_assess_assessment_rubrics_assessment
    ON public.assess_assessment_rubrics(assessment_id);


CREATE INDEX IF NOT EXISTS idx_assess_integrity_events_institution
    ON public.assess_integrity_events(institution_id);

CREATE INDEX IF NOT EXISTS idx_assess_integrity_events_assessment
    ON public.assess_integrity_events(assessment_id);

CREATE INDEX IF NOT EXISTS idx_assess_integrity_events_attempt
    ON public.assess_integrity_events(attempt_id);

CREATE INDEX IF NOT EXISTS idx_assess_integrity_events_student
    ON public.assess_integrity_events(student_id);

CREATE INDEX IF NOT EXISTS idx_assess_integrity_events_occurred
    ON public.assess_integrity_events(occurred_at);


CREATE INDEX IF NOT EXISTS idx_assess_analytics_institution
    ON public.assess_analytics(institution_id);

CREATE INDEX IF NOT EXISTS idx_assess_analytics_assessment
    ON public.assess_analytics(assessment_id);

CREATE INDEX IF NOT EXISTS idx_assess_analytics_subject
    ON public.assess_analytics(academic_subject_id);

CREATE INDEX IF NOT EXISTS idx_assess_analytics_period
    ON public.assess_analytics(period_start, period_end);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_assess_banks_updated_at
ON public.assess_banks;

CREATE TRIGGER trg_assess_banks_updated_at
BEFORE UPDATE ON public.assess_banks
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_assess_questions_updated_at
ON public.assess_questions;

CREATE TRIGGER trg_assess_questions_updated_at
BEFORE UPDATE ON public.assess_questions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_assess_attempts_updated_at
ON public.assess_attempts;

CREATE TRIGGER trg_assess_attempts_updated_at
BEFORE UPDATE ON public.assess_attempts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_assess_attempt_answers_updated_at
ON public.assess_attempt_answers;

CREATE TRIGGER trg_assess_attempt_answers_updated_at
BEFORE UPDATE ON public.assess_attempt_answers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_assess_rubrics_updated_at
ON public.assess_rubrics;

CREATE TRIGGER trg_assess_rubrics_updated_at
BEFORE UPDATE ON public.assess_rubrics
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_assess_analytics_updated_at
ON public.assess_analytics;

CREATE TRIGGER trg_assess_analytics_updated_at
BEFORE UPDATE ON public.assess_analytics
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.assess_banks
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_questions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_question_options
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_question_media
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_assessment_questions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_attempts
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_attempt_answers
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_rubrics
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_rubric_criteria
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_assessment_rubrics
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_integrity_events
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.assess_analytics
    ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- No broad authenticated policies are created here.
--
-- The existing ACADENCE security architecture will later
-- control:
--
--   institution isolation
--   student access
--   teacher access
--   examiner access
--   administrator access
--   question-bank permissions
--   assessment permissions
--   analytics permissions
--
-- This prevents accidental cross-institution data exposure.
-- ============================================================


COMMIT;