/*
|--------------------------------------------------------------------------
| ACADENCE
|--------------------------------------------------------------------------
| Module: Hostel / Residence Management
|
| Tables
| - hostels
| - hostel_blocks
| - hostel_floors
| - hostel_rooms
| - hostel_beds
| - hostel_allocations
| - hostel_roommates
| - hostel_visitors
| - hostel_maintenance_requests
| - hostel_disciplinary_records
|--------------------------------------------------------------------------
*/

BEGIN;

-- =============================================================================
-- HOSTELS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostels (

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

    hostel_type TEXT NOT NULL,

    gender TEXT NOT NULL,

    capacity INTEGER NOT NULL DEFAULT 0,

    occupancy INTEGER NOT NULL DEFAULT 0,

    address TEXT,

    phone TEXT,

    email CITEXT,

    manager_staff_id UUID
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

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_hostel_type
    CHECK (
        hostel_type IN (
            'boarding',
            'residence',
            'hostel',
            'dormitory',
            'staff',
            'mixed'
        )
    ),

    CONSTRAINT chk_hostel_gender
    CHECK (
        gender IN (
            'male',
            'female',
            'mixed'
        )
    ),

    CONSTRAINT chk_hostel_status
    CHECK (
        status IN (
            'active',
            'inactive',
            'maintenance'
        )
    )

);

COMMENT ON TABLE public.hostels IS
'Residential facilities owned or managed by an institution.';

