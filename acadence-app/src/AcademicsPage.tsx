import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { FormEvent, ReactNode } from "react";

import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Bus,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  GraduationCap,
  Hotel,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api/client";
import "./academics.css";

/* =========================================================
   TYPES
========================================================= */

type SessionStatus =
  | "upcoming"
  | "active"
  | "completed";

type WorkspaceSection =
  | "overview"
  | "profile"
  | "members"
  | "calendar"
  | "programmes"
  | "classes"
  | "facilities"
  | "boarding"
  | "transport"
  | "integrations";

type ActiveTab = "sessions" | "terms";

type ProductName = "learn" | "assess" | "web-integration";

interface AcademicSession {
  id: string;
  institution_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: SessionStatus;
  is_current: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

interface AcademicTerm {
  id: string;
  institution_id: string;
  academic_session_id: string;
  name: string;
  term_number: number;
  term_type: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  count?: number;
  error?: {
    code?: string;
    message?: string;
  };
}

interface SessionForm {
  name: string;
  start_date: string;
  end_date: string;
  status: SessionStatus;
  is_current: boolean;
  is_active: boolean;
}

interface TermForm {
  academic_session_id: string;
  name: string;
  term_number: string;
  term_type: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  is_active: boolean;
}

interface AcademicsPageProps {
  onExitWorkspace?: () => void;
  onOpenProduct?: (product: ProductName) => void;
}

/* =========================================================
   INITIAL VALUES
========================================================= */

const EMPTY_SESSION_FORM: SessionForm = {
  name: "",
  start_date: "",
  end_date: "",
  status: "upcoming",
  is_current: false,
  is_active: true,
};

const EMPTY_TERM_FORM: TermForm = {
  academic_session_id: "",
  name: "",
  term_number: "1",
  term_type: "term",
  start_date: "",
  end_date: "",
  is_current: false,
  is_active: true,
};

/* =========================================================
   HELPERS
========================================================= */

function readStoredValue(key: string): string {
  if (typeof window === "undefined") return "";

  const raw = window.sessionStorage.getItem(key);

  if (!raw) return "";

  try {
    const parsed: unknown = JSON.parse(raw);

    if (typeof parsed === "string") {
      return parsed;
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      const record = parsed as Record<string, unknown>;

      const value =
        record.id ??
        record.institution_id ??
        record.value ??
        record.role;

      return typeof value === "string"
        ? value
        : raw;
    }
  } catch {
    // Existing installations may store plain strings.
  }

  return raw;
}

function formatDate(value: string): string {
  if (!value) return "—";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Something went wrong. Please try again.";
}

function getResponseData<T>(
  response: ApiResponse<T>,
): T {
  if (!response || response.success !== true) {
    throw new Error(
      response?.error?.message ||
        "The request could not be completed.",
    );
  }

  return response.data;
}

function getInstitutionQuery(
  institutionId: string,
): string {
  return `?institution_id=${encodeURIComponent(
    institutionId,
  )}`;
}

function validateDateRange(
  start: string,
  end: string,
): string | null {
  if (!start || !end) {
    return "Please provide both start and end dates.";
  }

  if (start >= end) {
    return "The end date must be later than the start date.";
  }

  return null;
}

function getStatusLabel(status: string): string {
  return status.charAt(0).toUpperCase() +
    status.slice(1);
}

/* =========================================================
   INSTITUTION RESOLUTION
========================================================= */

async function resolveInstitution(): Promise<{
  institutionId: string | null;
  role: string;
}> {
  const storedInstitution = readStoredValue(
    "acadence-selected-institution",
  );

  const storedRole = readStoredValue(
    "acadence-selected-role",
  );

  if (storedInstitution) {
    return {
      institutionId: storedInstitution,
      role: storedRole,
    };
  }

  const {
    data: authData,
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    throw new Error(
      "Your session has expired. Please sign in again.",
    );
  }

  const {
    data: membership,
    error: membershipError,
  } = await supabase
    .from("user_roles")
    .select("institution_id, role")
    .eq("user_id", authData.user.id)
    .not("institution_id", "is", null)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    throw new Error(
      "Unable to resolve your institution membership.",
    );
  }

  return {
    institutionId:
      membership?.institution_id ?? null,
    role: membership?.role ?? "",
  };
}

/* =========================================================
   MAIN COMPONENT
========================================================= */

