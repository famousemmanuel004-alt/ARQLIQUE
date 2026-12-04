BEGIN;

-- ============================================================
-- ACADENCE LEARN
-- Assignments, Submissions, Learning Analytics & Achievements
-- ============================================================


-- ============================================================
-- 1. ASSIGNMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE SET NULL,

    activity_id UUID
        REFERENCES public.learn_lesson_activities(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,
    description TEXT,

    instructions TEXT,

    assignment_type TEXT NOT NULL DEFAULT 'standard'
        CHECK (
            assignment_type IN (
                'standard',
                'project',
                'essay',
                'practical',
                'research',
                'presentation',
                'group',
                'other'
            )
        ),

    submission_type TEXT NOT NULL DEFAULT 'file'
        CHECK (
            submission_type IN (
                'text',
                'file',
                'link',
                'text_and_file',
                'multiple'
            )
        ),

    max_points NUMERIC(10,2) NOT NULL DEFAULT 100
        CHECK (max_points >= 0),

    passing_score NUMERIC(10,2)
        CHECK (
            passing_score IS NULL
            OR passing_score >= 0
        ),

    attempts_allowed INTEGER NOT NULL DEFAULT 1
        CHECK (attempts_allowed > 0),

    due_at TIMESTAMPTZ,

    late_submission_allowed BOOLEAN NOT NULL DEFAULT FALSE,

    late_penalty_percent NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (
            late_penalty_percent >= 0
            AND late_penalty_percent <= 100
        ),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            status IN (
                'draft',
                'published',
                'closed',
                'archived'
            )
        ),

    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_assignments_passing_score_valid
        CHECK (
            passing_score IS NULL
            OR passing_score <= max_points
        ),

    CONSTRAINT learn_assignments_late_penalty_valid
        CHECK (
            late_submission_allowed = TRUE
            OR late_penalty_percent = 0
        )
);


-- ============================================================
-- 2. ASSIGNMENT SUBMISSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assignment_id UUID NOT NULL
        REFERENCES public.learn_assignments(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    enrollment_id UUID
        REFERENCES public.learn_enrollments(id)
        ON DELETE SET NULL,

    attempt_number INTEGER NOT NULL DEFAULT 1
        CHECK (attempt_number > 0),

    submission_status TEXT NOT NULL DEFAULT 'draft'
        CHECK (
            submission_status IN (
                'draft',
                'submitted',
                'late',
                'graded',
                'returned',
                'resubmission_requested',
                'cancelled'
            )
        ),

    text_content TEXT,

    external_url TEXT,

    submitted_at TIMESTAMPTZ,

    is_late BOOLEAN NOT NULL DEFAULT FALSE,

    late_minutes INTEGER
        CHECK (
            late_minutes IS NULL
            OR late_minutes >= 0
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (assignment_id, user_id, attempt_number)
);


-- ============================================================
-- 3. ASSIGNMENT SUBMISSION FILES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_assignment_submission_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    submission_id UUID NOT NULL
        REFERENCES public.learn_assignment_submissions(id)
        ON DELETE CASCADE,

    file_name TEXT NOT NULL,

    storage_path TEXT NOT NULL,

    mime_type TEXT,

    file_size_bytes BIGINT
        CHECK (
            file_size_bytes IS NULL
            OR file_size_bytes >= 0
        ),

    uploaded_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 4. ASSIGNMENT GRADES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_assignment_grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    submission_id UUID NOT NULL UNIQUE
        REFERENCES public.learn_assignment_submissions(id)
        ON DELETE CASCADE,

    grader_user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    points_awarded NUMERIC(10,2)
        CHECK (
            points_awarded IS NULL
            OR points_awarded >= 0
        ),

    percentage NUMERIC(5,2)
        CHECK (
            percentage IS NULL
            OR (
                percentage >= 0
                AND percentage <= 100
            )
        ),

    passed BOOLEAN,

    feedback TEXT,

    private_feedback TEXT,

    graded_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 5. LEARNING EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_learning_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE SET NULL,

    module_id UUID
        REFERENCES public.learn_course_modules(id)
        ON DELETE SET NULL,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE SET NULL,

    enrollment_id UUID
        REFERENCES public.learn_enrollments(id)
        ON DELETE SET NULL,

    event_type TEXT NOT NULL
        CHECK (
            event_type IN (
                'course_viewed',
                'course_started',
                'course_completed',
                'module_viewed',
                'lesson_viewed',
                'lesson_started',
                'lesson_completed',
                'video_started',
                'video_completed',
                'material_opened',
                'material_downloaded',
                'quiz_started',
                'quiz_submitted',
                'assignment_started',
                'assignment_submitted',
                'bookmark_created',
                'bookmark_removed',
                'path_started',
                'path_completed',
                'search',
                'login',
                'other'
            )
        ),

    event_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    duration_seconds INTEGER
        CHECK (
            duration_seconds IS NULL
            OR duration_seconds >= 0
        ),

    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 6. LEARNING GOALS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_learning_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    description TEXT,

    goal_type TEXT NOT NULL DEFAULT 'learning'
        CHECK (
            goal_type IN (
                'learning',
                'course_completion',
                'skill',
                'assessment',
                'time',
                'custom'
            )
        ),

    target_value NUMERIC(12,2),

    current_value NUMERIC(12,2) NOT NULL DEFAULT 0,

    unit TEXT,

    start_date DATE,

    target_date DATE,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN (
                'active',
                'completed',
                'paused',
                'cancelled',
                'expired'
            )
        ),

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 7. ACHIEVEMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    icon_url TEXT,

    achievement_type TEXT NOT NULL DEFAULT 'learning'
        CHECK (
            achievement_type IN (
                'learning',
                'course',
                'quiz',
                'assignment',
                'path',
                'attendance',
                'streak',
                'custom'
            )
        ),

    criteria JSONB NOT NULL DEFAULT '{}'::jsonb,

    points INTEGER NOT NULL DEFAULT 0
        CHECK (points >= 0),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (institution_id, code)
);


