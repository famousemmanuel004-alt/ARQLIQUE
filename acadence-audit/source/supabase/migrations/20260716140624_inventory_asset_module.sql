/*
|--------------------------------------------------------------------------
| ACADENCE
|--------------------------------------------------------------------------
| Module: Inventory & Asset Management
|
| Tables
| - asset_categories
| - assets
| - asset_locations
| - asset_assignments
| - asset_maintenance
| - asset_disposals
| - warehouses
| - inventory_items
| - inventory_transactions
| - inventory_adjustments
|--------------------------------------------------------------------------
*/

BEGIN;

-- =============================================================================
-- ASSET CATEGORIES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.asset_categories (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    parent_category_id UUID
        REFERENCES public.asset_categories(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    depreciation_rate NUMERIC(5,2),

    useful_life_years INTEGER,

    requires_serial_number BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ

);

COMMENT ON TABLE public.asset_categories IS
'Categories for institutional assets.';

-- =============================================================================
-- ASSET LOCATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.asset_locations (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    learning_location_id UUID
        REFERENCES public.learning_locations(id)
        ON DELETE SET NULL,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    location_type TEXT NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_asset_location_type
    CHECK (
        location_type IN (
            'classroom',
            'office',
            'laboratory',
            'library',
            'hostel',
            'store',
            'workshop',
            'transport',
            'sports',
            'other'
        )
    ),

    UNIQUE(institution_id, code)

);

COMMENT ON TABLE public.asset_locations IS
'Physical locations where assets are stored or used.';

-- =============================================================================
-- ASSETS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.assets (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    asset_tag TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    category_id UUID NOT NULL
        REFERENCES public.asset_categories(id)
        ON DELETE RESTRICT,

    location_id UUID
        REFERENCES public.asset_locations(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    manufacturer TEXT,

    model TEXT,

    serial_number TEXT,

    barcode TEXT,

    qr_code TEXT,

    purchase_date DATE,

    purchase_cost NUMERIC(12,2),

    current_value NUMERIC(12,2),

    warranty_expiry DATE,

    condition TEXT NOT NULL DEFAULT 'good',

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

    CONSTRAINT chk_asset_condition
    CHECK (
        condition IN (
            'excellent',
            'good',
            'fair',
            'poor',
            'damaged'
        )
    ),

    CONSTRAINT chk_asset_status
    CHECK (
        status IN (
            'available',
            'assigned',
            'maintenance',
            'disposed',
            'lost'
        )
    )

);

COMMENT ON TABLE public.assets IS
'Institution-owned physical assets.';
-- =============================================================================
-- ASSET ASSIGNMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.asset_assignments (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    asset_id UUID NOT NULL
        REFERENCES public.assets(id)
        ON DELETE CASCADE,

    assigned_to_staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    assigned_to_student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    assigned_location_id UUID
        REFERENCES public.asset_locations(id)
        ON DELETE SET NULL,

    assigned_date DATE NOT NULL,

    expected_return_date DATE,

    actual_return_date DATE,

    assignment_status TEXT NOT NULL DEFAULT 'active',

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

    CONSTRAINT chk_asset_assignment_status
    CHECK (
        assignment_status IN (
            'active',
            'returned',
            'overdue',
            'cancelled'
        )
    ),

    CONSTRAINT chk_asset_assignment_owner
    CHECK (
        assigned_to_staff_id IS NOT NULL
        OR assigned_to_student_id IS NOT NULL
        OR assigned_location_id IS NOT NULL
    )

);

COMMENT ON TABLE public.asset_assignments IS
'Tracks assignment of assets to staff, students or locations.';

-- =============================================================================
-- ASSET MAINTENANCE
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.asset_maintenance (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    asset_id UUID NOT NULL
        REFERENCES public.assets(id)
        ON DELETE CASCADE,

    maintenance_type TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT,

    requested_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    assigned_to_staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    scheduled_date DATE,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    estimated_cost NUMERIC(12,2),

    actual_cost NUMERIC(12,2),

    vendor_name TEXT,

    status TEXT NOT NULL DEFAULT 'open',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_asset_maintenance_status
    CHECK (
        status IN (
            'open',
            'scheduled',
            'in_progress',
            'completed',
            'cancelled'
        )
    )

);

COMMENT ON TABLE public.asset_maintenance IS
'Preventive and corrective maintenance records for assets.';

-- =============================================================================
-- ASSET DISPOSALS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.asset_disposals (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    asset_id UUID NOT NULL
        REFERENCES public.assets(id)
        ON DELETE CASCADE,

    disposal_date DATE NOT NULL,

    disposal_method TEXT NOT NULL,

    disposal_reason TEXT,

    disposal_value NUMERIC(12,2),

    approved_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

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

    CONSTRAINT chk_disposal_method
    CHECK (
        disposal_method IN (
            'sale',
            'auction',
            'donation',
            'recycle',
            'scrapped',
            'transfer',
            'other'
        )
    )

);

COMMENT ON TABLE public.asset_disposals IS
'Tracks the retirement and disposal of institutional assets.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_asset_assignments_asset
ON public.asset_assignments(asset_id);

CREATE INDEX IF NOT EXISTS idx_asset_assignments_staff
ON public.asset_assignments(assigned_to_staff_id);

CREATE INDEX IF NOT EXISTS idx_asset_assignments_student
ON public.asset_assignments(assigned_to_student_id);

CREATE INDEX IF NOT EXISTS idx_asset_assignments_location
ON public.asset_assignments(assigned_location_id);

CREATE INDEX IF NOT EXISTS idx_asset_maintenance_asset
ON public.asset_maintenance(asset_id);

CREATE INDEX IF NOT EXISTS idx_asset_maintenance_status
ON public.asset_maintenance(status);

CREATE INDEX IF NOT EXISTS idx_asset_disposals_asset
ON public.asset_disposals(asset_id);

CREATE INDEX IF NOT EXISTS idx_asset_disposals_date
ON public.asset_disposals(disposal_date);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS asset_assignments_set_updated_at
ON public.asset_assignments;

CREATE TRIGGER asset_assignments_set_updated_at
BEFORE UPDATE
ON public.asset_assignments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS asset_maintenance_set_updated_at
ON public.asset_maintenance;

CREATE TRIGGER asset_maintenance_set_updated_at
BEFORE UPDATE
ON public.asset_maintenance
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS asset_disposals_set_updated_at
ON public.asset_disposals;

CREATE TRIGGER asset_disposals_set_updated_at
BEFORE UPDATE
ON public.asset_disposals
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- WAREHOUSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.warehouses (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    asset_location_id UUID
        REFERENCES public.asset_locations(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    warehouse_type TEXT NOT NULL DEFAULT 'main',

    manager_staff_id UUID
        REFERENCES public.staff(id)
        ON DELETE SET NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_warehouse_type
    CHECK (
        warehouse_type IN (
            'main',
            'department',
            'laboratory',
            'library',
            'maintenance',
            'sports',
            'ict',
            'hostel',
            'medical',
            'other'
        )
    )

);

COMMENT ON TABLE public.warehouses IS
'Physical warehouses and stores for inventory.';

-- =============================================================================
-- INVENTORY ITEMS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_items (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sku TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    warehouse_id UUID NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE CASCADE,

    asset_category_id UUID
        REFERENCES public.asset_categories(id)
        ON DELETE SET NULL,

    name TEXT NOT NULL,

    description TEXT,

    unit_of_measure TEXT NOT NULL DEFAULT 'unit',

    minimum_stock_level INTEGER NOT NULL DEFAULT 0,

    maximum_stock_level INTEGER,

    reorder_level INTEGER NOT NULL DEFAULT 0,

    quantity_on_hand INTEGER NOT NULL DEFAULT 0,

    quantity_reserved INTEGER NOT NULL DEFAULT 0,

    average_unit_cost NUMERIC(12,2),

    selling_price NUMERIC(12,2),

    barcode TEXT,

    qr_code TEXT,

    is_stock_item BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deleted_at TIMESTAMPTZ

);

COMMENT ON TABLE public.inventory_items IS
'Inventory and consumable items stored in warehouses.';

-- =============================================================================
-- INVENTORY TRANSACTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_transactions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    reference_number TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    warehouse_id UUID NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE CASCADE,

    inventory_item_id UUID NOT NULL
        REFERENCES public.inventory_items(id)
        ON DELETE CASCADE,

    transaction_type TEXT NOT NULL,

    quantity INTEGER NOT NULL,

    unit_cost NUMERIC(12,2),

    total_cost NUMERIC(12,2),

    balance_after INTEGER,

    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    reference_type TEXT,

    reference_id UUID,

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

    CONSTRAINT chk_inventory_transaction_type
    CHECK (
        transaction_type IN (
            'purchase',
            'issue',
            'return',
            'adjustment',
            'transfer',
            'opening_balance',
            'consumption',
            'production'
        )
    )

);

COMMENT ON TABLE public.inventory_transactions IS
'Complete stock movement history for inventory items.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_warehouses_institution
ON public.warehouses(institution_id);

CREATE INDEX IF NOT EXISTS idx_inventory_items_warehouse
ON public.inventory_items(warehouse_id);

CREATE INDEX IF NOT EXISTS idx_inventory_items_category
ON public.inventory_items(asset_category_id);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_item
ON public.inventory_transactions(inventory_item_id);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_warehouse
ON public.inventory_transactions(warehouse_id);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date
ON public.inventory_transactions(transaction_date);

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_type
ON public.inventory_transactions(transaction_type);

-- =============================================================================
-- UPDATED_AT TRIGGERS
-- =============================================================================

DROP TRIGGER IF EXISTS warehouses_set_updated_at
ON public.warehouses;

CREATE TRIGGER warehouses_set_updated_at
BEFORE UPDATE
ON public.warehouses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS inventory_items_set_updated_at
ON public.inventory_items;

CREATE TRIGGER inventory_items_set_updated_at
BEFORE UPDATE
ON public.inventory_items
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS inventory_transactions_set_updated_at
ON public.inventory_transactions;

CREATE TRIGGER inventory_transactions_set_updated_at
BEFORE UPDATE
ON public.inventory_transactions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
-- =============================================================================
-- INVENTORY ADJUSTMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.inventory_adjustments (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    adjustment_number TEXT NOT NULL UNIQUE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    warehouse_id UUID NOT NULL
        REFERENCES public.warehouses(id)
        ON DELETE CASCADE,

    inventory_item_id UUID NOT NULL
        REFERENCES public.inventory_items(id)
        ON DELETE CASCADE,

    adjustment_type TEXT NOT NULL,

    quantity_before INTEGER NOT NULL,

    quantity_after INTEGER NOT NULL,

    quantity_changed INTEGER NOT NULL,

    unit_cost NUMERIC(12,2),

    reason TEXT NOT NULL,

    approved_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    adjustment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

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

    CONSTRAINT chk_inventory_adjustment_type
    CHECK (
        adjustment_type IN (
            'increase',
            'decrease',
            'stock_count',
            'damage',
            'loss',
            'found',
            'correction'
        )
    )

);

COMMENT ON TABLE public.inventory_adjustments IS
'Manual inventory adjustments after stock counts, damages, losses, or corrections.';

-- =============================================================================
-- FINAL INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_assets_institution
ON public.assets(institution_id);

CREATE INDEX IF NOT EXISTS idx_assets_category
ON public.assets(category_id);

CREATE INDEX IF NOT EXISTS idx_assets_location
ON public.assets(location_id);

CREATE INDEX IF NOT EXISTS idx_assets_status
ON public.assets(status);

CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_item
ON public.inventory_adjustments(inventory_item_id);

CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_warehouse
ON public.inventory_adjustments(warehouse_id);

CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_date
ON public.inventory_adjustments(adjustment_date);

CREATE INDEX IF NOT EXISTS idx_inventory_adjustments_type
ON public.inventory_adjustments(adjustment_type);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS inventory_adjustments_set_updated_at
ON public.inventory_adjustments;

CREATE TRIGGER inventory_adjustments_set_updated_at
BEFORE UPDATE
ON public.inventory_adjustments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- FUTURE CAPABILITIES
-- =============================================================================
--
-- This module is intentionally designed to integrate with:
--
-- • Procurement
-- • Purchase Orders
-- • Purchase Requisitions
-- • Suppliers
-- • Goods Received Notes (GRN)
-- • Stock Transfers
-- • Finance
-- • Library
-- • Hostel
-- • Transport
-- • HR
-- • Maintenance
-- • Audit
-- • AI Forecasting
-- • Barcode & QR Code Scanning
-- • RFID Asset Tracking
-- • IoT-enabled Smart Assets
--
-- =============================================================================

COMMIT;