import {
  requireInstitutionAccess,
  requirePermission,
} from "../_shared/authorization.ts";

import { handleAcademicsRoute } from "./academics.ts";

import type { ApiContext } from "./router.ts";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type NestCapability = {
  id: string;
  name: string;
  description: string;
  category: string;
  ownership: string;
  status:
    | "available"
    | "integrated"
    | "integration_required"
    | "planned";
};

function json(
  data: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function success(
  data: unknown,
  status = 200,
): Response {
  return json(
    {
      success: true,
      data,
    },
    status,
  );
}

function failure(
  message: string,
  status: number,
  code: string,
): Response {
  return json(
    {
      success: false,
      error: {
        code,
        message,
      },
    },
    status,
  );
}

function normalizePath(pathname: string): string {
  const functionPrefix = "/functions/v1/api";

  let path = pathname.replace(/\/+$/, "");

  if (path === functionPrefix) {
    path = "/";
  } else if (path.startsWith(`${functionPrefix}/`)) {
    path = path.slice(functionPrefix.length);
  }

  if (path === "/v1") {
    path = "/api/v1";
  } else if (path.startsWith("/v1/")) {
    path = `/api${path}`;
  }

  return path || "/";
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    UUID_PATTERN.test(value);
}

function getInstitutionId(url: URL): string | null {
  const institutionId =
    url.searchParams.get("institution_id");

  return isUuid(institutionId)
    ? institutionId
    : null;
}

async function authorizeInstitution(
  userId: string,
  institutionId: string,
  permission: string,
): Promise<Response | null> {
  try {
    await requireInstitutionAccess(
      userId,
      institutionId,
    );

    await requirePermission(
      userId,
      institutionId,
      permission,
    );

    return null;
  } catch (error) {
    console.error(
      "[NEST API] Institution authorization failed:",
      {
        institutionId,
        permission,
        error: error instanceof Error
          ? error.message
          : String(error),
      },
    );

    return failure(
      "You are not authorized to perform this operation for this institution.",
      403,
      "FORBIDDEN",
    );
  }
}

/**
 * NEST CAPABILITY REGISTRY
 *
 * This describes the intended NEST product architecture.
 *
 * A capability is only marked available or integrated when
 * its underlying functionality is already provided by an
 * existing product or handler.
 *
 * Planned capabilities must not be presented as operational.
 */
const NEST_CAPABILITIES: NestCapability[] = [
  // -------------------------------------------------------
  // SHARED INSTITUTIONAL FOUNDATION
  // -------------------------------------------------------

  {
    id: "institution_management",
    name: "Institution Management",
    description:
      "Institution identity, institutional configuration and administration.",
    category: "institution",
    ownership: "academics",
    status: "available",
  },

  {
    id: "institution_workspaces",
    name: "Institution Workspaces",
    description:
      "Shared institutional workspace and membership context.",
    category: "institution",
    ownership: "shared_platform",
    status: "integrated",
  },

  {
    id: "academic_sessions",
    name: "Academic Sessions",
    description:
      "Institutional academic session management.",
    category: "academics",
    ownership: "academics",
    status: "integrated",
  },

  {
    id: "academic_terms",
    name: "Academic Terms",
    description:
      "Institutional academic term management.",
    category: "academics",
    ownership: "academics",
    status: "integrated",
  },

  {
    id: "academic_programmes",
    name: "Academic Programmes",
    description:
      "Institutional programme configuration and academic structure.",
    category: "academics",
    ownership: "academics",
    status: "integration_required",
  },

  {
    id: "academic_records",
    name: "Academic Records",
    description:
      "Authoritative student academic records.",
    category: "academics",
    ownership: "academics",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // VIRTUAL CAMPUS
  // -------------------------------------------------------

  {
    id: "virtual_campus",
    name: "Virtual Campus",
    description:
      "Institution-branded virtual campus experience.",
    category: "virtual_campus",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "virtual_departments",
    name: "Virtual Departments",
    description:
      "Virtual academic departments and departmental spaces.",
    category: "virtual_campus",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "virtual_events",
    name: "Virtual Campus Events",
    description:
      "Institutional virtual events, orientations and activities.",
    category: "virtual_campus",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "virtual_noticeboards",
    name: "Digital Noticeboards",
    description:
      "Institutional announcements and student noticeboards.",
    category: "virtual_campus",
    ownership: "connect",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // INTERNATIONAL STUDENT EXPERIENCE
  // -------------------------------------------------------

  {
    id: "international_onboarding",
    name: "International Onboarding",
    description:
      "International student onboarding and document submission.",
    category: "international",
    ownership: "nest",
    status: "integration_required",
  },

  {
    id: "international_admissions",
    name: "International Admissions",
    description:
      "International student application and admission workflows.",
    category: "international",
    ownership: "nest",
    status: "integration_required",
  },

  {
    id: "international_orientation",
    name: "Virtual Orientation",
    description:
      "Remote institutional orientation and student induction.",
    category: "international",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "timezone_intelligence",
    name: "Time Zone Intelligence",
    description:
      "Student-local scheduling and international time-zone conversion.",
    category: "international",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "international_support",
    name: "International Student Support",
    description:
      "International student assistance and support workflows.",
    category: "international",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "digital_student_identity",
    name: "Digital Student Identity",
    description:
      "Virtual student identity and institutional matriculation.",
    category: "international",
    ownership: "nest",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // STUDENT EXPERIENCE
  // -------------------------------------------------------

  {
    id: "student_dashboard",
    name: "Student Dashboard",
    description:
      "Unified student academic and virtual-campus dashboard.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "student_calendar",
    name: "Student Calendar",
    description:
      "Personal academic calendar, activities and deadlines.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "smart_timetable",
    name: "Smart Timetable",
    description:
      "Student timetable with local-time scheduling.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "student_communities",
    name: "Student Communities",
    description:
      "Student communities, clubs and discussion spaces.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "student_services",
    name: "Student Services",
    description:
      "Student support, complaints, appeals and service requests.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "academic_advising",
    name: "Academic Advising",
    description:
      "Academic advising appointments and intervention workflows.",
    category: "student_experience",
    ownership: "nest",
    status: "planned",
  },

  // -------------------------------------------------------
  // LEARNING INTEGRATION
  // -------------------------------------------------------

  {
    id: "virtual_classrooms",
    name: "Virtual Classrooms",
    description:
      "Course classrooms and online teaching experiences.",
    category: "learning",
    ownership: "learn",
    status: "integration_required",
  },

  {
    id: "live_lectures",
    name: "Live Lectures",
    description:
      "Live lecture participation and lecture access.",
    category: "learning",
    ownership: "learn",
    status: "integration_required",
  },

  {
    id: "recorded_lectures",
    name: "Recorded Lectures",
    description:
      "Access to recorded learning sessions.",
    category: "learning",
    ownership: "learn",
    status: "integration_required",
  },

  {
    id: "learning_materials",
    name: "Learning Materials",
    description:
      "Course materials, resources and learning content.",
    category: "learning",
    ownership: "learn",
    status: "integration_required",
  },

  {
    id: "learning_progress",
    name: "Learning Progress",
    description:
      "Course progress and learning activity information.",
    category: "learning",
    ownership: "learn",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // ATTENDANCE AND ASSESSMENT
  // -------------------------------------------------------

  {
    id: "remote_attendance",
    name: "Remote Attendance",
    description:
      "Remote attendance coordination and participation records.",
    category: "attendance",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "attendance_analytics",
    name: "Attendance Analytics",
    description:
      "Attendance history and institutional engagement reports.",
    category: "attendance",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "online_examinations",
    name: "Online Examinations",
    description:
      "Online examination and CBT access.",
    category: "assessment",
    ownership: "assess",
    status: "integration_required",
  },

  {
    id: "assessment_results",
    name: "Assessment Results",
    description:
      "Assessment outcomes and results.",
    category: "assessment",
    ownership: "assess",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // FINANCIAL SERVICES
  // -------------------------------------------------------

  {
    id: "student_fees",
    name: "Student Fees",
    description:
      "Institutional fee structures and student fee obligations.",
    category: "finance",
    ownership: "pay",
    status: "integration_required",
  },

  {
    id: "international_payments",
    name: "International Payments",
    description:
      "International student payment workflows and currency support.",
    category: "finance",
    ownership: "pay",
    status: "integration_required",
  },

  {
    id: "payment_history",
    name: "Payment History",
    description:
      "Student payment history and transaction information.",
    category: "finance",
    ownership: "pay",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // CREDENTIALS AND RECORDS
  // -------------------------------------------------------

  {
    id: "digital_credentials",
    name: "Digital Credentials",
    description:
      "Student credential access and verification.",
    category: "credentials",
    ownership: "verify",
    status: "integration_required",
  },

  {
    id: "transcripts",
    name: "Academic Transcripts",
    description:
      "Authoritative academic transcript access.",
    category: "records",
    ownership: "academics",
    status: "integration_required",
  },

  {
    id: "graduation_management",
    name: "Graduation Management",
    description:
      "Academic completion and graduation coordination.",
    category: "records",
    ownership: "academics",
    status: "integration_required",
  },

  // -------------------------------------------------------
  // STUDENT SUCCESS AND INTELLIGENCE
  // -------------------------------------------------------

  {
    id: "student_success",
    name: "Student Success Centre",
    description:
      "Unified student progress monitoring and support.",
    category: "intelligence",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "academic_interventions",
    name: "Academic Interventions",
    description:
      "Identification of students requiring academic support.",
    category: "intelligence",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "engagement_analytics",
    name: "Engagement Analytics",
    description:
      "Virtual campus engagement and participation insights.",
    category: "intelligence",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "institutional_analytics",
    name: "Institutional Analytics",
    description:
      "Institutional virtual-school operations and reporting.",
    category: "intelligence",
    ownership: "nest",
    status: "planned",
  },

  // -------------------------------------------------------
  // INSTITUTIONAL VIRTUAL OPERATIONS
  // -------------------------------------------------------

  {
    id: "virtual_campus_configuration",
    name: "Virtual Campus Configuration",
    description:
      "Institutional configuration of the virtual campus.",
    category: "institutional_operations",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "remote_programmes",
    name: "Remote Programme Configuration",
    description:
      "Institution-approved remote and hybrid programme settings.",
    category: "institutional_operations",
    ownership: "academics",
    status: "integration_required",
  },

  {
    id: "lecturer_scheduling",
    name: "Lecturer Scheduling",
    description:
      "Lecturer availability and virtual teaching coordination.",
    category: "institutional_operations",
    ownership: "nest",
    status: "planned",
  },

  {
    id: "institutional_support",
    name: "Institutional Support Management",
    description:
      "Institutional management of student service requests.",
    category: "institutional_operations",
    ownership: "nest",
    status: "planned",
  },
];

/**
 * GET /api/v1/nest/capabilities
 *
 * Returns the NEST capability registry.
 *
 * Requires:
 * - institution_id
 * - nest.read permission
 */
async function getCapabilities(
  userId: string,
  institutionId: string,
): Promise<Response> {
  const authorizationError = await authorizeInstitution(
    userId,
    institutionId,
    "nest.read",
  );

  if (authorizationError) {
    return authorizationError;
  }

  const availableCount = NEST_CAPABILITIES.filter(
    (item) => item.status === "available",
  ).length;

  const integratedCount = NEST_CAPABILITIES.filter(
    (item) => item.status === "integrated",
  ).length;

  const plannedCount = NEST_CAPABILITIES.filter(
    (item) => item.status === "planned",
  ).length;

  const integrationRequiredCount =
    NEST_CAPABILITIES.filter(
      (item) => item.status === "integration_required",
    ).length;

  return success({
    product: {
      id: "nest",
      name: "ARQLIQUE NEST",
      description:
        "A complete virtual-first institutional and student experience for international and remote students.",
      api_version: "v1",
    },

    institution_id: institutionId,

    architecture: {
      foundation: "academics",
      shared_institutional_identity: true,
      shared_workspace_model: true,
      shared_permissions: true,
      cross_product_integrations: true,
    },

    capabilities: NEST_CAPABILITIES,

    summary: {
      total: NEST_CAPABILITIES.length,
      available: availableCount,
      integrated: integratedCount,
      integration_required: integrationRequiredCount,
      planned: plannedCount,
    },
  });
}

/**
 * Delegates NEST academic operations to the existing
 * Academics API.
 *
 * This prevents NEST from maintaining duplicate academic
 * sessions and terms.
 *
 * Supported delegated routes:
 *
 * GET    /api/v1/nest/academics/sessions
 * POST   /api/v1/nest/academics/sessions
 * GET    /api/v1/nest/academics/sessions/:id
 * PATCH  /api/v1/nest/academics/sessions/:id
 *
 * GET    /api/v1/nest/academics/terms
 * POST   /api/v1/nest/academics/terms
 * GET    /api/v1/nest/academics/terms/:id
 * PATCH  /api/v1/nest/academics/terms/:id
 */
async function delegateAcademicsRoute(
  req: Request,
  user: ApiContext["user"],
  path: string,
): Promise<Response | null> {
  const academicPrefix = "/api/v1/nest/academics";

  if (
    path !== academicPrefix &&
    !path.startsWith(`${academicPrefix}/`)
  ) {
    return null;
  }

  const delegatedPath = path.replace(
    academicPrefix,
    "/api/v1/academics",
  );

  const originalUrl = new URL(req.url);

  const delegatedUrl = new URL(
    delegatedPath + originalUrl.search,
    originalUrl.origin,
  );

  let delegatedRequest: Request;

  try {
    delegatedRequest = new Request(
      delegatedUrl.toString(),
      req,
    );
  } catch (error) {
    console.error(
      "[NEST API] Could not prepare Academics delegation:",
      error,
    );

    return failure(
      "The academic operation could not be prepared.",
      500,
      "ACADEMICS_DELEGATION_ERROR",
    );
  }

  return await handleAcademicsRoute({
    req: delegatedRequest,
    user,
  });
}

/**
 * ARQLIQUE NEST API
 *
 * NEST extends the Academics institutional foundation.
 *
 * Academic sessions and terms are delegated to Academics.
 *
 * NEST-specific virtual campus and student services are
 * introduced through their own API domains and integrations.
 */
export async function handleNestRoute(
  context: ApiContext,
): Promise<Response | null> {
  const { req, user } = context;

  const method = req.method.toUpperCase();

  const url = new URL(req.url);

  const path = normalizePath(url.pathname);

  const nestPrefix = "/api/v1/nest";

  if (
    path !== nestPrefix &&
    !path.startsWith(`${nestPrefix}/`)
  ) {
    return null;
  }

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
    });
  }

  // -------------------------------------------------------
  // ACADEMICS API DELEGATION
  // -------------------------------------------------------

  if (
    path === `${nestPrefix}/academics` ||
    path.startsWith(`${nestPrefix}/academics/`)
  ) {
    return await delegateAcademicsRoute(
      req,
      user,
      path,
    );
  }

  // -------------------------------------------------------
  // NEST CAPABILITY REGISTRY
  // -------------------------------------------------------

  if (path === `${nestPrefix}/capabilities`) {
    if (method !== "GET") {
      return failure(
        "Only GET is supported for the NEST capabilities endpoint.",
        405,
        "METHOD_NOT_ALLOWED",
      );
    }

    const institutionId = getInstitutionId(url);

    if (!institutionId) {
      return failure(
        "A valid institution_id UUID is required.",
        400,
        "INVALID_INSTITUTION_ID",
      );
    }

    return await getCapabilities(
      user.id,
      institutionId,
    );
  }

  // -------------------------------------------------------
  // FUTURE NEST API DOMAINS
  //
  // These routes are reserved for implementation.
  // They must not pretend to provide functionality until
  // their database schemas and product integrations exist.
  // -------------------------------------------------------

  const reservedDomains = [
    "campus",
    "experience",
    "international",
    "orientation",
    "timetable",
    "attendance",
    "student-success",
    "student-services",
    "communities",
    "analytics",
    "students",
    "enrollments",
    "admissions",
    "applications",
    "lecturers",
    "graduation",
    "integrations",
  ];

  const firstSegment = path
    .slice(nestPrefix.length + 1)
    .split("/")[0];

  if (reservedDomains.includes(firstSegment)) {
    return failure(
      `The NEST ${firstSegment} service is not yet implemented.`,
      501,
      "SERVICE_NOT_IMPLEMENTED",
    );
  }

  return failure(
    "The requested NEST endpoint was not found.",
    404,
    "ROUTE_NOT_FOUND",
  );
}