-- ============================================================
-- 8. USER ACHIEVEMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_user_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    achievement_id UUID NOT NULL
        REFERENCES public.learn_achievements(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    awarded_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (achievement_id, user_id)
);


-- ============================================================
-- 9. LEARNING ANALYTICS SNAPSHOTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_learning_analytics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    enrollment_id UUID
        REFERENCES public.learn_enrollments(id)
        ON DELETE CASCADE,

    period_start DATE NOT NULL,

    period_end DATE NOT NULL,

    lessons_started INTEGER NOT NULL DEFAULT 0
        CHECK (lessons_started >= 0),

    lessons_completed INTEGER NOT NULL DEFAULT 0
        CHECK (lessons_completed >= 0),

    quizzes_attempted INTEGER NOT NULL DEFAULT 0
        CHECK (quizzes_attempted >= 0),

    assignments_submitted INTEGER NOT NULL DEFAULT 0
        CHECK (assignments_submitted >= 0),

    total_learning_seconds BIGINT NOT NULL DEFAULT 0
        CHECK (total_learning_seconds >= 0),

    average_quiz_percentage NUMERIC(5,2)
        CHECK (
            average_quiz_percentage IS NULL
            OR (
                average_quiz_percentage >= 0
                AND average_quiz_percentage <= 100
            )
        ),

    average_assignment_percentage NUMERIC(5,2)
        CHECK (
            average_assignment_percentage IS NULL
            OR (
                average_assignment_percentage >= 0
                AND average_assignment_percentage <= 100
            )
        ),

    course_progress_percent NUMERIC(5,2)
        CHECK (
            course_progress_percent IS NULL
            OR (
                course_progress_percent >= 0
                AND course_progress_percent <= 100
            )
        ),

    risk_level TEXT
        CHECK (
            risk_level IS NULL
            OR risk_level IN (
                'low',
                'medium',
                'high',
                'critical'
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

CREATE INDEX IF NOT EXISTS idx_learn_assignments_institution
    ON public.learn_assignments(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignments_course
    ON public.learn_assignments(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignments_lesson
    ON public.learn_assignments(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignments_status
    ON public.learn_assignments(status);

CREATE INDEX IF NOT EXISTS idx_learn_assignments_due_at
    ON public.learn_assignments(due_at);


CREATE INDEX IF NOT EXISTS idx_learn_assignment_submissions_institution
    ON public.learn_assignment_submissions(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignment_submissions_assignment
    ON public.learn_assignment_submissions(assignment_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignment_submissions_user
    ON public.learn_assignment_submissions(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignment_submissions_status
    ON public.learn_assignment_submissions(submission_status);


CREATE INDEX IF NOT EXISTS idx_learn_submission_files_submission
    ON public.learn_assignment_submission_files(submission_id);


CREATE INDEX IF NOT EXISTS idx_learn_assignment_grades_grader
    ON public.learn_assignment_grades(grader_user_id);

CREATE INDEX IF NOT EXISTS idx_learn_assignment_grades_graded_at
    ON public.learn_assignment_grades(graded_at);


CREATE INDEX IF NOT EXISTS idx_learn_learning_events_institution
    ON public.learn_learning_events(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_events_user
    ON public.learn_learning_events(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_events_course
    ON public.learn_learning_events(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_events_lesson
    ON public.learn_learning_events(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_events_type
    ON public.learn_learning_events(event_type);

CREATE INDEX IF NOT EXISTS idx_learn_learning_events_occurred
    ON public.learn_learning_events(occurred_at);


CREATE INDEX IF NOT EXISTS idx_learn_learning_goals_institution
    ON public.learn_learning_goals(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_goals_user
    ON public.learn_learning_goals(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_goals_status
    ON public.learn_learning_goals(status);

CREATE INDEX IF NOT EXISTS idx_learn_learning_goals_target_date
    ON public.learn_learning_goals(target_date);


CREATE INDEX IF NOT EXISTS idx_learn_achievements_institution
    ON public.learn_achievements(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_achievements_type
    ON public.learn_achievements(achievement_type);


CREATE INDEX IF NOT EXISTS idx_learn_user_achievements_institution
    ON public.learn_user_achievements(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_user_achievements_user
    ON public.learn_user_achievements(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_user_achievements_awarded
    ON public.learn_user_achievements(awarded_at);


CREATE INDEX IF NOT EXISTS idx_learn_learning_analytics_institution
    ON public.learn_learning_analytics(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_analytics_user
    ON public.learn_learning_analytics(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_analytics_course
    ON public.learn_learning_analytics(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_learning_analytics_period
    ON public.learn_learning_analytics(period_start, period_end);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_learn_assignments_updated_at
ON public.learn_assignments;

CREATE TRIGGER trg_learn_assignments_updated_at
BEFORE UPDATE ON public.learn_assignments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_assignment_submissions_updated_at
ON public.learn_assignment_submissions;

CREATE TRIGGER trg_learn_assignment_submissions_updated_at
BEFORE UPDATE ON public.learn_assignment_submissions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_assignment_grades_updated_at
ON public.learn_assignment_grades;

CREATE TRIGGER trg_learn_assignment_grades_updated_at
BEFORE UPDATE ON public.learn_assignment_grades
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_learning_goals_updated_at
ON public.learn_learning_goals;

CREATE TRIGGER trg_learn_learning_goals_updated_at
BEFORE UPDATE ON public.learn_learning_goals
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_achievements_updated_at
ON public.learn_achievements;

CREATE TRIGGER trg_learn_achievements_updated_at
BEFORE UPDATE ON public.learn_achievements
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_learning_analytics_updated_at
ON public.learn_learning_analytics;

CREATE TRIGGER trg_learn_learning_analytics_updated_at
BEFORE UPDATE ON public.learn_learning_analytics
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.learn_assignments
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_assignment_submissions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_assignment_submission_files
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_assignment_grades
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_learning_events
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_learning_goals
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_achievements
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_user_achievements
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_learning_analytics
    ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- IMPORTANT SECURITY NOTE
-- ============================================================
-- No authenticated policies are intentionally created here.
-- Access will be implemented centrally in the dedicated
-- ACADENCE security/RLS phase.
--
-- This prevents accidental "USING (true)" tenant leaks.
-- Backend/service-role operations can still manage these tables.
-- ============================================================


COMMIT;