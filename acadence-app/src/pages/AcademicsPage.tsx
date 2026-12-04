import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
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
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { useWorkspace } from "../contexts/WorkspaceContext";
import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api/client";
import "./academics.css";

type SessionStatus = "upcoming" | "active" | "completed";

type WorkspaceSection =
  | "overview"
  | "profile"
  | "calendar"
  | "facilities"
  | "portals";

type ActiveTab = "sessions" | "terms";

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
}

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
  return error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : "Something went wrong. Please try again.";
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

export default function AcademicsPage({
  onExitWorkspace,
}: AcademicsPageProps) {
  const { workspace } = useWorkspace();

  const [institutionId, setInstitutionId] =
    useState<string | null>(null);

  const [institutionName, setInstitutionName] =
    useState("Institution workspace");

  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("");

  const [sidebarCollapsed, setSidebarCollapsed] =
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

  // Resolve the selected institution from the shared
  // ARQLIQUE workspace context.
  //
  // The workspace context identifies the institution.
  // The backend remains responsible for authorization.
  useEffect(() => {
    let mounted = true;

    async function initialize() {
      setLoading(true);
      setError("");

      try {
        if (workspace.kind !== "institution") {
          throw new Error(
            "No institution is selected. Return to the Institution Gateway and choose an institution workspace.",
          );
        }

        const resolvedInstitutionId =
          workspace.institutionId || workspace.id;

        if (!resolvedInstitutionId) {
          throw new Error(
            "The selected institution workspace has no valid institution ID.",
          );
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

        if (!mounted) return;

        setUserEmail(authData.user.email ?? "");
        setUserRole(workspace.role ?? "member");

        setInstitutionName(
          workspace.name || "Institution workspace",
        );

        setInstitutionId(resolvedInstitutionId);

        const query = getInstitutionQuery(
          resolvedInstitutionId,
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
        if (mounted) {
          setInstitutionId(null);
          setSessions([]);
          setTerms([]);
          setError(getErrorMessage(err));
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
  }, [
    workspace.kind,
    workspace.id,
    workspace.institutionId,
    workspace.role,
    workspace.name,
  ]);

  const activeSessions = useMemo(
    () =>
      sessions.filter(
        (session) => session.is_active,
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

  const activeTerms = useMemo(
    () =>
      terms.filter((term) => term.is_active).length,
    [terms],
  );

  const currentTerm = useMemo(
    () =>
      terms.find((term) => term.is_current),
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

    if (!institutionId) {
      setError(
        "Select an institution before saving.",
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
      const query =
        getInstitutionQuery(institutionId);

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

      setSessionForm({
        ...EMPTY_SESSION_FORM,
      });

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

    if (!institutionId) {
      setError(
        "Select an institution before saving.",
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
      const query =
        getInstitutionQuery(institutionId);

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

      setTermForm({
        ...EMPTY_TERM_FORM,
      });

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

  function handleExitWorkspace() {
    if (onExitWorkspace) {
      onExitWorkspace();
      return;
    }

    setNotice(
      "The Institution Gateway navigation has not yet been connected by App.tsx. Your workspace remains open and no membership data was changed.",
    );
  }

  const sectionTitle: Record<
    WorkspaceSection,
    string
  > = {
    overview: "Institution overview",
    profile: "Institution profile & identity",
    calendar: "Academic sessions & terms",
    facilities: "Facilities & services",
    portals: "Portals & integrations",
  };

  return (
    <main
      className={`academics-workspace ${
        sidebarCollapsed ? "is-collapsed" : ""
      }`}
    >
      <aside className="academics-sidebar">
        <div className="academics-brand-row">
          <div className="academics-brand-mark">
            <GraduationCap size={22} />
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
            aria-label={
              sidebarCollapsed
                ? "Expand sidebar"
                : "Collapse sidebar"
            }
            title={
              sidebarCollapsed
                ? "Expand sidebar"
                : "Collapse sidebar"
            }
          >
            {sidebarCollapsed ? (
              <Menu size={17} />
            ) : (
              <X size={16} />
            )}
          </button>
        </div>

        <div className="academics-sidebar-divider" />

        {!sidebarCollapsed && (
          <span className="academics-nav-caption">
            INSTITUTION
          </span>
        )}

        <nav
          className="academics-side-nav"
          aria-label="Institution workspace"
        >
          <WorkspaceNavButton
            collapsed={sidebarCollapsed}
            active={section === "overview"}
            icon={<LayoutDashboard size={18} />}
            label="Overview"
            onClick={() => setSection("overview")}
          />

          <WorkspaceNavButton
            collapsed={sidebarCollapsed}
            active={section === "profile"}
            icon={<Building2 size={18} />}
            label="Institution profile"
            onClick={() => setSection("profile")}
          />

          {!sidebarCollapsed && (
            <span className="academics-nav-caption academics-nav-caption-spaced">
              ACADEMIC GOVERNANCE
            </span>
          )}

          <WorkspaceNavButton
            collapsed={sidebarCollapsed}
            active={section === "calendar"}
            icon={<CalendarDays size={18} />}
            label="Sessions & terms"
            onClick={() => setSection("calendar")}
          />

          {!sidebarCollapsed && (
            <span className="academics-nav-caption academics-nav-caption-spaced">
              OPERATIONS
            </span>
          )}

          <WorkspaceNavButton
            collapsed={sidebarCollapsed}
            active={section === "facilities"}
            icon={<Hotel size={18} />}
            label="Facilities & services"
            onClick={() => setSection("facilities")}
          />

          {!sidebarCollapsed && (
            <span className="academics-nav-caption academics-nav-caption-spaced">
              CONNECTED ECOSYSTEM
            </span>
          )}

          <WorkspaceNavButton
            collapsed={sidebarCollapsed}
            active={section === "portals"}
            icon={<Network size={18} />}
            label="Portals & integrations"
            onClick={() => setSection("portals")}
          />
        </nav>

        <div className="academics-sidebar-spacer" />

        <div
          className="academics-security-card"
          title="Institution-scoped access"
        >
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
          onClick={handleExitWorkspace}
          disabled={!onExitWorkspace}
          title={
            onExitWorkspace
              ? "Return to the Institution Gateway"
              : "Connect the gateway callback in App.tsx to enable this action"
          }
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

      <section className="academics-main">
        <header className="academics-topbar">
          <div className="academics-topbar-heading">
            <span className="academics-breadcrumb">
              ARQLIQUE
              <ChevronRight size={13} />
              ACADEMICS
              <ChevronRight size={13} />
              <strong>{sectionTitle[section]}</strong>
            </span>

            <h1>{institutionName}</h1>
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

          {section === "overview" && (
            <>
              <section className="academics-welcome-banner">
                <div>
                  <span className="academics-eyebrow">
                    <ShieldCheck size={14} />
                    INSTITUTION ADMINISTRATION
                  </span>

                  <h2>
                    Your institution. One connected workspace.
                  </h2>

                  <p>
                    Manage institutional identity, academic
                    governance and school-wide services from
                    this dedicated administration environment.
                  </p>
                </div>

                <div className="academics-welcome-art">
                  <Building2
                    size={58}
                    strokeWidth={1.1}
                  />
                </div>
              </section>

              <div className="academics-section-heading">
                <div>
                  <span className="academics-eyebrow">
                    INSTITUTION AT A GLANCE
                  </span>

                  <h2>Administrative overview</h2>

                  <p>
                    Your current academic configuration and
                    institutional activity.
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
                  Refresh data
                </button>
              </div>

              <section className="academics-stats-grid">
                <StatCard
                  icon={<CalendarDays size={19} />}
                  label="Academic sessions"
                  value={String(sessions.length)}
                  detail={`${activeSessions} active records`}
                />

                <StatCard
                  icon={<BookOpen size={19} />}
                  label="Academic terms"
                  value={String(terms.length)}
                  detail={`${activeTerms} active terms`}
                />

                <StatCard
                  icon={<Clock3 size={19} />}
                  label="Current session"
                  value={currentSession?.name || "Not set"}
                  detail={
                    currentSession
                      ? `${formatDate(
                          currentSession.start_date,
                        )} – ${formatDate(
                          currentSession.end_date,
                        )}`
                      : "Configure your academic calendar"
                  }
                />

                <StatCard
                  icon={<GraduationCap size={19} />}
                  label="Current term"
                  value={currentTerm?.name || "Not set"}
                  detail={
                    currentTerm
                      ? `Term ${currentTerm.term_number}`
                      : "No current term designated"
                  }
                />
              </section>

              <div className="academics-overview-grid">
                <section className="academics-panel academics-period-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        ACADEMIC CALENDAR
                      </span>

                      <h3>Current academic period</h3>
                    </div>

                    <CalendarDays size={20} />
                  </div>

                  {currentSession ? (
                    <>
                      <strong className="academics-period-name">
                        {currentSession.name}
                      </strong>

                      <p>
                        {formatDate(
                          currentSession.start_date,
                        )}{" "}
                        –{" "}
                        {formatDate(
                          currentSession.end_date,
                        )}
                      </p>

                      <span className="academics-current-term-label">
                        {currentTerm
                          ? `${currentTerm.name} · Term ${currentTerm.term_number}`
                          : "No current term selected"}
                      </span>
                    </>
                  ) : (
                    <div className="academics-empty-inline">
                      <p>
                        No current academic session has been
                        designated.
                      </p>

                      <button
                        type="button"
                        className="academics-link-button"
                        onClick={() =>
                          setSection("calendar")
                        }
                      >
                        Configure academic calendar
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                </section>

                <section className="academics-panel academics-quick-panel">
                  <div className="academics-panel-heading">
                    <div>
                      <span className="academics-eyebrow">
                        QUICK ACCESS
                      </span>

                      <h3>Institution administration</h3>
                    </div>

                    <Network size={20} />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSection("calendar");
                      setActiveTab("sessions");
                    }}
                  >
                    <CalendarDays size={17} />

                    <span>
                      <strong>Sessions & terms</strong>
                      <small>Manage academic periods</small>
                    </span>

                    <ChevronRight size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSection("profile")
                    }
                  >
                    <Palette size={17} />

                    <span>
                      <strong>Institution identity</strong>
                      <small>Profile and branding setup</small>
                    </span>

                    <ChevronRight size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSection("portals")
                    }
                  >
                    <Network size={17} />

                    <span>
                      <strong>Connected portals</strong>
                      <small>Review portal coordination</small>
                    </span>

                    <ChevronRight size={16} />
                  </button>
                </section>
              </div>

              {!canManage && (
                <div className="academics-permission-note">
                  <ShieldCheck size={16} />
                  Your current role may have read-only access.
                  The API remains responsible for enforcing
                  permissions.
                </div>
              )}
            </>
          )}

          {section === "calendar" && (
            <>
              <div className="academics-section-heading academics-calendar-heading">
                <div>
                  <span className="academics-eyebrow">
                    ACADEMIC GOVERNANCE
                  </span>

                  <h2>Sessions & terms</h2>

                  <p>
                    Define the institution's academic calendar
                    and the periods used across connected products.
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

              <section className="academics-calendar-panel">
                <div className="academics-toolbar">
                  <div
                    className="academics-tabs"
                    role="tablist"
                    aria-label="Academic records"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "sessions"}
                      className={
                        activeTab === "sessions"
                          ? "active"
                          : ""
                      }
                      onClick={() => {
                        setActiveTab("sessions");
                        setSearch("");
                      }}
                    >
                      Sessions
                      <span>{sessions.length}</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "terms"}
                      className={
                        activeTab === "terms"
                          ? "active"
                          : ""
                      }
                      onClick={() => {
                        setActiveTab("terms");
                        setSearch("");
                      }}
                    >
                      Terms
                      <span>{terms.length}</span>
                    </button>
                  </div>

                  <div className="academics-toolbar-actions">
                    <label className="academics-search">
                      <Search size={16} />

                      <input
                        type="search"
                        placeholder={
                          activeTab === "sessions"
                            ? "Search sessions..."
                            : "Search terms..."
                        }
                        value={search}
                        onChange={(event) =>
                          setSearch(event.target.value)
                        }
                      />
                    </label>

                    {canManage && (
                      <button
                        type="button"
                        className="academics-button academics-button-primary"
                        disabled={
                          !institutionId ||
                          loading ||
                          (activeTab === "terms" &&
                            sessions.length === 0)
                        }
                        onClick={
                          activeTab === "sessions"
                            ? openCreateSession
                            : openCreateTerm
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
                    Your role does not currently show
                    institution administration privileges.
                    The API will enforce the final permission check.
                  </div>
                )}

                {loading ? (
                  <div className="academics-loading">
                    <span className="academics-spinner" />
                    <p>Loading academic records...</p>
                  </div>
                ) : activeTab === "sessions" ? (
                  <div className="academics-table-scroll">
                    <table className="academics-table">
                      <thead>
                        <tr>
                          <th>Session</th>
                          <th>Start date</th>
                          <th>End date</th>
                          <th>Status</th>
                          <th>Current</th>
                          <th>Active</th>
                          <th>Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {filteredSessions.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="academics-empty"
                            >
                              {search
                                ? "No sessions match your search."
                                : "No academic sessions have been created yet."}
                            </td>
                          </tr>
                        ) : (
                          filteredSessions.map((session) => (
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
                                  {session.status}
                                </span>
                              </td>

                              <td>
                                {session.is_current ? (
                                  <span className="academics-current-badge">
                                    Current
                                  </span>
                                ) : (
                                  "—"
                                )}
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
                                      openEditSession(session)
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
                          <th>Session</th>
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
                        {filteredTerms.length === 0 ? (
                          <tr>
                            <td
                              colSpan={9}
                              className="academics-empty"
                            >
                              {search
                                ? "No terms match your search."
                                : "No academic terms have been created yet."}
                            </td>
                          </tr>
                        ) : (
                          filteredTerms.map((term) => {
                            const linkedSession =
                              sessions.find(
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
                                  {term.is_current ? (
                                    <span className="academics-current-badge">
                                      Current
                                    </span>
                                  ) : (
                                    "—"
                                  )}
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
                                        openEditTerm(term)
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
          )}

          {section === "profile" && (
            <WorkspacePlaceholder
              icon={<Building2 size={25} />}
              eyebrow="INSTITUTION IDENTITY"
              title="Institution profile & branding"
              description="This workspace is reserved for the institution's official profile, logo, colours, identity and portal branding. The registration endpoint creates the institution record; editing and logo storage require their dedicated backend contracts before controls can be activated."
            />
          )}

          {section === "facilities" && (
            <WorkspacePlaceholder
              icon={<Hotel size={25} />}
              eyebrow="INSTITUTION OPERATIONS"
              title="Facilities & services"
              description="Coordinate institution services such as boarding, hostels, transport and facilities here. Each service will connect to its own supported backend module rather than creating duplicate records or unsupported controls."
            />
          )}

          {section === "portals" && (
            <section className="academics-placeholder-wrap">
              <div className="academics-section-heading">
                <div>
                  <span className="academics-eyebrow">
                    CONNECTED ECOSYSTEM
                  </span>

                  <h2>
                    One institution. Connected portals.
                  </h2>

                  <p>
                    Institution membership and assigned roles
                    determine which portal each person can access.
                  </p>
                </div>
              </div>

              <div className="academics-portal-grid">
                <PortalCard
                  icon={<LayoutDashboard size={21} />}
                  title="Administrative Portal"
                  label="INSTITUTION LEADERSHIP"
                  text="Institution setup, governance, operations and portal coordination."
                />

                <PortalCard
                  icon={<BookOpen size={21} />}
                  title="Teacher Portal"
                  label="TEACHING COMMUNITY"
                  text="Teachers use ARQLIQUE Learn for their teaching and classroom workflows."
                />

                <PortalCard
                  icon={<GraduationCap size={21} />}
                  title="Student Portal"
                  label="LEARNING COMMUNITY"
                  text="Students access their learning experience through ARQLIQUE Learn and Assess."
                />

                <PortalCard
                  icon={<Users size={21} />}
                  title="Parent Portal"
                  label="FAMILY COMMUNITY"
                  text="Parents access relevant information and services for their children."
                />
              </div>

              <div className="academics-integration-note">
                <Network size={19} />

                <div>
                  <strong>
                    Connections are coordinated through the Integration Platform
                  </strong>

                  <p>
                    Cross-product connections use the established
                    Integration Platform and institution-scoped
                    authorization. Launch actions remain unavailable
                    until their app routes and access contracts are
                    connected.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </section>

      {showSessionForm && (
        <Modal
          title={
            editingSession
              ? "Edit academic session"
              : "Create academic session"
          }
          subtitle="Configure the academic session dates and status."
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
                  <option value="upcoming">
                    Upcoming
                  </option>

                  <option value="active">
                    Active
                  </option>

                  <option value="completed">
                    Completed
                  </option>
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

function WorkspaceNavButton({
  collapsed,
  active,
  icon,
  label,
  onClick,
}: {
  collapsed: boolean;
  active: boolean;
  icon: ReactNode;
  label: string;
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

function StatCard({
  icon,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <article className="academics-stat-card">
      <span className="academics-stat-icon">
        {icon}
      </span>

      <span className="academics-stat-label">
        {label}
      </span>

      <strong title={value}>{value}</strong>

      <small>{detail}</small>
    </article>
  );
}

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

function PortalCard({
  icon,
  title,
  label,
  text,
}: {
  icon: ReactNode;
  title: string;
  label: string;
  text: string;
}) {
  return (
    <article className="academics-portal-card">
      <span className="academics-portal-icon">
        {icon}
      </span>

      <small>{label}</small>
      <strong>{title}</strong>
      <p>{text}</p>
    </article>
  );
}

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