/*
|--------------------------------------------------------------------------
| ACADENCE
|--------------------------------------------------------------------------
| Module: Transport Management
|
| Tables
| - transport_routes
| - transport_stops
| - transport_vehicles
| - transport_drivers
| - transport_assignments
| - transport_passengers
| - transport_trip_schedules
| - transport_trip_logs
| - transport_maintenance
| - transport_incidents
|--------------------------------------------------------------------------
*/

BEGIN;

-- =============================================================================
-- TRANSPORT ROUTES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_routes (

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

    start_location TEXT NOT NULL,

    end_location TEXT NOT NULL,

    estimated_distance_km NUMERIC(8,2),

    estimated_duration_minutes INTEGER,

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

COMMENT ON TABLE public.transport_routes IS
'Transport routes used by institution vehicles.';

-- =============================================================================
-- TRANSPORT STOPS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_stops (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    route_id UUID NOT NULL
        REFERENCES public.transport_routes(id)
        ON DELETE CASCADE,

    stop_name TEXT NOT NULL,

    stop_order INTEGER NOT NULL,

    latitude NUMERIC(10,7),

    longitude NUMERIC(10,7),

    pickup_time TIME,

    dropoff_time TIME,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);

COMMENT ON TABLE public.transport_stops IS
'Pickup and drop-off points for transport routes.';

-- =============================================================================
-- TRANSPORT VEHICLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_vehicles (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    registration_number TEXT NOT NULL UNIQUE,

    vehicle_type TEXT NOT NULL,

    manufacturer TEXT,

    model TEXT,

    manufacture_year INTEGER,

    seating_capacity INTEGER NOT NULL,

    fuel_type TEXT,

    color TEXT,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_vehicle_type
    CHECK (
        vehicle_type IN (
            'bus',
            'van',
            'car',
            'boat',
            'tricycle',
            'motorcycle',
            'other'
        )
    ),

    CONSTRAINT chk_vehicle_status
    CHECK (
        status IN (
            'active',
            'maintenance',
            'inactive',
            'retired'
        )
    )

);

COMMENT ON TABLE public.transport_vehicles IS
'Institution transport vehicles.';

-- =============================================================================
-- TRANSPORT DRIVERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_drivers (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    full_name TEXT NOT NULL,

    phone TEXT,

    email CITEXT,

    license_number TEXT NOT NULL,

    license_class TEXT,

    license_expiry_date DATE,

    years_of_experience INTEGER DEFAULT 0,

    emergency_contact_name TEXT,

    emergency_contact_phone TEXT,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_driver_status
    CHECK (
        status IN (
            'active',
            'inactive',
            'suspended',
            'retired'
        )
    )

);

COMMENT ON TABLE public.transport_drivers IS
'Drivers operating institution transport vehicles.';

-- =============================================================================
-- TRANSPORT ASSIGNMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_assignments (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    vehicle_id UUID NOT NULL
        REFERENCES public.transport_vehicles(id)
        ON DELETE CASCADE,

    driver_id UUID NOT NULL
        REFERENCES public.transport_drivers(id)
        ON DELETE CASCADE,

    route_id UUID NOT NULL
        REFERENCES public.transport_routes(id)
        ON DELETE CASCADE,

    effective_from DATE NOT NULL,

    effective_to DATE,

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

COMMENT ON TABLE public.transport_assignments IS
'Assigns drivers and vehicles to transport routes.';

-- =============================================================================
-- TRANSPORT PASSENGERS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_passengers (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assignment_id UUID NOT NULL
        REFERENCES public.transport_assignments(id)
        ON DELETE CASCADE,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    pickup_stop_id UUID
        REFERENCES public.transport_stops(id)
        ON DELETE SET NULL,

    dropoff_stop_id UUID
        REFERENCES public.transport_stops(id)
        ON DELETE SET NULL,

    seat_number TEXT,

    start_date DATE NOT NULL,

    end_date DATE,

    status TEXT NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_transport_passenger
    CHECK (
        student_id IS NOT NULL
        OR staff_id IS NOT NULL
    ),

    CONSTRAINT chk_transport_passenger_status
    CHECK (
        status IN (
            'active',
            'inactive',
            'suspended',
            'completed'
        )
    )

);

COMMENT ON TABLE public.transport_passengers IS
'Students and staff assigned to transport services.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_transport_drivers_institution
ON public.transport_drivers(institution_id);

CREATE INDEX IF NOT EXISTS idx_transport_assignments_vehicle
ON public.transport_assignments(vehicle_id);

CREATE INDEX IF NOT EXISTS idx_transport_assignments_driver
ON public.transport_assignments(driver_id);

CREATE INDEX IF NOT EXISTS idx_transport_assignments_route
ON public.transport_assignments(route_id);

CREATE INDEX IF NOT EXISTS idx_transport_passengers_assignment
ON public.transport_passengers(assignment_id);

CREATE INDEX IF NOT EXISTS idx_transport_passengers_student
ON public.transport_passengers(student_id);

CREATE INDEX IF NOT EXISTS idx_transport_passengers_staff
ON public.transport_passengers(staff_id);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS transport_drivers_set_updated_at
ON public.transport_drivers;

CREATE TRIGGER transport_drivers_set_updated_at
BEFORE UPDATE
ON public.transport_drivers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transport_assignments_set_updated_at
ON public.transport_assignments;

CREATE TRIGGER transport_assignments_set_updated_at
BEFORE UPDATE
ON public.transport_assignments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transport_passengers_set_updated_at
ON public.transport_passengers;

CREATE TRIGGER transport_passengers_set_updated_at
BEFORE UPDATE
ON public.transport_passengers
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- TRANSPORT TRIP SCHEDULES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_trip_schedules (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    assignment_id UUID NOT NULL
        REFERENCES public.transport_assignments(id)
        ON DELETE CASCADE,

    trip_name TEXT NOT NULL,

    trip_type TEXT NOT NULL DEFAULT 'pickup',

    departure_time TIME NOT NULL,

    expected_arrival_time TIME NOT NULL,

    operating_days INTEGER[] NOT NULL,

    effective_from DATE NOT NULL,

    effective_to DATE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_trip_type
    CHECK (
        trip_type IN (
            'pickup',
            'dropoff',
            'special',
            'field_trip',
            'shuttle'
        )
    )

);

COMMENT ON TABLE public.transport_trip_schedules IS
'Scheduled transport trips.';

-- =============================================================================
-- TRANSPORT TRIP LOGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_trip_logs (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    trip_schedule_id UUID NOT NULL
        REFERENCES public.transport_trip_schedules(id)
        ON DELETE CASCADE,

    trip_date DATE NOT NULL,

    actual_departure TIMESTAMPTZ,

    actual_arrival TIMESTAMPTZ,

    odometer_start INTEGER,

    odometer_end INTEGER,

    fuel_used_litres NUMERIC(8,2),

    trip_status TEXT NOT NULL DEFAULT 'scheduled',

    notes TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_trip_log_status
    CHECK (
        trip_status IN (
            'scheduled',
            'completed',
            'cancelled',
            'delayed',
            'breakdown'
        )
    )

);

COMMENT ON TABLE public.transport_trip_logs IS
'Operational logs for transport trips.';

-- =============================================================================
-- TRANSPORT MAINTENANCE
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_maintenance (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    vehicle_id UUID NOT NULL
        REFERENCES public.transport_vehicles(id)
        ON DELETE CASCADE,

    maintenance_type TEXT NOT NULL,

    description TEXT,

    maintenance_date DATE NOT NULL,

    next_due_date DATE,

    service_provider TEXT,

    cost NUMERIC(12,2),

    odometer_reading INTEGER,

    status TEXT NOT NULL DEFAULT 'completed',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_maintenance_status
    CHECK (
        status IN (
            'scheduled',
            'in_progress',
            'completed',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.transport_maintenance IS
'Vehicle maintenance history and schedules.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_transport_trip_schedules_assignment
ON public.transport_trip_schedules(assignment_id);

CREATE INDEX IF NOT EXISTS idx_transport_trip_logs_schedule
ON public.transport_trip_logs(trip_schedule_id);

CREATE INDEX IF NOT EXISTS idx_transport_trip_logs_date
ON public.transport_trip_logs(trip_date);

CREATE INDEX IF NOT EXISTS idx_transport_maintenance_vehicle
ON public.transport_maintenance(vehicle_id);

CREATE INDEX IF NOT EXISTS idx_transport_maintenance_date
ON public.transport_maintenance(maintenance_date);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS transport_trip_schedules_set_updated_at
ON public.transport_trip_schedules;

CREATE TRIGGER transport_trip_schedules_set_updated_at
BEFORE UPDATE
ON public.transport_trip_schedules
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transport_trip_logs_set_updated_at
ON public.transport_trip_logs;

CREATE TRIGGER transport_trip_logs_set_updated_at
BEFORE UPDATE
ON public.transport_trip_logs
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS transport_maintenance_set_updated_at
ON public.transport_maintenance;

CREATE TRIGGER transport_maintenance_set_updated_at
BEFORE UPDATE
ON public.transport_maintenance
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- TRANSPORT INCIDENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.transport_incidents (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    vehicle_id UUID
        REFERENCES public.transport_vehicles(id)
        ON DELETE SET NULL,

    driver_id UUID
        REFERENCES public.transport_drivers(id)
        ON DELETE SET NULL,

    trip_log_id UUID
        REFERENCES public.transport_trip_logs(id)
        ON DELETE SET NULL,

    incident_type TEXT NOT NULL,

    incident_date TIMESTAMPTZ NOT NULL,

    location TEXT,

    severity TEXT NOT NULL DEFAULT 'minor',

    description TEXT NOT NULL,

    action_taken TEXT,

    reported_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    resolved_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    resolved_at TIMESTAMPTZ,

    status TEXT NOT NULL DEFAULT 'open',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_transport_incident_severity
    CHECK (
        severity IN (
            'minor',
            'moderate',
            'major',
            'critical'
        )
    ),

    CONSTRAINT chk_transport_incident_status
    CHECK (
        status IN (
            'open',
            'investigating',
            'resolved',
            'closed'
        )
    )

);

COMMENT ON TABLE public.transport_incidents IS
'Records accidents, breakdowns, emergencies and other transport-related incidents.';

-- =============================================================================
-- FINAL INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_transport_routes_institution
ON public.transport_routes(institution_id);

CREATE INDEX IF NOT EXISTS idx_transport_vehicles_institution
ON public.transport_vehicles(institution_id);

CREATE INDEX IF NOT EXISTS idx_transport_incidents_vehicle
ON public.transport_incidents(vehicle_id);

CREATE INDEX IF NOT EXISTS idx_transport_incidents_driver
ON public.transport_incidents(driver_id);

CREATE INDEX IF NOT EXISTS idx_transport_incidents_trip_log
ON public.transport_incidents(trip_log_id);

CREATE INDEX IF NOT EXISTS idx_transport_incidents_status
ON public.transport_incidents(status);

CREATE INDEX IF NOT EXISTS idx_transport_incidents_date
ON public.transport_incidents(incident_date);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS transport_incidents_set_updated_at
ON public.transport_incidents;

CREATE TRIGGER transport_incidents_set_updated_at
BEFORE UPDATE
ON public.transport_incidents
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- FUTURE CAPABILITIES
-- =============================================================================
--
-- This schema is designed to support:
--
-- • Student transport
-- • Staff transport
-- • Multi-campus transport
-- • School buses
-- • Vans
-- • Cars
-- • Boats
-- • Tricycles
-- • Third-party transport providers
-- • GPS integration
-- • Live vehicle tracking
-- • Driver management
-- • Seat allocation
-- • Route optimisation
-- • Fuel tracking
-- • Maintenance scheduling
-- • Incident reporting
-- • Parent notifications
-- • Mobile driver application
--
-- =============================================================================

COMMIT;