/*
|--------------------------------------------------------------------------
| ACADENCE
|--------------------------------------------------------------------------
| Module: Library & Learning Resources
|
| Tables
| - libraries
| - library_resource_categories
| - library_resources
| - library_resource_authors
| - library_resource_files
| - library_resource_copies
| - library_borrowings
| - library_reservations
| - library_fines
| - library_resource_reviews
|--------------------------------------------------------------------------
*/

BEGIN;

-- =============================================================================
-- LIBRARIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.libraries (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    location TEXT,

    librarian_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_library_status
    CHECK(status IN ('active','inactive','archived'))

);

COMMENT ON TABLE public.libraries IS
'Institution libraries.';

-- =============================================================================
-- RESOURCE CATEGORIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resource_categories (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    parent_category_id UUID
        REFERENCES public.library_resource_categories(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.library_resource_categories IS
'Categories of learning resources.';

-- =============================================================================
-- LIBRARY RESOURCES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resources (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    library_id UUID NOT NULL
        REFERENCES public.libraries(id)
        ON DELETE CASCADE,

    category_id UUID
        REFERENCES public.library_resource_categories(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    subtitle TEXT,

    isbn TEXT,

    publisher TEXT,

    publication_year INTEGER,

    language TEXT,

    edition TEXT,

    resource_type TEXT NOT NULL,

    description TEXT,

    keywords TEXT[],

    ai_summary TEXT,

    status TEXT NOT NULL DEFAULT 'draft',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_resource_type
    CHECK(resource_type IN
    (
        'book',
        'ebook',
        'journal',
        'research',
        'video',
        'audio',
        'slides',
        'manual',
        'thesis',
        'magazine',
        'other'
    ))

);

COMMENT ON TABLE public.library_resources IS
'All physical and digital learning resources.';


-- =============================================================================
-- RESOURCE AUTHORS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resource_authors (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    resource_id UUID NOT NULL
        REFERENCES public.library_resources(id)
        ON DELETE CASCADE,

    author_name TEXT NOT NULL,

    author_order INTEGER NOT NULL DEFAULT 1,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.library_resource_authors IS
'Authors associated with learning resources.';

-- =============================================================================
-- RESOURCE FILES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resource_files (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    resource_id UUID NOT NULL
        REFERENCES public.library_resources(id)
        ON DELETE CASCADE,

    file_name TEXT NOT NULL,

    file_type TEXT NOT NULL,

    storage_path TEXT NOT NULL,

    file_size BIGINT,

    checksum TEXT,

    access_level TEXT NOT NULL DEFAULT 'authenticated',

    downloadable BOOLEAN NOT NULL DEFAULT TRUE,

    streamable BOOLEAN NOT NULL DEFAULT FALSE,

    max_downloads INTEGER,

    expires_at TIMESTAMPTZ,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_access_level
    CHECK (
        access_level IN
        (
            'public',
            'authenticated',
            'staff',
            'students',
            'restricted'
        )
    )

);

COMMENT ON TABLE public.library_resource_files IS
'Digital files attached to library resources.';

-- =============================================================================
-- RESOURCE COPIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resource_copies (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    resource_id UUID NOT NULL
        REFERENCES public.library_resources(id)
        ON DELETE CASCADE,

    barcode TEXT UNIQUE,

    qr_code TEXT UNIQUE,

    rfid_tag TEXT UNIQUE,

    shelf_code TEXT,

    rack_code TEXT,

    acquisition_date DATE,

    purchase_price NUMERIC(12,2),

    supplier TEXT,

    condition TEXT NOT NULL DEFAULT 'good',

    availability_status TEXT NOT NULL DEFAULT 'available',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_copy_condition
    CHECK (
        condition IN
        (
            'new',
            'excellent',
            'good',
            'fair',
            'poor',
            'damaged',
            'lost'
        )
    ),

    CONSTRAINT chk_copy_status
    CHECK (
        availability_status IN
        (
            'available',
            'reserved',
            'borrowed',
            'maintenance',
            'lost'
        )
    )

);

COMMENT ON TABLE public.library_resource_copies IS
'Individual physical copies of library resources.';

CREATE INDEX IF NOT EXISTS idx_library_resources_library
ON public.library_resources(library_id);

CREATE INDEX IF NOT EXISTS idx_library_resources_category
ON public.library_resources(category_id);

CREATE INDEX IF NOT EXISTS idx_library_resource_files_resource
ON public.library_resource_files(resource_id);

CREATE INDEX IF NOT EXISTS idx_library_resource_copies_resource
ON public.library_resource_copies(resource_id);

DROP TRIGGER IF EXISTS libraries_set_updated_at
ON public.libraries;

CREATE TRIGGER libraries_set_updated_at
BEFORE UPDATE
ON public.libraries
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS library_resource_categories_set_updated_at
ON public.library_resource_categories;

CREATE TRIGGER library_resource_categories_set_updated_at
BEFORE UPDATE
ON public.library_resource_categories
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS library_resources_set_updated_at
ON public.library_resources;

CREATE TRIGGER library_resources_set_updated_at
BEFORE UPDATE
ON public.library_resources
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS library_resource_copies_set_updated_at
ON public.library_resource_copies;

CREATE TRIGGER library_resource_copies_set_updated_at
BEFORE UPDATE
ON public.library_resource_copies
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- LIBRARY BORROWINGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_borrowings (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    library_copy_id UUID NOT NULL
        REFERENCES public.library_resource_copies(id)
        ON DELETE RESTRICT,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    borrowed_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    borrow_date DATE NOT NULL,

    due_date DATE NOT NULL,

    return_date DATE,

    renewal_count INTEGER NOT NULL DEFAULT 0,

    status TEXT NOT NULL DEFAULT 'borrowed',

    remarks TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_library_borrow_status
    CHECK (
        status IN (
            'borrowed',
            'returned',
            'overdue',
            'lost',
            'cancelled'
        )
    ),

    CONSTRAINT chk_library_borrower
    CHECK (
        student_id IS NOT NULL
        OR staff_id IS NOT NULL
    )

);

COMMENT ON TABLE public.library_borrowings IS
'Tracks borrowing transactions for library resources.';

-- =============================================================================
-- LIBRARY RESERVATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_reservations (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    resource_id UUID NOT NULL
        REFERENCES public.library_resources(id)
        ON DELETE CASCADE,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    queue_position INTEGER NOT NULL,

    reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    fulfilled_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'pending',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_library_reservation_status
    CHECK (
        status IN (
            'pending',
            'fulfilled',
            'expired',
            'cancelled'
        )
    ),

    CONSTRAINT chk_library_reservation_user
    CHECK (
        student_id IS NOT NULL
        OR staff_id IS NOT NULL
    )

);

COMMENT ON TABLE public.library_reservations IS
'Reservation queue for library resources.';

-- =============================================================================
-- LIBRARY FINES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_fines (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    borrowing_id UUID NOT NULL
        REFERENCES public.library_borrowings(id)
        ON DELETE CASCADE,

    amount NUMERIC(12,2) NOT NULL,

    reason TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'unpaid',

    waived BOOLEAN NOT NULL DEFAULT FALSE,

    waived_reason TEXT,

    paid_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_library_fine_status
    CHECK (
        status IN (
            'unpaid',
            'paid',
            'waived',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.library_fines IS
'Stores fines generated from overdue, lost or damaged library items.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_library_borrowings_student
ON public.library_borrowings(student_id);

CREATE INDEX IF NOT EXISTS idx_library_borrowings_staff
ON public.library_borrowings(staff_id);

CREATE INDEX IF NOT EXISTS idx_library_borrowings_copy
ON public.library_borrowings(library_copy_id);

CREATE INDEX IF NOT EXISTS idx_library_borrowings_status
ON public.library_borrowings(status);

CREATE INDEX IF NOT EXISTS idx_library_reservations_resource
ON public.library_reservations(resource_id);

CREATE INDEX IF NOT EXISTS idx_library_reservations_queue
ON public.library_reservations(resource_id, queue_position);

CREATE INDEX IF NOT EXISTS idx_library_fines_borrowing
ON public.library_fines(borrowing_id);

CREATE INDEX IF NOT EXISTS idx_library_fines_status
ON public.library_fines(status);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS library_borrowings_set_updated_at
ON public.library_borrowings;

CREATE TRIGGER library_borrowings_set_updated_at
BEFORE UPDATE
ON public.library_borrowings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS library_reservations_set_updated_at
ON public.library_reservations;

CREATE TRIGGER library_reservations_set_updated_at
BEFORE UPDATE
ON public.library_reservations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS library_fines_set_updated_at
ON public.library_fines;

CREATE TRIGGER library_fines_set_updated_at
BEFORE UPDATE
ON public.library_fines
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- LIBRARY RESOURCE REVIEWS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.library_resource_reviews (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    resource_id UUID NOT NULL
        REFERENCES public.library_resources(id)
        ON DELETE CASCADE,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    rating INTEGER NOT NULL,

    review_title TEXT,

    review TEXT,

    is_approved BOOLEAN NOT NULL DEFAULT FALSE,

    approved_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    approved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_library_review_rating
        CHECK (rating BETWEEN 1 AND 5),

    CONSTRAINT chk_library_review_user
        CHECK (
            student_id IS NOT NULL
            OR staff_id IS NOT NULL
        )

);

COMMENT ON TABLE public.library_resource_reviews IS
'Reviews and ratings for library resources.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_libraries_institution
ON public.libraries(institution_id);

CREATE INDEX IF NOT EXISTS idx_library_categories_institution
ON public.library_resource_categories(institution_id);

CREATE INDEX IF NOT EXISTS idx_library_resources_institution
ON public.library_resources(institution_id);

CREATE INDEX IF NOT EXISTS idx_library_resources_status
ON public.library_resources(status);

CREATE INDEX IF NOT EXISTS idx_library_resource_copies_status
ON public.library_resource_copies(availability_status);

CREATE INDEX IF NOT EXISTS idx_library_reviews_resource
ON public.library_resource_reviews(resource_id);

CREATE INDEX IF NOT EXISTS idx_library_reviews_student
ON public.library_resource_reviews(student_id);

CREATE INDEX IF NOT EXISTS idx_library_reviews_staff
ON public.library_resource_reviews(staff_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS library_resource_reviews_set_updated_at
ON public.library_resource_reviews;

CREATE TRIGGER library_resource_reviews_set_updated_at
BEFORE UPDATE
ON public.library_resource_reviews
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- FUTURE NOTES
-- =============================================================================
--
-- This schema is designed to support:
--
-- • Physical books
-- • eBooks
-- • PDFs
-- • Journals
-- • Research papers
-- • Videos
-- • Audio books
-- • Theses
-- • Lecture notes
-- • AI-generated summaries
-- • Semantic search
-- • OCR
-- • RFID
-- • QR codes
-- • Barcode tracking
-- • Multiple libraries
-- • Multiple campuses
-- • Reservation queues
-- • Fine management
-- • Digital resource permissions
--
-- No schema redesign should be required for these capabilities.
--
-- =============================================================================

COMMIT;