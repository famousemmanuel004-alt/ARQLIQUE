# ACADENCE UI — Shared Infrastructure and Architecture

**Project:** ACADENCE
**Application:** `acadence-app`
**Frontend stack:** React, TypeScript, Vite
**Status:** Architecture baseline — implementation must be verified separately.

---

## 1. Product Vision

ACADENCE is a multi-tenant education and digital-services ecosystem serving schools, colleges, universities, educators, students, parents and other customers.

The frontend must support four core education portals:

1. Administrator Portal
2. Teacher Portal
3. Parent Portal
4. Pupil/Student Portal

The architecture must also support additional roles, institution types, products and subscription plans without requiring a complete frontend redesign.

## 2. Existing Technical Foundation

The project already uses:

* React and TypeScript
* Vite
* Supabase integration
* Lucide React for icons
* Motion for interface animations
* GSAP for advanced animations

Existing authentication and API integration files include:

* `src/lib/auth.ts`
* `src/lib/supabase.ts`
* `src/api/client.ts`

Existing main UI files include:

* `src/App.tsx`
* `src/App.css`
* `src/index.css`
* `src/main.tsx`

Preserve working integrations and existing project configuration.

Do not replace authentication, API clients, environment variables or backend integrations without inspecting their current implementation and confirming the change is necessary.

The presence of a dependency or file does not prove that its intended functionality has been implemented.

## 3. Shared Infrastructure Architecture

All portals must reuse a common foundation.

### 3.1 Design System

Create a consistent design system containing:

* Brand colours and semantic colour tokens
* Typography and font scales
* Spacing and sizing scales
* Borders, radii and shadows
* Layout breakpoints
* Focus indicators
* Light-theme workspace surfaces
* Standardized buttons, inputs and interactive states

Official ACADENCE visual identity:

* Deep navy branding
* Luminous blue-to-cyan gradients
* White and light workspace surfaces
* Restrained yellow accent
* Minimal geometric details
* Professional, modern SaaS appearance

Use the official logo assets from the project's `public` directory rather than permanently relying on hand-drawn logo substitutes.

Keep the initial interface light-themed.

### 3.2 Application Shell

Build reusable layout infrastructure:

* Application shell
* Responsive sidebar
* Top navigation bar
* Breadcrumbs
* Page headers
* Search interface
* Notification panel
* User account menu
* Institution switcher
* Product launcher
* Responsive mobile navigation
* Main content container

Portals should be able to customize navigation without duplicating the entire shell.

### 3.3 Authentication and Sessions

Integrate with the existing Supabase authentication implementation.

Shared responsibilities:

* Sign-in and sign-out
* Session restoration
* Authentication loading states
* Protected routes
* Password recovery flows where supported
* Session expiration handling
* Appropriate unauthorized and forbidden screens

Never store service-role secrets in frontend code.

Never treat a hidden navigation item or protected React route as a replacement for backend authorization.

### 3.4 Identity, Roles and Permissions

Support role-specific experiences for:

* Platform administrators
* Institution administrators
* Teachers
* Parents and guardians
* Pupils and students
* Additional authorized roles as the platform expands

Permissions must be enforced by the backend and database policies.

The frontend may use verified permissions to decide which screens and actions to display.

Do not assume that every user has one global role. A user's role and permissions may differ across institutions or workspaces.

### 3.5 Multi-Tenant Institution Context

Support authorized users who belong to multiple institutions.

Shared infrastructure must handle:

* Current institution context
* Institution switching
* Institution-specific navigation
* Tenant-aware API requests
* Institution-specific branding
* Institution-scoped records and filters
* Unauthorized institution access
* Safe context changes when switching institutions

Never trust a tenant or institution identifier supplied by the browser without server-side authorization.

### 3.6 Routing and Navigation

Introduce a maintainable routing structure as the application grows.

Responsibilities:

* Public routes
* Authentication routes
* Protected application routes
* Role-specific portal routes
* Institution-scoped routes
* Product routes
* Unauthorized and not-found pages
* Deep-link handling
* Redirects after authentication

Avoid placing all future portal screens and routing rules inside one oversized `App.tsx`.

Inspect existing routing and dependencies before introducing another routing solution.

### 3.7 Shared UI Components

Create reusable components for:

* Buttons
* Inputs and text areas
* Select menus
* Dialogs and confirmation modals
* Dropdown menus
* Tabs
* Badges and status labels
* Tooltips
* Cards
* Tables
* Pagination
* Search and filtering
* Date selection
* Avatar and profile displays
* Breadcrumbs
* Empty states
* Loading skeletons
* Error messages
* Toast notifications
* File upload interfaces

Components must support keyboard interaction and accessible labels where appropriate.

### 3.8 API and Data Access