export default function AcademicsPage({
  onExitWorkspace,
  onOpenProduct,
}: AcademicsPageProps) {
  const [institutionId, setInstitutionId] =
    useState<string | null>(null);

  const [institutionName, setInstitutionName] =
    useState("Institution workspace");

  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("");

  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(false);

  const [mobileSidebarOpen, setMobileSidebarOpen] =
    useState(false);

  const [section, setSection] =
    useState<WorkspaceSection>("overview");

  const [sessions, setSessions] =
    useState<AcademicSession[]>([]);

  const [terms, setTerms] =
    useState<AcademicTerm[]>([]);

  const [activeTab, setActiveTab] =
    useState<ActiveTab>("sessions");

  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showSessionForm, setShowSessionForm] =
    useState(false);

  const [showTermForm, setShowTermForm] =
    useState(false);

  const [editingSession, setEditingSession] =
    useState<AcademicSession | null>(null);

  const [editingTerm, setEditingTerm] =
    useState<AcademicTerm | null>(null);

  const [sessionForm, setSessionForm] =
    useState<SessionForm>({
      ...EMPTY_SESSION_FORM,
    });

  const [termForm, setTermForm] =
    useState<TermForm>({
      ...EMPTY_TERM_FORM,
    });

  const canManage = [
    "institution_admin",
    "admin",
    "super_admin",
  ].includes(userRole.toLowerCase());

  /* =======================================================
     LOAD ACADEMIC DATA
  ======================================================= */

  const loadAcademics = useCallback(
    async (currentInstitutionId: string) => {
      setLoading(true);
      setError("");

      try {
        const query = getInstitutionQuery(
          currentInstitutionId,
        );

        const [
          sessionResponse,
          termResponse,
        ] = await Promise.all([
          apiRequest<ApiResponse<AcademicSession[]>>(
            `/v1/academics/sessions${query}`,
          ),

          apiRequest<ApiResponse<AcademicTerm[]>>(
            `/v1/academics/terms${query}`,
          ),
        ]);

        const sessionData =
          getResponseData(sessionResponse);

        const termData =
          getResponseData(termResponse);

        setSessions(
          Array.isArray(sessionData)
            ? sessionData
            : [],
        );

        setTerms(
          Array.isArray(termData)
            ? termData
            : [],
        );
      } catch (err) {
        setError(getErrorMessage(err));
        setSessions([]);
        setTerms([]);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  /* =======================================================
     INITIALIZE WORKSPACE
  ======================================================= */

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      setLoading(true);
      setError("");

      try {
        const [
          resolved,
          authResult,
        ] = await Promise.all([
          resolveInstitution(),
          supabase.auth.getUser(),
        ]);

        if (!mounted) return;

        setUserEmail(
          authResult.data.user?.email ?? "",
        );

        setUserRole(
          resolved.role ||
            readStoredValue("acadence-selected-role"),
        );

        setInstitutionName(
          window.sessionStorage.getItem(
            "acadence-selected-institution-name",
          ) || "Institution workspace",
        );

        if (!resolved.institutionId) {
          setInstitutionId(null);
          setSessions([]);
          setTerms([]);

          setError(
            "No institution is selected. Return to the Institution Gateway and select an institution.",
          );

          setLoading(false);
          return;
        }

        setInstitutionId(resolved.institutionId);

        const query = getInstitutionQuery(
          resolved.institutionId,
        );

        const [
          sessionResponse,
          termResponse,
        ] = await Promise.all([
          apiRequest<ApiResponse<AcademicSession[]>>(
            `/v1/academics/sessions${query}`,
          ),

          apiRequest<ApiResponse<AcademicTerm[]>>(
            `/v1/academics/terms${query}`,
          ),
        ]);

        if (!mounted) return;

        setSessions(
          getResponseData(sessionResponse) ?? [],
        );

        setTerms(
          getResponseData(termResponse) ?? [],
        );
      } catch (err) {
        if (mounted) {
          setError(getErrorMessage(err));
          setSessions([]);
          setTerms([]);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      mounted = false;
    };
  }, []);

  /* =======================================================
     DERIVED DASHBOARD DATA
  ======================================================= */

  const activeSessions = useMemo(
    () =>
      sessions.filter(
        (session) => session.is_active,
      ).length,
    [sessions],
  );

  const upcomingSessions = useMemo(
    () =>
      sessions.filter(
        (session) => session.status === "upcoming",
      ).length,
    [sessions],
  );

  const completedSessions = useMemo(
    () =>
      sessions.filter(
        (session) => session.status === "completed",
      ).length,
    [sessions],
  );

  const currentSession = useMemo(
    () =>
      sessions.find(
        (session) => session.is_current,
      ),
    [sessions],
  );

  const currentTerm = useMemo(
    () =>
      terms.find(
        (term) => term.is_current,
      ),
    [terms],
  );

  const activeTerms = useMemo(
    () =>
      terms.filter(
        (term) => term.is_active,
      ).length,
    [terms],
  );

  const filteredSessions = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return sessions;

    return sessions.filter((session) =>
      [
        session.name,
        session.status,
        session.start_date,
        session.end_date,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(query),
      ),
    );
  }, [sessions, search]);

  const filteredTerms = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return terms;

    return terms.filter((term) => {
      const linkedSession = sessions.find(
        (item) =>
          item.id === term.academic_session_id,
      );

      return [
        term.name,
        term.term_type,
        String(term.term_number),
        linkedSession?.name ?? "",
        term.start_date,
        term.end_date,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(query),
      );
    });
  }, [terms, sessions, search]);

  const sessionStatusData = useMemo(
    () => [
      {
        label: "Active",
        value: sessions.filter(
          (item) => item.status === "active",
        ).length,
        className: "chart-active",
      },
      {
        label: "Upcoming",
        value: upcomingSessions,
        className: "chart-upcoming",
      },
      {
        label: "Completed",
        value: completedSessions,
        className: "chart-completed",
      },
    ],
    [sessions, upcomingSessions, completedSessions],
  );

  const maxSessionCount = Math.max(
    1,
    ...sessionStatusData.map((item) => item.value),
  );

  const termsBySession = useMemo(
    () =>
      sessions.map((session) => ({
        name: session.name,
        count: terms.filter(
          (term) =>
            term.academic_session_id === session.id,
        ).length,
      })),
    [sessions, terms],
  );

  const upcomingAcademicDates = useMemo(() => {
    const today = new Date()
      .toISOString()
      .slice(0, 10);

    const records = [
      ...sessions.map((item) => ({
        id: `session-${item.id}`,
        name: item.name,
        type: "Academic session",
        date: item.start_date,
      })),

      ...terms.map((item) => ({
        id: `term-${item.id}`,
        name: item.name,
        type: "Academic term",
        date: item.start_date,
      })),
    ];

    return records
      .filter((item) => item.date >= today)
      .sort((a, b) =>
        a.date.localeCompare(b.date),
      )
      .slice(0, 5);
  }, [sessions, terms]);

  const recentAcademicRecords = useMemo(() => {
    const records = [
      ...sessions.map((item) => ({
        id: `session-${item.id}`,
        name: item.name,
        type: "Session",
        date: item.created_at,
      })),

      ...terms.map((item) => ({
        id: `term-${item.id}`,
        name: item.name,
        type: "Term",
        date: item.created_at,
      })),
    ];

    return records
      .filter((item) => item.date)
      .sort((a, b) =>
        (b.date ?? "").localeCompare(a.date ?? ""),
      )
      .slice(0, 5);
  }, [sessions, terms]);

  /* =======================================================
     SESSION AND TERM FORMS
  ======================================================= */

  function openCreateSession() {
    setEditingSession(null);
    setSessionForm({ ...EMPTY_SESSION_FORM });
    setError("");
    setNotice("");
    setShowSessionForm(true);
  }

  function openEditSession(
    session: AcademicSession,
  ) {
    setEditingSession(session);

    setSessionForm({
      name: session.name,
      start_date: session.start_date,
      end_date: session.end_date,
      status: session.status,
      is_current: session.is_current,
      is_active: session.is_active,
    });

    setError("");
    setNotice("");
    setShowSessionForm(true);
  }

  function openCreateTerm() {
    setEditingTerm(null);

    setTermForm({
      ...EMPTY_TERM_FORM,
      academic_session_id:
        currentSession?.id ||
        sessions[0]?.id ||
        "",
    });

    setError("");
    setNotice("");
    setShowTermForm(true);
  }

  function openEditTerm(term: AcademicTerm) {
    setEditingTerm(term);

    setTermForm({
      academic_session_id:
        term.academic_session_id,
      name: term.name,
      term_number: String(term.term_number),
      term_type: term.term_type,
      start_date: term.start_date,
      end_date: term.end_date,
      is_current: term.is_current,
      is_active: term.is_active,
    });

    setError("");
    setNotice("");
    setShowTermForm(true);
  }

  async function handleSessionSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!institutionId || !canManage) {
      setError(
        "You do not have permission to manage academic sessions.",
      );
      return;
    }

    const dateError = validateDateRange(
      sessionForm.start_date,
      sessionForm.end_date,
    );

    if (dateError) {
      setError(dateError);
      return;
    }

    if (!sessionForm.name.trim()) {
      setError(
        "Please enter an academic session name.",
      );
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const query = getInstitutionQuery(
        institutionId,
      );

      const url = editingSession
        ? `/v1/academics/sessions/${encodeURIComponent(
            editingSession.id,
          )}${query}`
        : `/v1/academics/sessions${query}`;

      const response =
        await apiRequest<ApiResponse<AcademicSession>>(
          url,
          {
            method: editingSession
              ? "PATCH"
              : "POST",

            body: JSON.stringify({
              name: sessionForm.name.trim(),
              start_date: sessionForm.start_date,
              end_date: sessionForm.end_date,
              status: sessionForm.status,
              is_current: sessionForm.is_current,
              is_active: sessionForm.is_active,
            }),
          },
        );

      getResponseData(response);

      setShowSessionForm(false);
      setEditingSession(null);
      setSessionForm({ ...EMPTY_SESSION_FORM });

      setNotice(
        editingSession
          ? "Academic session updated successfully."
          : "Academic session created successfully.",
      );

      await loadAcademics(institutionId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleTermSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!institutionId || !canManage) {
      setError(
        "You do not have permission to manage academic terms.",
      );
      return;
    }

    const dateError = validateDateRange(
      termForm.start_date,
      termForm.end_date,
    );

    if (dateError) {
      setError(dateError);
      return;
    }

    if (!termForm.name.trim()) {
      setError("Please enter a term name.");
      return;
    }

    if (!termForm.academic_session_id) {
      setError(
        "Please select an academic session.",
      );
      return;
    }

    const termNumber = Number(
      termForm.term_number,
    );

    if (
      !Number.isSafeInteger(termNumber) ||
      termNumber <= 0 ||
      termNumber > 32767
    ) {
      setError(
        "Term number must be a positive whole number.",
      );
      return;
    }

    if (!termForm.term_type.trim()) {
      setError("Please enter a term type.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const query = getInstitutionQuery(
        institutionId,
      );

      const url = editingTerm
        ? `/v1/academics/terms/${encodeURIComponent(
            editingTerm.id,
          )}${query}`
        : `/v1/academics/terms${query}`;

      const response =
        await apiRequest<ApiResponse<AcademicTerm>>(
          url,
          {
            method: editingTerm
              ? "PATCH"
              : "POST",

            body: JSON.stringify({
              academic_session_id:
                termForm.academic_session_id,
              name: termForm.name.trim(),
              term_number: termNumber,
              term_type: termForm.term_type.trim(),
              start_date: termForm.start_date,
              end_date: termForm.end_date,
              is_current: termForm.is_current,
              is_active: termForm.is_active,
            }),
          },
        );

      getResponseData(response);

      setShowTermForm(false);
      setEditingTerm(null);
      setTermForm({ ...EMPTY_TERM_FORM });

      setNotice(
        editingTerm
          ? "Academic term updated successfully."
          : "Academic term created successfully.",
      );

      await loadAcademics(institutionId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function closeForms() {
    if (saving) return;

    setShowSessionForm(false);
    setShowTermForm(false);

    setEditingSession(null);
    setEditingTerm(null);
    setError("");
  }

  function navigateTo(
    destination: WorkspaceSection,
  ) {
    setSection(destination);
    setSearch("");
    setError("");
    setNotice("");
    setMobileSidebarOpen(false);
  }

  function exitWorkspace() {
    if (onExitWorkspace) {
      onExitWorkspace();
    } else {
      setNotice(
        "The Institution Gateway navigation has not yet been connected in App.tsx.",
      );
    }
  }

  /* =======================================================
     SECTION TITLES
  ======================================================= */

  const sectionTitles: Record<
    WorkspaceSection,
    string
  > = {
    overview: "Dashboard",
    profile: "Institution Profile",
    members: "Members & Roles",
    calendar: "Academic Calendar",
    programmes: "Programmes",
    classes: "Classes & Structures",
    facilities: "Facilities",
    boarding: "Boarding & Hostels",
    transport: "Transport",
    integrations: "Connected Ecosystem",
  };

  /* =======================================================
     PAGE
  ======================================================= */

  return (
    <main
      className={`academics-workspace ${
        sidebarCollapsed ? "is-collapsed" : ""
      } ${mobileSidebarOpen ? "mobile-nav-open" : ""}`}
    >
      {mobileSidebarOpen && (
        <button
          type="button"
          className="academics-mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR */}

      <aside className="academics-sidebar">
        <div className="academics-brand-row">
          <div className="academics-brand-mark">
            <GraduationCap size={23} />
          </div>

          {!sidebarCollapsed && (
            <div className="academics-brand-copy">
              <strong>ARQLIQUE</strong>
              <span>ACADEMICS</span>
            </div>
          )}

          <button
            type="button"
            className="academics-sidebar-toggle"
            onClick={() =>
              setSidebarCollapsed((value) => !value)
            }
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? (
              <Menu size={17} />
            ) : (
              <X size={16} />
            )}
          </button>
        </div>

        <div className="academics-sidebar-divider" />

        <nav
          className="academics-side-nav"
          aria-label="Institution dashboard navigation"
        >
          <SidebarGroup
            title="WORKSPACE"
            collapsed={sidebarCollapsed}
          >
            <SidebarItem
              icon={<LayoutDashboard size={18} />}
              label="Dashboard"
              active={section === "overview"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("overview")}
            />
          </SidebarGroup>

          <SidebarGroup
            title="INSTITUTION"
            collapsed={sidebarCollapsed}
          >
            <SidebarItem
              icon={<Building2 size={18} />}
              label="Institution profile"
              active={section === "profile"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("profile")}
            />

            <SidebarItem
              icon={<Users size={18} />}
              label="Members & roles"
              active={section === "members"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("members")}
            />
          </SidebarGroup>

          <SidebarGroup
            title="ACADEMIC MANAGEMENT"
            collapsed={sidebarCollapsed}
          >
            <SidebarItem
              icon={<CalendarDays size={18} />}
              label="Sessions & terms"
              active={section === "calendar"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("calendar")}
            />

            <SidebarItem
              icon={<BookOpen size={18} />}
              label="Programmes"
              active={section === "programmes"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("programmes")}
            />

            <SidebarItem
              icon={<GraduationCap size={18} />}
              label="Classes & structures"
              active={section === "classes"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("classes")}
            />
          </SidebarGroup>

          <SidebarGroup
            title="OPERATIONS"
            collapsed={sidebarCollapsed}
          >
            <SidebarItem
              icon={<Building2 size={18} />}
              label="Facilities"
              active={section === "facilities"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("facilities")}
            />

            <SidebarItem
              icon={<Hotel size={18} />}
              label="Boarding & hostels"
              active={section === "boarding"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("boarding")}
            />

            <SidebarItem
              icon={<Bus size={18} />}
              label="Transport"
              active={section === "transport"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("transport")}
            />
          </SidebarGroup>

          <SidebarGroup
            title="CONNECTED ECOSYSTEM"
            collapsed={sidebarCollapsed}
          >
            <SidebarItem
              icon={<Network size={18} />}
              label="Web Integration"
              active={section === "integrations"}
              collapsed={sidebarCollapsed}
              onClick={() => navigateTo("integrations")}
            />
          </SidebarGroup>
        </nav>

        <div className="academics-sidebar-spacer" />

        <div className="academics-security-card">
          <ShieldCheck size={17} />

          {!sidebarCollapsed && (
            <span>
              <strong>Institution-secure</strong>
              <small>Role-based access</small>
            </span>
          )}
        </div>

        <button
          type="button"
          className="academics-exit-button"
          onClick={exitWorkspace}
          title="Return to Institution Gateway"
        >
          <LogOut size={17} />

          {!sidebarCollapsed && (
            <span>Exit workspace</span>
          )}
        </button>

        <div className="academics-user-card">
          <span className="academics-user-avatar">
            {userEmail
              ? userEmail.charAt(0).toUpperCase()
              : "A"}
          </span>

          {!sidebarCollapsed && (
            <span className="academics-user-meta">
              <strong>
                {userEmail || "Signed-in account"}
              </strong>

              <small>
                {userRole
                  ? userRole.replace(/_/g, " ")
                  : "ARQLIQUE account"}
              </small>
            </span>
          )}
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <section className="academics-main">
        <header className="academics-topbar">
          <div className="academics-topbar-left">
            <button
              type="button"
              className="academics-mobile-menu"
              onClick={() =>
                setMobileSidebarOpen(true)
              }
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>

            <div className="academics-topbar-heading">
              <span className="academics-breadcrumb">
                ARQLIQUE
                <ChevronRight size={13} />
                ACADEMICS
                <ChevronRight size={13} />
                <strong>
                  {sectionTitles[section]}
                </strong>
              </span>

              <h1>{institutionName}</h1>
            </div>
          </div>

          <div className="academics-topbar-actions">
            {currentSession && (
              <span className="academics-current-session-chip">
                <CalendarDays size={14} />
                {currentSession.name}
              </span>
            )}

            <span className="academics-topbar-avatar">
              {userEmail
                ? userEmail.charAt(0).toUpperCase()
                : "A"}
            </span>
          </div>
        </header>

        <div className="academics-workspace-content">
          {error && (
            <div
              className="academics-alert academics-alert-error"
              role="alert"
            >
              <AlertCircle size={17} />

              <span>{error}</span>

              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {notice && (
            <div
              className="academics-alert academics-alert-success"
              role="status"
            >
              <CheckCircle2 size={17} />

              <span>{notice}</span>

              <button
                type="button"
                onClick={() => setNotice("")}
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* =================================================
              DASHBOARD OVERVIEW
          ================================================= */}

          {section === "overview" && (
            <>
              <section className="academics-welcome-banner">
                <div className="academics-welcome-content">
                  <span className="academics-eyebrow">
                    <ShieldCheck size={14} />
                    INSTITUTION ADMINISTRATION
                  </span>

                  <h2>
                    Welcome to your institution dashboard.
                  </h2>

                  <p>
                    Your central administrative workspace for
                    institutional management, academic governance
                    and connected school services.
                  </p>

                  <button
                    type="button"
                    className="academics-welcome-button"
                    onClick={() =>
                      navigateTo("calendar")
                    }
                  >
                    Manage academic calendar
                    <ArrowRight size={15} />
                  </button>
                </div>

                <div className="academics-welcome-art">
                  <Building2 size={57} />
                </div>
              </section>

              {/* STATISTICS */}

              <div className="academics-section-heading">
                <div>
                  <span className="academics-eyebrow">
                    INSTITUTION AT A GLANCE
                  </span>

                  <h2>Dashboard overview</h2>

                  <p>
                    A summary of your institution's configured
                    academic records.
                  </p>
                </div>

                <button
                  type="button"
                  className="academics-button academics-button-secondary"
                  onClick={() =>
                    institutionId &&
                    void loadAcademics(institutionId)
                  }
                  disabled={!institutionId || loading}
                >
                  <RefreshCw size={15} />
                  Refresh
                </button>
              </div>

              <section className="academics-stats-grid">
                <DashboardStat
                  icon={<CalendarDays size={20} />}
                  label="Academic sessions"
                  value={String(sessions.length)}
                  detail="Total configured sessions"
                  trend="Academic governance"
                  tone="teal"
                />

                <DashboardStat
                  icon={<Activity size={20} />}
                  label="Active sessions"
                  value={String(activeSessions)}
                  detail="Enabled academic sessions"
                  trend="Session status"
                  tone="blue"
                />

                <DashboardStat
                  icon={<BookOpen size={20} />}
                  label="Academic terms"
                  value={String(terms.length)}
                  detail={`${activeTerms} active terms`}
                  trend="Across all sessions"
                  tone="violet"
                />

                <DashboardStat
                  icon={<GraduationCap size={20} />}
                  label="Current session"
                  value={currentSession?.name || "Not set"}
                  detail={
                    currentSession
                      ? `${formatDate(
                          currentSession.start_date,
                        )} – ${formatDate(
                          currentSession.end_date,
                        )}`
                      : "Academic session not designated"
                  }
                  trend={
                    currentTerm
                      ? `Current term: ${currentTerm.name}`
                      : "No current term designated"
                  }
                  tone="gold"
                />
              </section>

              {/* CHARTS */}

              <div className="academics-dashboard-grid">
                <section className="academics-panel academics-chart-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        ACADEMIC PERFORMANCE STRUCTURE
                      </span>

                      <h3>Session distribution</h3>

                      <p>
                        Breakdown of configured sessions by status.
                      </p>
                    </div>

                    <span className="academics-panel-icon">
                      <Activity size={19} />
                    </span>
                  </div>

                  {loading ? (
                    <ChartLoading />
                  ) : sessions.length === 0 ? (
                    <EmptyChart
                      title="No academic sessions yet"
                      description="Create an academic session to populate this dashboard chart."
                    />
                  ) : (
                    <div className="academics-horizontal-chart">
                      {sessionStatusData.map((item) => {
                        const percentage =
                          sessions.length > 0
                            ? (item.value / sessions.length) * 100
                            : 0;

                        return (
                          <div
                            className="academics-chart-row"
                            key={item.label}
                          >
                            <div className="academics-chart-label">
                              <span>
                                <i className={item.className} />
                                {item.label}
                              </span>

                              <strong>{item.value}</strong>
                            </div>

                            <div className="academics-chart-track">
                              <span
                                className={item.className}
                                style={{
                                  width: `${percentage}%`,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}

                      <div className="academics-chart-footer">
                        <span>
                          Total academic sessions
                        </span>

                        <strong>{sessions.length}</strong>
                      </div>
                    </div>
                  )}
                </section>

                <section className="academics-panel academics-snapshot-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        CURRENT ACADEMIC PERIOD
                      </span>

                      <h3>Academic snapshot</h3>

                      <p>
                        Your institution's current academic configuration.
                      </p>
                    </div>

                    <span className="academics-panel-icon">
                      <CalendarDays size={19} />
                    </span>
                  </div>

                  <div className="academics-snapshot-item">
                    <span className="academics-snapshot-icon">
                      <GraduationCap size={17} />
                    </span>

                    <div>
                      <small>Current session</small>

                      <strong>
                        {currentSession?.name || "Not set"}
                      </strong>

                      <span>
                        {currentSession
                          ? `${formatDate(
                              currentSession.start_date,
                            )} – ${formatDate(
                              currentSession.end_date,
                            )}`
                          : "No current session designated"}
                      </span>
                    </div>
                  </div>

                  <div className="academics-snapshot-item">
                    <span className="academics-snapshot-icon">
                      <BookOpen size={17} />
                    </span>

                    <div>
                      <small>Current term</small>

                      <strong>
                        {currentTerm?.name || "Not set"}
                      </strong>

                      <span>
                        {currentTerm
                          ? `Term ${currentTerm.term_number}`
                          : "No current term designated"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="academics-link-button"
                    onClick={() =>
                      navigateTo("calendar")
                    }
                  >
                    Open academic calendar
                    <ArrowRight size={15} />
                  </button>
                </section>
              </div>

              {/* SECOND ROW */}

              <div className="academics-dashboard-grid academics-dashboard-grid-lower">
                <section className="academics-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        ACADEMIC STRUCTURE
                      </span>

                      <h3>Terms by academic session</h3>

                      <p>
                        Actual terms associated with each configured session.
                      </p>
                    </div>

                    <BookOpen size={20} />
                  </div>

                  {loading ? (
                    <ChartLoading />
                  ) : termsBySession.length === 0 ? (
                    <EmptyChart
                      title="No session records available"
                      description="Create an academic session and its terms to see this breakdown."
                    />
                  ) : (
                    <div className="academics-session-chart">
                      {termsBySession.map((item) => {
                        const maxTerms = Math.max(
                          1,
                          ...termsBySession.map(
                            (entry) => entry.count,
                          ),
                        );

                        return (
                          <div
                            className="academics-session-bar-row"
                            key={item.name}
                          >
                            <span title={item.name}>
                              {item.name}
                            </span>

                            <div className="academics-session-bar-track">
                              <i
                                style={{
                                  width: `${
                                    (item.count / maxTerms) * 100
                                  }%`,
                                }}
                              />
                            </div>

                            <strong>{item.count}</strong>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="academics-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        UPCOMING ACADEMIC DATES
                      </span>

                      <h3>Academic calendar</h3>

                      <p>
                        Upcoming session and term start dates.
                      </p>
                    </div>

                    <Clock3 size={20} />
                  </div>

                  {upcomingAcademicDates.length === 0 ? (
                    <EmptyChart
                      title="No upcoming academic dates"
                      description="Upcoming session and term dates will appear here when configured."
                    />
                  ) : (
                    <div className="academics-upcoming-list">
                      {upcomingAcademicDates.map((item) => (
                        <article
                          className="academics-upcoming-item"
                          key={item.id}
                        >
                          <span className="academics-upcoming-date">
                            {formatDate(item.date)}
                          </span>

                          <div>
                            <strong>{item.name}</strong>
                            <small>{item.type}</small>
                          </div>

                          <ChevronRight
                            size={15}
                            className="academics-muted-icon"
                          />
                        </article>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    className="academics-link-button"
                    onClick={() =>
                      navigateTo("calendar")
                    }
                  >
                    View full calendar
                    <ArrowRight size={15} />
                  </button>
                </section>
              </div>

              {/* RECENT RECORDS */}

              <section className="academics-panel academics-recent-panel">
                <div className="academics-panel-heading">
                  <div>
                    <span className="academics-eyebrow">
                      ACADEMIC RECORDS
                    </span>

                    <h3>Recently configured records</h3>

                    <p>
                      Records are ordered using their available creation timestamps.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="academics-link-button"
                    onClick={() =>
                      navigateTo("calendar")
                    }
                  >
                    Manage records
                    <ArrowRight size={15} />
                  </button>
                </div>

                {recentAcademicRecords.length === 0 ? (
                  <EmptyChart
                    title="No timestamped records available"
                    description="Academic records will appear here when creation timestamps are returned by the API."
                  />
                ) : (
                  <div className="academics-recent-list">
                    {recentAcademicRecords.map((record) => (
                      <article
                        className="academics-recent-item"
                        key={record.id}
                      >
                        <span className="academics-recent-icon">
                          {record.type === "Session" ? (
                            <CalendarDays size={17} />
                          ) : (
                            <BookOpen size={17} />
                          )}
                        </span>

                        <div>
                          <strong>{record.name}</strong>
                          <small>
                            Academic {record.type.toLowerCase()}
                          </small>
                        </div>

                        <time>
                          {record.date
                            ? formatDate(
                                record.date.slice(0, 10),
                              )
                            : ""}
                        </time>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* CONNECTED PRODUCTS */}

              <section className="academics-ecosystem-section">
                <div className="academics-section-heading">
                  <div>
                    <span className="academics-eyebrow">
                      ARQLIQUE ECOSYSTEM
                    </span>

                    <h2>Connected institutional products</h2>

                    <p>
                      Each product retains its own responsibilities
                      while using the institution's shared context.
                    </p>
                  </div>
                </div>

                <div className="academics-product-grid">
                  <ProductCard
                    icon={<BookOpen size={21} />}
                    title="ARQLIQUE Learn"
                    category="TEACHING & LEARNING"
                    description="Courses, lessons, learning materials, teaching spaces and learner progress."
                    accent="product-learn"
                    onOpen={
                      onOpenProduct
                        ? () => onOpenProduct("learn")
                        : undefined
                    }
                  />

                  <ProductCard
                    icon={<GraduationCap size={21} />}
                    title="ARQLIQUE Assess"
                    category="ASSESSMENT & EXAMINATIONS"
                    description="Assessment setup, examinations, question management, marking and results."
                    accent="product-assess"
                    onOpen={
                      onOpenProduct
                        ? () => onOpenProduct("assess")
                        : undefined
                    }
                  />

                  <ProductCard
                    icon={<Network size={21} />}
                    title="Web Integration"
                    category="CONNECTED SERVICES"
                    description="Approved application connections, service coordination and integration management."
                    accent="product-integration"
                    onOpen={
                      onOpenProduct
                        ? () =>
                            onOpenProduct("web-integration")
                        : undefined
                    }
                  />
                </div>

                <div className="academics-ecosystem-note">
                  <ShieldCheck size={18} />

                  <div>
                    <strong>
                      Coordinated through ACADENCE
                    </strong>

                    <p>
                      Cross-product operations should use the established
                      Integration Platform, shared institution context
                      and institution-scoped authorization. Learn and
                      Assess retain ownership of their own workflows.
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* =================================================
              ACADEMIC CALENDAR
          ================================================= */}

          {section === "calendar" && (
            <AcademicCalendar
              loading={loading}
              sessions={filteredSessions}
              terms={filteredTerms}
              allSessions={sessions}
              activeTab={activeTab}
              search={search}
              canManage={canManage}
              onTabChange={(tab) => {
                setActiveTab(tab);
                setSearch("");
              }}
              onSearch={setSearch}
              onRefresh={() =>
                institutionId &&
                void loadAcademics(institutionId)
              }
              onCreateSession={openCreateSession}
              onCreateTerm={openCreateTerm}
              onEditSession={openEditSession}
              onEditTerm={openEditTerm}
            />
          )}

          {/* =================================================
              OTHER INSTITUTION SECTIONS
          ================================================= */}

          {section === "profile" && (
            <WorkspacePlaceholder
              icon={<Palette size={25} />}
              eyebrow="INSTITUTION IDENTITY"
              title="Institution profile & branding"
              description="Manage the official institution profile, logo, colours, identity and portal branding. Profile editing and logo storage need their dedicated backend contracts before these controls can be activated."
            />
          )}

          {section === "members" && (
            <WorkspacePlaceholder
              icon={<Users size={25} />}
              eyebrow="INSTITUTION MEMBERSHIP"
              title="Members & institutional roles"
              description="Manage institutional membership, authorised staff, teachers, students, parents and assigned roles. Membership management requires its dedicated institution-scoped API endpoints and permission checks."
            />
          )}

          {section === "programmes" && (
            <WorkspacePlaceholder
              icon={<BookOpen size={25} />}
              eyebrow="ACADEMIC GOVERNANCE"
              title="Programmes"
              description="Configure institution-specific academic programmes and their administrative structures here. Programme management will use the institution's academic governance contracts."
            />
          )}

          {section === "classes" && (
            <WorkspacePlaceholder
              icon={<GraduationCap size={25} />}
              eyebrow="ACADEMIC STRUCTURES"
              title="Classes & academic structures"
              description="Manage the institution's approved class, level and academic group structures. These structures provide institutional context to Learn and Assess without duplicating their teaching or assessment workflows."
            />
          )}

          {section === "facilities" && (
            <WorkspacePlaceholder
              icon={<Building2 size={25} />}
              eyebrow="INSTITUTION OPERATIONS"
              title="Facilities management"
              description="Coordinate institution buildings, facilities, shared spaces and operational resources. Facility records require their dedicated backend connection."
            />
          )}

          {section === "boarding" && (
            <WorkspacePlaceholder
              icon={<Hotel size={25} />}
              eyebrow="STUDENT SERVICES"
              title="Boarding & hostels"
              description="Manage boarding arrangements, hostel structures, accommodation administration and institution-specific boarding services through their dedicated operational module."
            />
          )}

          {section === "transport" && (
            <WorkspacePlaceholder
              icon={<Bus size={25} />}
              eyebrow="INSTITUTION OPERATIONS"
              title="Transport management"
              description="Coordinate institution transport services, routes, vehicles and associated operational settings when the transport management backend is connected."
            />
          )}

          {section === "integrations" && (
            <section className="academics-integration-page">
              <div className="academics-section-heading">
                <div>
                  <span className="academics-eyebrow">
                    CONNECTED ECOSYSTEM
                  </span>

                  <h2>Institution integrations</h2>

                  <p>
                    Coordinate approved service connections
                    through ACADENCE.
                  </p>
                </div>
              </div>

              <div className="academics-product-grid">
                <ProductCard
                  icon={<BookOpen size={21} />}
                  title="ARQLIQUE Learn"
                  category="TEACHING & LEARNING"
                  description="Owns courses, lessons, materials, learning experiences and teaching workflows."
                  accent="product-learn"
                  onOpen={
                    onOpenProduct
                      ? () => onOpenProduct("learn")
                      : undefined
                  }
                />

                <ProductCard
                  icon={<GraduationCap size={21} />}
                  title="ARQLIQUE Assess"
                  category="ASSESSMENT"
                  description="Owns assessment management, examination workflows, marking and results."
                  accent="product-assess"
                  onOpen={
                    onOpenProduct
                      ? () => onOpenProduct("assess")
                      : undefined
                  }
                />

                <ProductCard
                  icon={<Network size={21} />}
                  title="Web Integration"
                  category="SERVICE CONNECTIONS"
                  description="Coordinates approved external and cross-product connections through the Integration Platform."
                  accent="product-integration"
                  onOpen={
                    onOpenProduct
                      ? () =>
                          onOpenProduct("web-integration")
                      : undefined
                  }
                />
              </div>

              <div className="academics-ecosystem-note">
                <Network size={19} />

                <div>
                  <strong>
                    One institutional context
                  </strong>

                  <p>
                    Institution identifiers, permissions and
                    approved connection context should be shared
                    through the established architecture.
                    Products must not bypass the Integration
                    Platform to perform direct cross-product CRUD.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </section>

      {/* SESSION MODAL */}

      {showSessionForm && (
        <Modal
          title={
            editingSession
              ? "Edit academic session"
              : "Create academic session"
          }
          subtitle="Configure the academic period and status."
          onClose={closeForms}
          saving={saving}
        >
          <form onSubmit={handleSessionSubmit}>
            <div className="academics-form-grid">
              <label className="academics-form-full">
                Session name

                <input
                  required
                  maxLength={150}
                  value={sessionForm.name}
                  placeholder="e.g. 2026/2027 Academic Session"
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      name: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Start date

                <input
                  type="date"
                  required
                  value={sessionForm.start_date}
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      start_date: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                End date

                <input
                  type="date"
                  required
                  min={
                    sessionForm.start_date || undefined
                  }
                  value={sessionForm.end_date}
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      end_date: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Status

                <select
                  value={sessionForm.status}
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      status: event.target
                        .value as SessionStatus,
                    }))
                  }
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                </select>
              </label>

              <label className="academics-checkbox">
                <input
                  type="checkbox"
                  checked={sessionForm.is_current}
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      is_current: event.target.checked,
                    }))
                  }
                />
                Set as current session
              </label>

              <label className="academics-checkbox">
                <input
                  type="checkbox"
                  checked={sessionForm.is_active}
                  onChange={(event) =>
                    setSessionForm((previous) => ({
                      ...previous,
                      is_active: event.target.checked,
                    }))
                  }
                />
                Active
              </label>
            </div>

            <div className="academics-modal-footer">
              <button
                type="button"
                className="academics-button academics-button-secondary"
                onClick={closeForms}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="academics-button academics-button-primary"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingSession
                    ? "Save changes"
                    : "Create session"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* TERM MODAL */}

      {showTermForm && (
        <Modal
          title={
            editingTerm
              ? "Edit academic term"
              : "Create academic term"
          }
          subtitle="Configure a term within an existing academic session."
          onClose={closeForms}
          saving={saving}
        >
          <form onSubmit={handleTermSubmit}>
            <div className="academics-form-grid">
              <label className="academics-form-full">
                Academic session

                <select
                  required
                  value={termForm.academic_session_id}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      academic_session_id:
                        event.target.value,
                    }))
                  }
                >
                  <option value="">
                    Select an academic session
                  </option>

                  {sessions.map((session) => (
                    <option
                      key={session.id}
                      value={session.id}
                    >
                      {session.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Term name

                <input
                  required
                  maxLength={150}
                  value={termForm.name}
                  placeholder="e.g. First Term"
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      name: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Term number

                <input
                  type="number"
                  required
                  min={1}
                  max={32767}
                  step={1}
                  value={termForm.term_number}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      term_number: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="academics-form-full">
                Term type

                <input
                  required
                  value={termForm.term_type}
                  placeholder="e.g. term, semester, trimester"
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      term_type: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                Start date

                <input
                  type="date"
                  required
                  value={termForm.start_date}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      start_date: event.target.value,
                    }))
                  }
                />
              </label>

              <label>
                End date

                <input
                  type="date"
                  required
                  min={
                    termForm.start_date || undefined
                  }
                  value={termForm.end_date}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      end_date: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="academics-checkbox">
                <input
                  type="checkbox"
                  checked={termForm.is_current}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      is_current: event.target.checked,
                    }))
                  }
                />
                Set as current term
              </label>

              <label className="academics-checkbox">
                <input
                  type="checkbox"
                  checked={termForm.is_active}
                  onChange={(event) =>
                    setTermForm((previous) => ({
                      ...previous,
                      is_active: event.target.checked,
                    }))
                  }
                />
                Active
              </label>
            </div>

            <div className="academics-modal-footer">
              <button
                type="button"
                className="academics-button academics-button-secondary"
                onClick={closeForms}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="academics-button academics-button-primary"
                disabled={
                  saving || sessions.length === 0
                }
              >
                {saving
                  ? "Saving..."
                  : editingTerm
                    ? "Save changes"
                    : "Create term"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}

/* =========================================================
   REUSABLE SIDEBAR COMPONENTS
========================================================= */

function SidebarGroup({
  title,
  collapsed,
  children,
}: {
  title: string;
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div className="academics-sidebar-group">
      {!collapsed && (
        <span className="academics-nav-caption">
          {title}
        </span>
      )}

      {children}
    </div>
  );
}

function SidebarItem({
  icon,
  label,
  active,
  collapsed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`academics-side-link ${
        active ? "active" : ""
      }`}
      onClick={onClick}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
    >
      {icon}

      {!collapsed && <span>{label}</span>}

      {!collapsed && (
        <ChevronRight
          className="academics-side-chevron"
          size={14}
        />
      )}
    </button>
  );
}

/* =========================================================
   DASHBOARD STAT CARD
========================================================= */

function DashboardStat({
  icon,
  label,
  value,
  detail,
  trend,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  trend: string;
  tone: string;
}) {
  return (
    <article className="academics-stat-card">
      <div className="academics-stat-top">
        <span className={`academics-stat-icon ${tone}`}>
          {icon}
        </span>

        <span className="academics-stat-trend">
          <ArrowUpRight size={13} />
          {trend}
        </span>
      </div>

      <span className="academics-stat-label">
        {label}
      </span>

      <strong title={value}>{value}</strong>

      <small>{detail}</small>
    </article>
  );
}

/* =========================================================
   CHART HELPERS
========================================================= */

function EmptyChart({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="academics-chart-empty">
      <span>
        <Activity size={22} />
      </span>

      <strong>{title}</strong>

      <p>{description}</p>
    </div>
  );
}

function ChartLoading() {
  return (
    <div className="academics-chart-loading">
      <span className="academics-spinner" />
      <small>Loading dashboard data...</small>
    </div>
  );
}

/* =========================================================
   PRODUCT CARD
========================================================= */

function ProductCard({
  icon,
  title,
  category,
  description,
  accent,
  onOpen,
}: {
  icon: ReactNode;
  title: string;
  category: string;
  description: string;
  accent: string;
  onOpen?: () => void;
}) {
  return (
    <article className="academics-product-card">
      <div className={`academics-product-icon ${accent}`}>
        {icon}
      </div>

      <span>{category}</span>

      <h3>{title}</h3>

      <p>{description}</p>

      {onOpen ? (
        <button
          type="button"
          className="academics-link-button"
          onClick={onOpen}
        >
          Open product
          <ArrowRight size={15} />
        </button>
      ) : (
        <small className="academics-product-note">
          Product connection managed separately
        </small>
      )}
    </article>
  );
}

/* =========================================================
   ACADEMIC CALENDAR
========================================================= */

function AcademicCalendar({
  loading,
  sessions,
  terms,
  allSessions,
  activeTab,
  search,
  canManage,
  onTabChange,
  onSearch,
  onRefresh,
  onCreateSession,
  onCreateTerm,
  onEditSession,
  onEditTerm,
}: {
  loading: boolean;
  sessions: AcademicSession[];
  terms: AcademicTerm[];
  allSessions: AcademicSession[];
  activeTab: ActiveTab;
  search: string;
  canManage: boolean;
  onTabChange: (tab: ActiveTab) => void;
  onSearch: (value: string) => void;
  onRefresh: () => void;
  onCreateSession: () => void;
  onCreateTerm: () => void;
  onEditSession: (session: AcademicSession) => void;
  onEditTerm: (term: AcademicTerm) => void;
}) {
  return (
    <>
      <div className="academics-section-heading">
        <div>
          <span className="academics-eyebrow">
            ACADEMIC GOVERNANCE
          </span>

          <h2>Academic sessions & terms</h2>

          <p>
            Define the academic calendar used across this institution.
          </p>
        </div>

        <button
          type="button"
          className="academics-button academics-button-secondary"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw size={15} />
          Refresh records
        </button>
      </div>

      <section className="academics-calendar-panel">
        <div className="academics-toolbar">
          <div className="academics-tabs">
            <button
              type="button"
              className={
                activeTab === "sessions" ? "active" : ""
              }
              onClick={() =>
                onTabChange("sessions")
              }
            >
              Sessions
              <span>{allSessions.length}</span>
            </button>

            <button
              type="button"
              className={
                activeTab === "terms" ? "active" : ""
              }
              onClick={() =>
                onTabChange("terms")
              }
            >
              Terms
              <span>
                {terms.length}
              </span>
            </button>
          </div>

          <div className="academics-toolbar-actions">
            <label className="academics-search">
              <Search size={16} />

              <input
                type="search"
                value={search}
                onChange={(event) =>
                  onSearch(event.target.value)
                }
                placeholder={
                  activeTab === "sessions"
                    ? "Search sessions..."
                    : "Search terms..."
                }
              />
            </label>

            {canManage && (
              <button
                type="button"
                className="academics-button academics-button-primary"
                disabled={
                  loading ||
                  (activeTab === "terms" &&
                    allSessions.length === 0)
                }
                onClick={
                  activeTab === "sessions"
                    ? onCreateSession
                    : onCreateTerm
                }
              >
                <Plus size={16} />

                Create{" "}
                {activeTab === "sessions"
                  ? "session"
                  : "term"}
              </button>
            )}
          </div>
        </div>

        {!canManage && (
          <div className="academics-permission-note">
            <ShieldCheck size={16} />
            Your current role does not show institution
            administration privileges. The API enforces
            the final permission check.
          </div>
        )}

        {loading ? (
          <ChartLoading />
        ) : activeTab === "sessions" ? (
          <div className="academics-table-scroll">
            <table className="academics-table">
              <thead>
                <tr>
                  <th>Academic session</th>
                  <th>Start date</th>
                  <th>End date</th>
                  <th>Status</th>
                  <th>Current</th>
                  <th>Active</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {sessions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="academics-empty"
                    >
                      No matching academic sessions found.
                    </td>
                  </tr>
                ) : (
                  sessions.map((session) => (
                    <tr key={session.id}>
                      <td>
                        <strong>{session.name}</strong>
                      </td>

                      <td>
                        {formatDate(session.start_date)}
                      </td>

                      <td>
                        {formatDate(session.end_date)}
                      </td>

                      <td>
                        <span
                          className={`academics-status status-${session.status}`}
                        >
                          {getStatusLabel(session.status)}
                        </span>
                      </td>

                      <td>
                        {session.is_current
                          ? "Current"
                          : "—"}
                      </td>

                      <td>
                        {session.is_active
                          ? "Active"
                          : "Inactive"}
                      </td>

                      <td>
                        {canManage ? (
                          <button
                            type="button"
                            className="academics-action-button"
                            onClick={() =>
                              onEditSession(session)
                            }
                          >
                            Edit
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="academics-table-scroll">
            <table className="academics-table">
              <thead>
                <tr>
                  <th>Term</th>
                  <th>Academic session</th>
                  <th>Number</th>
                  <th>Type</th>
                  <th>Start date</th>
                  <th>End date</th>
                  <th>Current</th>
                  <th>Active</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {terms.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="academics-empty"
                    >
                      No matching academic terms found.
                    </td>
                  </tr>
                ) : (
                  terms.map((term) => {
                    const linkedSession =
                      allSessions.find(
                        (item) =>
                          item.id ===
                          term.academic_session_id,
                      );

                    return (
                      <tr key={term.id}>
                        <td>
                          <strong>{term.name}</strong>
                        </td>

                        <td>
                          {linkedSession?.name ||
                            "Unknown session"}
                        </td>

                        <td>{term.term_number}</td>
                        <td>{term.term_type}</td>

                        <td>
                          {formatDate(term.start_date)}
                        </td>

                        <td>
                          {formatDate(term.end_date)}
                        </td>

                        <td>
                          {term.is_current
                            ? "Current"
                            : "—"}
                        </td>

                        <td>
                          {term.is_active
                            ? "Active"
                            : "Inactive"}
                        </td>

                        <td>
                          {canManage ? (
                            <button
                              type="button"
                              className="academics-action-button"
                              onClick={() =>
                                onEditTerm(term)
                              }
                            >
                              Edit
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/* =========================================================
   PLACEHOLDER SECTIONS
========================================================= */

function WorkspacePlaceholder({
  icon,
  eyebrow,
  title,
  description,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="academics-placeholder">
      <span className="academics-placeholder-icon">
        {icon}
      </span>

      <span className="academics-eyebrow">
        {eyebrow}
      </span>

      <h2>{title}</h2>

      <p>{description}</p>

      <span className="academics-connection-badge">
        <span />
        BACKEND CONNECTION REQUIRED
      </span>
    </section>
  );
}

/* =========================================================
   MODAL
========================================================= */

function Modal({
  title,
  subtitle,
  onClose,
  saving,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  saving: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="academics-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !saving
        ) {
          onClose();
        }
      }}
    >
      <section
        className="academics-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="academics-modal-header">
          <div>
            <span className="academics-eyebrow">
              ACADEMIC GOVERNANCE
            </span>

            <h2>{title}</h2>

            <p>{subtitle}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="academics-modal-body">
          {children}
        </div>
      </section>
    </div>
  );
}