BEGIN;

-- ============================================================
-- ACADENCE LEARN
-- INTERACTIVE LEARNING LAYER
-- ============================================================


-- ============================================================
-- 1. LEARNING PATHS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_paths (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    path_type TEXT NOT NULL DEFAULT 'learning',

    status TEXT NOT NULL DEFAULT 'draft',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_paths_type_check
        CHECK (
            path_type IN (
                'learning',
                'academic',
                'professional',
                'training',
                'orientation',
                'other'
            )
        ),

    CONSTRAINT learn_paths_status_check
        CHECK (
            status IN (
                'draft',
                'published',
                'archived'
            )
        )
);


-- ============================================================
-- 2. LEARNING PATH COURSES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_path_courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    path_id UUID NOT NULL
        REFERENCES public.learn_paths(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    course_order INTEGER NOT NULL DEFAULT 1,

    is_required BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_path_courses_order_check
        CHECK (course_order > 0),

    CONSTRAINT learn_path_courses_unique
        UNIQUE (path_id, course_id),

    CONSTRAINT learn_path_courses_order_unique
        UNIQUE (path_id, course_order)
);


-- ============================================================
-- 3. COURSE PREREQUISITES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_prerequisites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    prerequisite_course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    minimum_completion_percent NUMERIC(5,2) NOT NULL DEFAULT 100,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_prerequisites_percent_check
        CHECK (
            minimum_completion_percent >= 0
            AND minimum_completion_percent <= 100
        ),

    CONSTRAINT learn_course_prerequisites_unique
        UNIQUE (course_id, prerequisite_course_id),

    CONSTRAINT learn_course_prerequisites_self_check
        CHECK (course_id <> prerequisite_course_id)
);


-- ============================================================
-- 4. LESSON ACTIVITIES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_lesson_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    lesson_id UUID NOT NULL
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    description TEXT,

    activity_type TEXT NOT NULL,

    activity_order INTEGER NOT NULL DEFAULT 1,

    is_required BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_lesson_activities_type_check
        CHECK (
            activity_type IN (
                'quiz',
                'assignment',
                'discussion',
                'poll',
                'reflection',
                'interactive',
                'external',
                'other'
            )
        ),

    CONSTRAINT learn_lesson_activities_order_check
        CHECK (activity_order > 0),

    CONSTRAINT learn_lesson_activities_unique_order
        UNIQUE (lesson_id, activity_order)
);


-- ============================================================
-- 5. QUIZZES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    activity_id UUID
        REFERENCES public.learn_lesson_activities(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    description TEXT,

    instructions TEXT,

    status TEXT NOT NULL DEFAULT 'draft',

    time_limit_minutes INTEGER,

    passing_score NUMERIC(5,2) NOT NULL DEFAULT 50,

    attempts_allowed INTEGER NOT NULL DEFAULT 1,

    shuffle_questions BOOLEAN NOT NULL DEFAULT FALSE,

    show_results_immediately BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_quizzes_status_check
        CHECK (
            status IN (
                'draft',
                'published',
                'closed',
                'archived'
            )
        ),

    CONSTRAINT learn_quizzes_time_limit_check
        CHECK (
            time_limit_minutes IS NULL
            OR time_limit_minutes > 0
        ),

    CONSTRAINT learn_quizzes_passing_score_check
        CHECK (
            passing_score >= 0
            AND passing_score <= 100
        ),

    CONSTRAINT learn_quizzes_attempts_check
        CHECK (attempts_allowed > 0)
);


-- ============================================================
-- 6. QUIZ QUESTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_quiz_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    quiz_id UUID NOT NULL
        REFERENCES public.learn_quizzes(id)
        ON DELETE CASCADE,

    question_text TEXT NOT NULL,

    question_type TEXT NOT NULL DEFAULT 'multiple_choice',

    question_order INTEGER NOT NULL DEFAULT 1,

    points NUMERIC(8,2) NOT NULL DEFAULT 1,

    explanation TEXT,

    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,

    is_required BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_quiz_questions_type_check
        CHECK (
            question_type IN (
                'multiple_choice',
                'multiple_select',
                'true_false',
                'short_answer',
                'long_answer',
                'matching',
                'ordering',
                'fill_blank',
                'numeric',
                'other'
            )
        ),

    CONSTRAINT learn_quiz_questions_order_check
        CHECK (question_order > 0),

    CONSTRAINT learn_quiz_questions_points_check
        CHECK (points >= 0),

    CONSTRAINT learn_quiz_questions_unique_order
        UNIQUE (quiz_id, question_order)
);


-- ============================================================
-- 7. QUESTION OPTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_quiz_question_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    question_id UUID NOT NULL
        REFERENCES public.learn_quiz_questions(id)
        ON DELETE CASCADE,

    option_text TEXT NOT NULL,

    option_order INTEGER NOT NULL DEFAULT 1,

    is_correct BOOLEAN NOT NULL DEFAULT FALSE,

    feedback TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_quiz_question_options_order_check
        CHECK (option_order > 0),

    CONSTRAINT learn_quiz_question_options_unique_order
        UNIQUE (question_id, option_order)
);