Use the existing API client and Supabase integration wherever appropriate.

Shared responsibilities:

* Consistent request handling
* Authentication-aware requests
* Typed request and response data
* Error normalization
* Loading and retry states
* Pagination
* Filtering and sorting
* Data validation
* Request cancellation where appropriate

Do not scatter raw fetch requests and database queries throughout presentation components.

Keep business rules in the appropriate backend services rather than treating frontend logic as authoritative.

### 3.9 Data and State Management

Establish clear boundaries between:

* Authentication state
* Current institution context
* User interface state
* Server data
* Form state
* Product-specific state

Use the simplest suitable solution for each responsibility.

Avoid adding state-management libraries until existing project needs and dependencies have been inspected.

### 3.10 Forms and Validation

Shared form infrastructure should provide:

* Consistent field components
* Required-field indicators
* Client-side validation
* Server-error display
* Submission loading states
* Duplicate-submission prevention
* Accessible validation messages
* Clear success and failure feedback

The backend must independently validate and authorize sensitive operations.

### 3.11 Search, Tables and Reporting

Provide reusable infrastructure for:

* Search
* Filtering
* Sorting
* Pagination
* Bulk-selection interfaces
* Data tables
* Export actions where authorized
* Summary cards
* Charts and reporting layouts

Use server-side pagination and filtering for large datasets where appropriate.

Do not load an entire institution's records into the browser unnecessarily.

### 3.12 Notifications and Real-Time Updates

Provide reusable notification and feedback patterns.

Potential integrations include:

* In-app notifications
* Attendance updates
* Assignment notifications
* Grade publication
* Admissions updates
* Payment status
* Live-class status

Use existing backend capabilities where available.

Real-time subscriptions must be authorized and cleaned up when components unmount or contexts change.

### 3.13 File and Media Interfaces

Support reusable interfaces for:

* Profile images
* Institution logos
* Assignment submissions
* Learning resources
* Documents
* Other authorized attachments

Use secure storage policies and backend authorization.

Validate permitted file types and sizes. Do not expose private files through public URLs unintentionally.

### 3.14 Branding and White-Label Support

Support a shared branding configuration containing appropriate values such as:

* Institution name
* Institution logo
* Brand colours
* Optional theme settings
* Authorized product branding
* Institution-specific identity

Keep ACADENCE's product identity consistent while allowing authorized institutions and workspaces to apply their own branding.

ARCADE may eventually assist with logo analysis and theme recommendations, but branding changes must be explicitly accepted and safely applied.

Branding configuration must not allow arbitrary untrusted content to execute in the application.

### 3.15 Animation Infrastructure

Use Lucide React for consistent icons.

Use Motion for appropriate interface transitions, including:

* Dialogs
* Dropdowns
* Sidebar interactions
* Page transitions
* Expandable sections
* Small feedback animations

Use GSAP selectively for more complex animation sequences that genuinely benefit from it.

Animation must not interfere with navigation, form submission, accessibility or responsiveness.

Respect reduced-motion preferences.

Avoid running multiple animation systems on the same element without a clear reason.

### 3.16 Responsive Design

Support:

* Desktop workspaces
* Laptop screens
* Tablets
* Mobile browsers

Responsive layouts must prioritize the tasks relevant to each role.

Tables, navigation, forms and dashboards must remain usable on smaller screens.

### 3.17 Accessibility

Apply accessible design practices:

* Semantic HTML
* Keyboard navigation
* Visible focus indicators
* Accessible labels
* Appropriate contrast
* Dialog focus management
* Screen-reader-friendly feedback
* Reduced-motion support

Accessibility must be considered while components are built, not postponed until the end.

### 3.18 Error Handling and Observability

Create consistent handling for:

* Network failures
* Authentication failures
* Permission errors
* Validation errors
* Empty results
* Expired sessions
* Unexpected application errors

Avoid displaying secrets, private records or sensitive server details in error messages.

Use appropriate logging and monitoring infrastructure as the project matures.

### 3.19 Testing and Quality Assurance

The shared foundation must support:

* TypeScript checks
* Production builds
* Component testing
* Authentication-flow testing
* Permission and route testing
* Tenant-isolation testing
* Responsive UI checks
* Accessibility checks
* API error handling tests

A successful TypeScript check alone does not prove that a feature works correctly or is secure.

---

## 4. Core Portal Architecture

### Administrator Portal

Responsibilities may include:

* Institution overview
* Admissions
* Student records
* Teacher and staff management
* Classes and subjects
* Timetables
* Attendance
* Assessments and grades
* Fees and financial summaries
* Reports
* Institution settings
* User and permission management

Actual screens and actions depend on the institution's configuration and the signed-in user's permissions.

### Teacher Portal

