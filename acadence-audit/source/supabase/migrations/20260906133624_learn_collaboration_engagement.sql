BEGIN;

-- ============================================================
-- ACADENCE LEARN
-- COLLABORATION & ENGAGEMENT LAYER
-- ============================================================


-- ============================================================
-- 1. COURSE DISCUSSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_discussions (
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

    created_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    body TEXT NOT NULL,

    discussion_type TEXT NOT NULL DEFAULT 'general',

    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,

    is_locked BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_discussions_type_check
        CHECK (
            discussion_type IN (
                'general',
                'question',
                'announcement',
                'feedback',
                'study_group',
                'other'
            )
        )
);


-- ============================================================
-- 2. DISCUSSION COMMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_discussion_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    discussion_id UUID NOT NULL
        REFERENCES public.learn_discussions(id)
        ON DELETE CASCADE,

    parent_comment_id UUID
        REFERENCES public.learn_discussion_comments(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    body TEXT NOT NULL,

    is_answer BOOLEAN NOT NULL DEFAULT FALSE,

    is_edited BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 3. LEARNER NOTES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_learner_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    material_id UUID
        REFERENCES public.learn_materials(id)
        ON DELETE CASCADE,

    title TEXT,

    note TEXT NOT NULL,

    is_private BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_learner_notes_target_check
        CHECK (
            course_id IS NOT NULL
            OR lesson_id IS NOT NULL
            OR material_id IS NOT NULL
        )
);


-- ============================================================
-- 4. COURSE REVIEWS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    rating INTEGER NOT NULL,

    review TEXT,

    is_published BOOLEAN NOT NULL DEFAULT TRUE,

    is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_reviews_rating_check
        CHECK (
            rating BETWEEN 1 AND 5
        ),

    CONSTRAINT learn_course_reviews_unique
        UNIQUE (course_id, user_id)
);


-- ============================================================
-- 5. LEARN ANNOUNCEMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    created_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    body TEXT NOT NULL,

    priority TEXT NOT NULL DEFAULT 'normal',

    status TEXT NOT NULL DEFAULT 'draft',

    publish_at TIMESTAMPTZ,

    expires_at TIMESTAMPTZ,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_announcements_priority_check
        CHECK (
            priority IN (
                'low',
                'normal',
                'high',
                'urgent'
            )
        ),

    CONSTRAINT learn_announcements_status_check
        CHECK (
            status IN (
                'draft',
                'published',
                'archived'
            )
        ),

    CONSTRAINT learn_announcements_dates_check
        CHECK (
            expires_at IS NULL
            OR publish_at IS NULL
            OR expires_at > publish_at
        )
);


-- ============================================================
-- 6. ANNOUNCEMENT RECIPIENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_announcement_recipients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    announcement_id UUID NOT NULL
        REFERENCES public.learn_announcements(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    read_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_announcement_recipients_unique
        UNIQUE (announcement_id, user_id)
);


-- ============================================================
-- 7. COURSE FOLLOWERS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_followers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_followers_unique
        UNIQUE (course_id, user_id)
);


-- ============================================================
-- 8. DISCUSSION REACTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_discussion_reactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    discussion_id UUID
        REFERENCES public.learn_discussions(id)
        ON DELETE CASCADE,

    comment_id UUID
        REFERENCES public.learn_discussion_comments(id)
        ON DELETE CASCADE,

    reaction_type TEXT NOT NULL DEFAULT 'like',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_discussion_reactions_type_check
        CHECK (
            reaction_type IN (
                'like',
                'helpful',
                'love',
                'insightful',
                'question'
            )
        ),

    CONSTRAINT learn_discussion_reactions_target_check
        CHECK (
            discussion_id IS NOT NULL
            OR comment_id IS NOT NULL
        )
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_learn_discussions_institution
ON public.learn_discussions(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussions_course
ON public.learn_discussions(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussions_lesson
ON public.learn_discussions(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussions_created_by
ON public.learn_discussions(created_by);

CREATE INDEX IF NOT EXISTS idx_learn_discussion_comments_discussion
ON public.learn_discussion_comments(discussion_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussion_comments_user
ON public.learn_discussion_comments(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_learner_notes_institution
ON public.learn_learner_notes(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_learner_notes_user
ON public.learn_learner_notes(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_learner_notes_course
ON public.learn_learner_notes(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_reviews_course
ON public.learn_course_reviews(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_reviews_user
ON public.learn_course_reviews(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_announcements_institution
ON public.learn_announcements(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_announcements_course
ON public.learn_announcements(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_announcements_status
ON public.learn_announcements(status);

CREATE INDEX IF NOT EXISTS idx_learn_announcement_recipients_user
ON public.learn_announcement_recipients(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_followers_course
ON public.learn_course_followers(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_followers_user
ON public.learn_course_followers(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussion_reactions_discussion
ON public.learn_discussion_reactions(discussion_id);

CREATE INDEX IF NOT EXISTS idx_learn_discussion_reactions_comment
ON public.learn_discussion_reactions(comment_id);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_learn_discussions_updated_at
ON public.learn_discussions;

CREATE TRIGGER trg_learn_discussions_updated_at
BEFORE UPDATE ON public.learn_discussions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_discussion_comments_updated_at
ON public.learn_discussion_comments;

CREATE TRIGGER trg_learn_discussion_comments_updated_at
BEFORE UPDATE ON public.learn_discussion_comments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_learner_notes_updated_at
ON public.learn_learner_notes;

CREATE TRIGGER trg_learn_learner_notes_updated_at
BEFORE UPDATE ON public.learn_learner_notes
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_course_reviews_updated_at
ON public.learn_course_reviews;

CREATE TRIGGER trg_learn_course_reviews_updated_at
BEFORE UPDATE ON public.learn_course_reviews
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_announcements_updated_at
ON public.learn_announcements;

CREATE TRIGGER trg_learn_announcements_updated_at
BEFORE UPDATE ON public.learn_announcements
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.learn_discussions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_discussion_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_learner_notes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_reviews ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_announcements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_announcement_recipients ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_followers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_discussion_reactions ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- Tenant-aware policies will be implemented during the
-- dedicated ACADENCE security/RLS hardening phase.
--
-- No unrestricted authenticated policies are created here.
-- ============================================================


COMMIT;