-- =============================================================================
-- HOSTEL BLOCKS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_blocks (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    hostel_id UUID NOT NULL
        REFERENCES public.hostels(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    number_of_floors INTEGER NOT NULL DEFAULT 1,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    UNIQUE(hostel_id, code)

);

COMMENT ON TABLE public.hostel_blocks IS
'Blocks or wings inside a hostel.';

-- =============================================================================
-- HOSTEL FLOORS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_floors (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    block_id UUID NOT NULL
        REFERENCES public.hostel_blocks(id)
        ON DELETE CASCADE,

    floor_number INTEGER NOT NULL,

    floor_name TEXT,

    description TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    UNIQUE(block_id, floor_number)

);

COMMENT ON TABLE public.hostel_floors IS
'Floors within hostel blocks.';
-- =============================================================================
-- HOSTEL ROOMS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_rooms (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    block_id UUID NOT NULL
        REFERENCES public.hostel_blocks(id)
        ON DELETE CASCADE,

    floor_id UUID
        REFERENCES public.hostel_floors(id)
        ON DELETE SET NULL,

    code TEXT NOT NULL,

    room_number TEXT NOT NULL,

    room_type TEXT NOT NULL,

    gender TEXT,

    capacity INTEGER NOT NULL,

    current_occupancy INTEGER NOT NULL DEFAULT 0,

    has_private_bathroom BOOLEAN NOT NULL DEFAULT FALSE,

    has_balcony BOOLEAN NOT NULL DEFAULT FALSE,

    is_accessible BOOLEAN NOT NULL DEFAULT FALSE,

    monthly_fee NUMERIC(12,2),

    status TEXT NOT NULL DEFAULT 'available',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_room_type
    CHECK (
        room_type IN (
            'single',
            'double',
            'triple',
            'quad',
            'suite',
            'family',
            'staff',
            'custom'
        )
    ),

    CONSTRAINT chk_room_gender
    CHECK (
        gender IS NULL
        OR gender IN (
            'male',
            'female',
            'mixed'
        )
    ),

    CONSTRAINT chk_room_status
    CHECK (
        status IN (
            'available',
            'full',
            'maintenance',
            'reserved',
            'inactive'
        )
    ),

    UNIQUE(block_id, room_number)

);

COMMENT ON TABLE public.hostel_rooms IS
'Rooms located within hostel blocks.';

-- =============================================================================
-- HOSTEL BEDS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_beds (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    room_id UUID NOT NULL
        REFERENCES public.hostel_rooms(id)
        ON DELETE CASCADE,

    bed_number TEXT NOT NULL,

    bed_label TEXT,

    bed_type TEXT NOT NULL DEFAULT 'standard',

    is_occupied BOOLEAN NOT NULL DEFAULT FALSE,

    status TEXT NOT NULL DEFAULT 'available',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_bed_type
    CHECK (
        bed_type IN (
            'standard',
            'bunk_lower',
            'bunk_upper',
            'accessible'
        )
    ),

    CONSTRAINT chk_bed_status
    CHECK (
        status IN (
            'available',
            'occupied',
            'reserved',
            'maintenance'
        )
    ),

    UNIQUE(room_id, bed_number)

);

COMMENT ON TABLE public.hostel_beds IS
'Individual beds within hostel rooms.';

-- =============================================================================
-- HOSTEL ALLOCATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_allocations (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    student_id UUID NOT NULL
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    bed_id UUID NOT NULL
        REFERENCES public.hostel_beds(id)
        ON DELETE RESTRICT,

    academic_session_id UUID
        REFERENCES public.academic_sessions(id)
        ON DELETE SET NULL,

    allocated_from DATE NOT NULL,

    allocated_to DATE,

    check_in_at TIMESTAMPTZ,

    check_out_at TIMESTAMPTZ,

    allocation_status TEXT NOT NULL DEFAULT 'active',

    remarks TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_allocation_status
    CHECK (
        allocation_status IN (
            'reserved',
            'active',
            'checked_out',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.hostel_allocations IS
'Bed-level hostel allocations for residents.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_hostel_rooms_block
ON public.hostel_rooms(block_id);

CREATE INDEX IF NOT EXISTS idx_hostel_rooms_floor
ON public.hostel_rooms(floor_id);

CREATE INDEX IF NOT EXISTS idx_hostel_beds_room
ON public.hostel_beds(room_id);

CREATE INDEX IF NOT EXISTS idx_hostel_allocations_student
ON public.hostel_allocations(student_id);

CREATE INDEX IF NOT EXISTS idx_hostel_allocations_bed
ON public.hostel_allocations(bed_id);

CREATE INDEX IF NOT EXISTS idx_hostel_allocations_session
ON public.hostel_allocations(academic_session_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS hostel_rooms_set_updated_at
ON public.hostel_rooms;

CREATE TRIGGER hostel_rooms_set_updated_at
BEFORE UPDATE
ON public.hostel_rooms
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS hostel_beds_set_updated_at
ON public.hostel_beds;

CREATE TRIGGER hostel_beds_set_updated_at
BEFORE UPDATE
ON public.hostel_beds
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS hostel_allocations_set_updated_at
ON public.hostel_allocations;

CREATE TRIGGER hostel_allocations_set_updated_at
BEFORE UPDATE
ON public.hostel_allocations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- HOSTEL ROOMMATES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_roommates (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    allocation_id UUID NOT NULL
        REFERENCES public.hostel_allocations(id)
        ON DELETE CASCADE,

    roommate_allocation_id UUID NOT NULL
        REFERENCES public.hostel_allocations(id)
        ON DELETE CASCADE,

    compatibility_score NUMERIC(5,2),

    notes TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_roommate_not_self
    CHECK (allocation_id <> roommate_allocation_id)

);

COMMENT ON TABLE public.hostel_roommates IS
'Stores roommate relationships and compatibility information.';

-- =============================================================================
-- HOSTEL VISITORS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_visitors (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    allocation_id UUID NOT NULL
        REFERENCES public.hostel_allocations(id)
        ON DELETE CASCADE,

    visitor_name TEXT NOT NULL,

    visitor_phone TEXT,

    visitor_email CITEXT,

    relationship_to_resident TEXT,

    identification_type TEXT,

    identification_number TEXT,

    check_in_at TIMESTAMPTZ NOT NULL,

    expected_check_out_at TIMESTAMPTZ,

    actual_check_out_at TIMESTAMPTZ,

    approved_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    status TEXT NOT NULL DEFAULT 'pending',

    remarks TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_hostel_visitor_status
    CHECK (
        status IN (
            'pending',
            'approved',
            'checked_in',
            'checked_out',
            'rejected'
        )
    )

);

COMMENT ON TABLE public.hostel_visitors IS
'Visitor management for hostel residents.';

-- =============================================================================
-- HOSTEL MAINTENANCE REQUESTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_maintenance_requests (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    room_id UUID
        REFERENCES public.hostel_rooms(id)
        ON DELETE SET NULL,

    bed_id UUID
        REFERENCES public.hostel_beds(id)
        ON DELETE SET NULL,

    reported_by_student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    assigned_to_staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    description TEXT NOT NULL,

    priority TEXT NOT NULL DEFAULT 'medium',

    status TEXT NOT NULL DEFAULT 'open',

    reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    resolution_notes TEXT,

    estimated_cost NUMERIC(12,2),

    actual_cost NUMERIC(12,2),

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_hostel_maintenance_priority
    CHECK (
        priority IN (
            'low',
            'medium',
            'high',
            'critical'
        )
    ),

    CONSTRAINT chk_hostel_maintenance_status
    CHECK (
        status IN (
            'open',
            'assigned',
            'in_progress',
            'completed',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.hostel_maintenance_requests IS
'Maintenance requests for hostel rooms, beds and facilities.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_hostel_roommates_allocation
ON public.hostel_roommates(allocation_id);

CREATE INDEX IF NOT EXISTS idx_hostel_roommates_roommate
ON public.hostel_roommates(roommate_allocation_id);

CREATE INDEX IF NOT EXISTS idx_hostel_visitors_allocation
ON public.hostel_visitors(allocation_id);

CREATE INDEX IF NOT EXISTS idx_hostel_visitors_status
ON public.hostel_visitors(status);

CREATE INDEX IF NOT EXISTS idx_hostel_maintenance_room
ON public.hostel_maintenance_requests(room_id);

CREATE INDEX IF NOT EXISTS idx_hostel_maintenance_bed
ON public.hostel_maintenance_requests(bed_id);

CREATE INDEX IF NOT EXISTS idx_hostel_maintenance_status
ON public.hostel_maintenance_requests(status);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS hostel_roommates_set_updated_at
ON public.hostel_roommates;

CREATE TRIGGER hostel_roommates_set_updated_at
BEFORE UPDATE
ON public.hostel_roommates
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS hostel_visitors_set_updated_at
ON public.hostel_visitors;

CREATE TRIGGER hostel_visitors_set_updated_at
BEFORE UPDATE
ON public.hostel_visitors
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS hostel_maintenance_requests_set_updated_at
ON public.hostel_maintenance_requests;

CREATE TRIGGER hostel_maintenance_requests_set_updated_at
BEFORE UPDATE
ON public.hostel_maintenance_requests
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- HOSTEL DISCIPLINARY RECORDS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hostel_disciplinary_records (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    allocation_id UUID NOT NULL
        REFERENCES public.hostel_allocations(id)
        ON DELETE CASCADE,

    reported_by_staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    incident_date TIMESTAMPTZ NOT NULL,

    offence_type TEXT NOT NULL,

    severity TEXT NOT NULL DEFAULT 'minor',

    description TEXT NOT NULL,

    action_taken TEXT,

    disciplinary_status TEXT NOT NULL DEFAULT 'open',

    resolved_at TIMESTAMPTZ,

    resolution_notes TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_hostel_disciplinary_severity
    CHECK (
        severity IN (
            'minor',
            'moderate',
            'major',
            'critical'
        )
    ),

    CONSTRAINT chk_hostel_disciplinary_status
    CHECK (
        disciplinary_status IN (
            'open',
            'under_review',
            'resolved',
            'closed'
        )
    )

);

COMMENT ON TABLE public.hostel_disciplinary_records IS
'Disciplinary incidents and actions involving hostel residents.';

-- =============================================================================
-- FINAL INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_hostels_institution
ON public.hostels(institution_id);

CREATE INDEX IF NOT EXISTS idx_hostels_campus
ON public.hostels(campus_id);

CREATE INDEX IF NOT EXISTS idx_hostel_blocks_hostel
ON public.hostel_blocks(hostel_id);

CREATE INDEX IF NOT EXISTS idx_hostel_floors_block
ON public.hostel_floors(block_id);

CREATE INDEX IF NOT EXISTS idx_hostel_rooms_status
ON public.hostel_rooms(status);

CREATE INDEX IF NOT EXISTS idx_hostel_beds_status
ON public.hostel_beds(status);

CREATE INDEX IF NOT EXISTS idx_hostel_allocations_status
ON public.hostel_allocations(allocation_status);

CREATE INDEX IF NOT EXISTS idx_hostel_allocations_dates
ON public.hostel_allocations(allocated_from, allocated_to);

CREATE INDEX IF NOT EXISTS idx_hostel_visitors_checkin
ON public.hostel_visitors(check_in_at);

CREATE INDEX IF NOT EXISTS idx_hostel_disciplinary_allocation
ON public.hostel_disciplinary_records(allocation_id);

CREATE INDEX IF NOT EXISTS idx_hostel_disciplinary_status
ON public.hostel_disciplinary_records(disciplinary_status);

CREATE INDEX IF NOT EXISTS idx_hostel_disciplinary_incident
ON public.hostel_disciplinary_records(incident_date);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS hostel_disciplinary_records_set_updated_at
ON public.hostel_disciplinary_records;

CREATE TRIGGER hostel_disciplinary_records_set_updated_at
BEFORE UPDATE
ON public.hostel_disciplinary_records
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- FUTURE CAPABILITIES
-- =============================================================================
--
-- This schema is designed to support:
--
-- • Universities
-- • Colleges
-- • Boarding secondary schools
-- • Private schools
-- • Training institutes
-- • Multi-campus accommodation
-- • Bed-level allocation
-- • Roommate management
-- • Waiting lists
-- • Visitor approval workflows
-- • QR-code check-in/check-out
-- • Digital room inspections
-- • Maintenance management
-- • Student discipline
-- • Occupancy analytics
-- • Resident history
-- • Automated hostel fee integration
-- • Parent notifications
-- • AI-powered room allocation
--
-- =============================================================================

COMMIT;