Responsibilities may include:

* Teaching dashboard
* Assigned classes
* Class lists
* Attendance recording
* Assignments
* Assessments
* Grade entry
* Timetables
* Learning resources
* Student progress
* Authorized parent communication

### Parent Portal

Responsibilities may include:

* Linked children
* Attendance summaries
* Published grades and reports
* Assignments and deadlines
* Timetables
* School announcements
* Authorized fee information
* Relevant teacher communications

Parents must only access children and records to which they are legitimately linked and authorized.

### Pupil/Student Portal

Responsibilities may include:

* Personal dashboard
* Timetable
* Courses and learning resources
* Assignments
* Assessment schedules
* Published results
* Attendance records
* Announcements
* Authorized online learning experiences

Students must not receive access to other students' private records or unpublished information without authorization.

---

## 5. Wider ACADENCE Ecosystem

The shared infrastructure should be reusable by the wider ACADENCE ecosystem, including:

* Academics
* Learn
* Assess
* Verify
* ARCADE
* Trivia
* Studio
* Nest
* TEHRA
* Web Services
* Web Integration
* Commerce
* Integration Platform
* Data Intelligence
* Marketplace

These products have different responsibilities. Shared UI components must not merge their business logic or confuse their boundaries.

Reuse common authentication, layout, permissions, design tokens and API conventions where appropriate.

Product-specific screens should remain modular.

---

## 6. Proposed Frontend Structure

The following is a target structure, not a claim that these files already exist.

```text
src/
├── app/
│   ├── router.tsx
│   ├── providers.tsx
│   └── guards/
├── components/
│   ├── ui/
│   ├── layout/
│   ├── feedback/
│   ├── forms/
│   └── data-display/
├── features/
│   ├── authentication/
│   ├── institution-context/
│   ├── administration/
│   ├── teaching/
│   ├── parents/
│   └── students/
├── portals/
│   ├── admin/
│   ├── teacher/
│   ├── parent/
│   └── student/
├── hooks/
├── lib/
│   ├── auth.ts
│   ├── supabase.ts
│   ├── permissions/
│   └── theme/
├── api/
│   └── client.ts
├── styles/
│   ├── tokens.css
│   └── globals.css
├── App.tsx
├── App.css
├── index.css
└── main.tsx
```

Preserve existing files where practical. Introduce new folders incrementally and move code only when there is a clear benefit.

Do not create empty placeholder modules merely to make the folder tree look complete.

---

## 7. Implementation Order

Proceed in this order:

1. Record and verify the current frontend state.
2. Establish design tokens and shared visual conventions.
3. Complete the shared application shell.
4. Finalize reusable icon and interaction patterns.
5. Establish routing and authentication integration.
6. Establish institution context and permission-aware navigation.
7. Build the administrator portal.
8. Build the teacher portal using shared infrastructure.
9. Build the parent portal using shared infrastructure.
10. Build the pupil/student portal using shared infrastructure.
11. Connect each feature to verified backend APIs.
12. Add loading, error, empty and success states.
13. Validate tenant isolation, permissions, responsiveness and accessibility.
14. Extend the shared foundation to other ACADENCE products.

Do not proceed to a dependent stage while its required foundation is broken.

---

## 8. Development Rules

* Preserve completed work.
* Work in small, verifiable steps.
* Provide exact file paths and copy-ready code.
* Do not overwrite unrelated files.
* Inspect existing implementations before creating replacements.
* Avoid duplicate migrations, APIs, components and dependencies.
* Keep frontend and backend responsibilities separate.
* Do not expose service-role keys or private credentials.
* Never rely on frontend checks as the only security boundary.
* Run TypeScript checks after meaningful code changes.
* Verify production builds at suitable milestones.
* Clearly distinguish implemented features from planned features.

---

## 9. Current Progress Record

### Confirmed

* React, TypeScript and Vite frontend exists.
* `App.tsx` contains the initial dashboard.
* `App.css` has been replaced and saved.
* Lucide React is installed.
* Motion is installed.
* GSAP is installed.
* Lucide imports have been added to `App.tsx`.
* The TypeScript check previously completed without errors.

### In Progress

* Replacing the custom SVG icon system with Lucide React.
* Completing the initial dashboard foundation.

### Not Yet Confirmed Complete

* Production-ready shared component library.
* Centralized routing for all four portals.
* Complete role and permission integration.
* Reusable institution context.
* Production-ready branding/theme provider.
* Complete administrator, teacher, parent and student experiences.
* End-to-end testing of all portals.

Update this section as work is verified.

---

## 10. Guiding Principle

**Build the shared foundation once, then build each portal on top of it.**

The goal is a secure, maintainable, responsive and extensible ACADENCE frontend—not four disconnected dashboards.