-- ============================================================
-- 8. QUIZ ATTEMPTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    quiz_id UUID NOT NULL
        REFERENCES public.learn_quizzes(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    enrollment_id UUID
        REFERENCES public.learn_enrollments(id)
        ON DELETE SET NULL,

    attempt_number INTEGER NOT NULL,

    status TEXT NOT NULL DEFAULT 'in_progress',

    score NUMERIC(8,2),

    percentage NUMERIC(5,2),

    passed BOOLEAN,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    submitted_at TIMESTAMPTZ,

    graded_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_quiz_attempts_status_check
        CHECK (
            status IN (
                'in_progress',
                'submitted',
                'graded',
                'abandoned',
                'cancelled'
            )
        ),

    CONSTRAINT learn_quiz_attempts_number_check
        CHECK (attempt_number > 0),

    CONSTRAINT learn_quiz_attempts_percentage_check
        CHECK (
            percentage IS NULL
            OR (
                percentage >= 0
                AND percentage <= 100
            )
        ),

    CONSTRAINT learn_quiz_attempts_unique
        UNIQUE (quiz_id, user_id, attempt_number)
);


-- ============================================================
-- 9. QUIZ ANSWERS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_quiz_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    attempt_id UUID NOT NULL
        REFERENCES public.learn_quiz_attempts(id)
        ON DELETE CASCADE,

    question_id UUID NOT NULL
        REFERENCES public.learn_quiz_questions(id)
        ON DELETE CASCADE,

    selected_option_id UUID
        REFERENCES public.learn_quiz_question_options(id)
        ON DELETE SET NULL,

    answer_text TEXT,

    answer_data JSONB NOT NULL DEFAULT '{}'::JSONB,

    is_correct BOOLEAN,

    points_awarded NUMERIC(8,2) DEFAULT 0,

    feedback TEXT,

    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    graded_at TIMESTAMPTZ,

    CONSTRAINT learn_quiz_answers_points_check
        CHECK (
            points_awarded >= 0
        ),

    CONSTRAINT learn_quiz_answers_unique
        UNIQUE (attempt_id, question_id)
);


-- ============================================================
-- 10. LEARNING PATH ENROLLMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_path_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    path_id UUID NOT NULL
        REFERENCES public.learn_paths(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    status TEXT NOT NULL DEFAULT 'active',

    progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0,

    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_path_enrollments_status_check
        CHECK (
            status IN (
                'active',
                'completed',
                'suspended',
                'cancelled'
            )
        ),

    CONSTRAINT learn_path_enrollments_progress_check
        CHECK (
            progress_percent >= 0
            AND progress_percent <= 100
        ),

    CONSTRAINT learn_path_enrollments_unique
        UNIQUE (path_id, user_id)
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_learn_paths_institution
ON public.learn_paths(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_path_courses_path
ON public.learn_path_courses(path_id);

CREATE INDEX IF NOT EXISTS idx_learn_path_courses_course
ON public.learn_path_courses(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_prerequisites_course
ON public.learn_course_prerequisites(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_prerequisites_required
ON public.learn_course_prerequisites(prerequisite_course_id);

CREATE INDEX IF NOT EXISTS idx_learn_activities_lesson
ON public.learn_lesson_activities(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_quizzes_institution
ON public.learn_quizzes(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_quizzes_course
ON public.learn_quizzes(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_quizzes_lesson
ON public.learn_quizzes(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_questions_quiz
ON public.learn_quiz_questions(quiz_id);

CREATE INDEX IF NOT EXISTS idx_learn_options_question
ON public.learn_quiz_question_options(question_id);

CREATE INDEX IF NOT EXISTS idx_learn_attempts_quiz
ON public.learn_quiz_attempts(quiz_id);

CREATE INDEX IF NOT EXISTS idx_learn_attempts_user
ON public.learn_quiz_attempts(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_answers_attempt
ON public.learn_quiz_answers(attempt_id);

CREATE INDEX IF NOT EXISTS idx_learn_answers_question
ON public.learn_quiz_answers(question_id);

CREATE INDEX IF NOT EXISTS idx_learn_path_enrollments_user
ON public.learn_path_enrollments(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_path_enrollments_institution
ON public.learn_path_enrollments(institution_id);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_learn_paths_updated_at
ON public.learn_paths;

CREATE TRIGGER trg_learn_paths_updated_at
BEFORE UPDATE ON public.learn_paths
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_activities_updated_at
ON public.learn_lesson_activities;

CREATE TRIGGER trg_learn_activities_updated_at
BEFORE UPDATE ON public.learn_lesson_activities
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_quizzes_updated_at
ON public.learn_quizzes;

CREATE TRIGGER trg_learn_quizzes_updated_at
BEFORE UPDATE ON public.learn_quizzes
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_questions_updated_at
ON public.learn_quiz_questions;

CREATE TRIGGER trg_learn_questions_updated_at
BEFORE UPDATE ON public.learn_quiz_questions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_attempts_updated_at
ON public.learn_quiz_attempts;

CREATE TRIGGER trg_learn_attempts_updated_at
BEFORE UPDATE ON public.learn_quiz_attempts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_path_enrollments_updated_at
ON public.learn_path_enrollments;

CREATE TRIGGER trg_learn_path_enrollments_updated_at
BEFORE UPDATE ON public.learn_path_enrollments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.learn_paths ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_path_courses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_prerequisites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_lesson_activities ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_quizzes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_quiz_questions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_quiz_question_options ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_quiz_attempts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_quiz_answers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_path_enrollments ENABLE ROW LEVEL SECURITY;

[]
-- ===[]=========================================================
-- SE[CURITY NOTE
-- =[]===========================================================
-- [RLS is enabled immediately.
--[]
-- T[enant-aware authenticated-user policies will be added
-- [during the dedicated security/RLS hardening phase.
--[]
-- No unrestricted authenticated policies are created here.[]
-- ============================================================


COMMIT;