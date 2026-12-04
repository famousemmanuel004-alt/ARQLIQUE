
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Cloud,
  FileCheck2,
  FileText,
  Filter,
  GraduationCap,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import "./assess.css";

/* =========================================================
   ARQLIQUE ASSESS V2
   ========================================================= */

const BASE = "/api/v1/assess";

type WorkspaceKind =
  | "personal"
  | "institution"
  | "organisation"
  | "examination_body";

type Workspace = {
  id: string;
  name: string;
  workspace_type: WorkspaceKind;
  institution_id?: string | null;
  owner_user_id?: string;
  role?: string;
  status?: string;
};

type Assessment = {
  id: string;
  workspace_id: string;
  name: string;
  assessment_type: string;
  description?: string;
  max_score: number;
  duration_minutes?: number;
  pass_percentage?: number;
  starts_at?: string | null;
  ends_at?: string | null;
  status: string;
  created_at?: string;
};

type Bank = {
  id: string;
  name: string;
  description?: string;
  subject?: string;
  question_count?: number;
  status?: string;
};

type Question = {
  id: string;
  question_text: string;
  question_type: string;
  points: number;
  difficulty?: string;
  status?: string;
};

type Candidate = {
  id: string;
  full_name: string;
  candidate_reference: string;
  email?: string;
  status?: string;
};

type Result = {
  id: string;
  candidate_id?: string;
  assessment_id?: string;
  score?: number;
  total_marks?: number;
  percentage?: number;
  passed?: boolean;
  published_at?: string | null;
};

type Certificate = {
  id: string;
  certificate_number?: string;
  candidate_id?: string;
  status?: string;
  issued_at?: string;
};

type Notice = {
  type: "success" | "error" | "info";
  message: string;
};

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string | { message?: string };
};

type Section =
  | "overview"
  | "assessments"
  | "examinations"
  | "banks"
  | "questions"
  | "candidates"
  | "registrations"
  | "sessions"
  | "monitoring"
  | "exam-guard"
  | "verification"
  | "marking"
  | "moderation"
  | "results"
  | "analytics"
  | "certificates"
  | "templates"
  | "creative"
  | "team"
  | "settings"
  | "audit";

type ResourceName =
  | "assessments"
  | "banks"
  | "questions"
  | "candidates"
  | "registrations"
  | "attempts"
  | "results"
  | "certificates";

type ResourceRecord = Record<string, unknown>;

type CreativeTool = {
  id: string;
  name: string;
  description: string;
  category: string;
};

const NAVIGATION: {
  heading: string;
  items: {
    id: Section;
    label: string;
    icon: typeof LayoutDashboard;
  }[];
}[] = [
  {
    heading: "WORKSPACE",
    items: [
      {
        id: "overview",
        label: "Overview",
        icon: LayoutDashboard,
      },
      {
        id: "assessments",
        label: "Assessments",
        icon: ClipboardList,
      },
      {
        id: "examinations",
        label: "Examinations",
        icon: GraduationCap,
      },
      {
        id: "banks",
        label: "Question Banks",
        icon: BookOpen,
      },
      {
        id: "questions",
        label: "Questions",
        icon: FileText,
      },
      {
        id: "candidates",
        label: "Candidates",
        icon: Users,
      },
      {
        id: "registrations",
        label: "Registrations",
        icon: ClipboardCheck,
      },
    ],
  },
  {
    heading: "EXAMINATION OPERATIONS",
    items: [
      {
        id: "sessions",
        label: "Examination Sessions",
        icon: Clock3,
      },
      {
        id: "monitoring",
        label: "Live Monitoring",
        icon: Activity,
      },
      {
        id: "exam-guard",
        label: "Exam Guard",
        icon: ShieldAlert,
      },
      {
        id: "verification",
        label: "Verification",
        icon: ShieldCheck,
      },
    ],
  },
  {
    heading: "ACADEMIC OPERATIONS",
    items: [
      {
        id: "marking",
        label: "Marking Centre",
        icon: ClipboardCheck,
      },
      {
        id: "moderation",
        label: "Moderation",
        icon: CheckCircle2,
      },
      {
        id: "results",
        label: "Results",
        icon: BarChart3,
      },
      {
        id: "analytics",
        label: "Analytics & Reports",
        icon: Activity,
      },
      {
        id: "certificates",
        label: "Certificates",
        icon: Award,
      },
    ],
  },
  {
    heading: "INTELLIGENCE",
    items: [
      {
        id: "templates",
        label: "Templates",
        icon: FileCheck2,
      },
      {
        id: "creative",
        label: "Creative Workspace",
        icon: BrainCircuit,
      },
    ],
  },
  {
    heading: "ADMINISTRATION",
    items: [
      {
        id: "team",
        label: "Team & Permissions",
        icon: Users,
      },
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
      },
      {
        id: "audit",
        label: "Audit Logs",
        icon: LockKeyhole,
      },
    ],
  },
];

const CREATIVE_TOOLS: CreativeTool[] = [
  {
    id: "question_generation",
    name: "Question Generation",
    description: "Generate questions from a topic, subject or learning objective.",
    category: "Question creation",
  },
  {
    id: "complete_exam_generation",
    name: "Complete Exam Generation",
    description: "Prepare a complete examination using a defined blueprint.",
    category: "Exam creation",
  },
  {
    id: "university_level_questions",
    name: "University-Level Questions",
    description: "Create advanced questions appropriate to university-level assessment.",
    category: "Question creation",
  },
  {
    id: "scenario_based_questions",
    name: "Scenario-Based Questions",
    description: "Create applied questions based on realistic academic scenarios.",
    category: "Question creation",
  },
  {
    id: "question_variations",
    name: "Question Variations",
    description: "Create equivalent variations for assessment security.",
    category: "Question creation",
  },
  {
    id: "objective_marking",
    name: "Objective Marking",
    description: "Assist with objective-question marking.",
    category: "Marking",
  },
  {
    id: "essay_marking",
    name: "Essay Marking",
    description: "Provide rubric-based essay marking suggestions.",
    category: "Marking",
  },
  {
    id: "structured_marking",
    name: "Structured Marking",
    description: "Assist with structured-response marking.",
    category: "Marking",
  },
  {
    id: "grading_assistance",
    name: "Grading Assistance",
    description: "Suggest grading decisions for human review.",
    category: "Marking",
  },
  {
    id: "moderation",
    name: "Moderation Assistance",
    description: "Identify inconsistencies and support moderation.",
    category: "Quality assurance",
  },
  {
    id: "examination_blueprints",
    name: "Examination Blueprints",
    description: "Create assessment structures and topic distributions.",
    category: "Planning",
  },
  {
    id: "difficulty_calibration",
    name: "Difficulty Calibration",
    description: "Evaluate and suggest question difficulty levels.",
    category: "Quality assurance",
  },
  {
    id: "curriculum_alignment",
    name: "Curriculum Alignment",
    description: "Evaluate alignment between questions and learning objectives.",
    category: "Quality assurance",
  },
  {
    id: "question_quality_audit",
    name: "Question Quality Audit",
    description: "Review clarity, relevance, ambiguity and quality.",
    category: "Quality assurance",
  },
  {
    id: "results_intelligence",
    name: "Results Intelligence",
    description: "Analyse assessment performance and identify patterns.",
    category: "Analytics",
  },
];

const SECTION_TITLES: Record<Section, string> = {
  overview: "Overview",
  assessments: "Assessments",
  examinations: "Examinations",
  banks: "Question Banks",
  questions: "Questions",
  candidates: "Candidates",
  registrations: "Registrations",
  sessions: "Examination Sessions",
  monitoring: "Live Monitoring",
  "exam-guard": "Exam Guard",
  verification: "Verification",
  marking: "Marking Centre",
  moderation: "Moderation",
  results: "Results",
  analytics: "Analytics & Reports",
  certificates: "Certificates",
  templates: "Templates",
  creative: "Creative Workspace",
  team: "Team & Permissions",
  settings: "Settings",
  audit: "Audit Logs",
};

/* =========================================================
   API
   ========================================================= */

function unwrap<T>(response: unknown): T {
  if (
    response &&
    typeof response === "object" &&
    "success" in response
  ) {
    const envelope = response as ApiEnvelope<T>;

    if (envelope.success === false) {
      const error = envelope.error;

      throw new Error(
        typeof error === "string"
          ? error
          : error?.message || "The request failed.",
      );
    }

    if ("data" in envelope) {
      return envelope.data as T;
    }
  }

  if (
    response &&
    typeof response === "object" &&
    "data" in response
  ) {
    return (response as { data: T }).data;
  }

  return response as T;
}

async function api<T>(
  path: string,
  method: "GET" | "POST" | "PATCH" = "GET",
  body?: Record<string, unknown>,
): Promise<T> {
  const result = await apiRequest(path, {
    method,
    ...(body
      ? {
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      : {}),
  });

  return unwrap<T>(result);
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The operation could not be completed.";
}

function listFrom<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];

  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;

    for (const key of [
      "items",
      "records",
      "results",
      "assessments",
      "banks",
      "questions",
      "candidates",
      "registrations",
      "attempts",
      "data",
    ]) {
      if (Array.isArray(object[key])) {
        return object[key] as T[];
      }
    }
  }

  return [];
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function humanize(value?: string | null): string {
  if (!value) return "—";

  return value
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function workspaceLabel(kind: WorkspaceKind): string {
  const labels: Record<WorkspaceKind, string> = {
    personal: "Personal",
    institution: "Institution",
    organisation: "Organisation",
    examination_body: "Examination Body",
  };

  return labels[kind];
}

function getWorkspaceKind(value: unknown): WorkspaceKind {
  if (
    value === "institution" ||
    value === "organisation" ||
    value === "examination_body"
  ) {
    return value;
  }

  return "personal";
}

/* =========================================================
   SMALL COMPONENTS
   ========================================================= */

function NoticeBanner({
  notice,
  onClose,
}: {
  notice: Notice;
  onClose: () => void;
}) {
  return (
    <div className={`assess-notice assess-notice-${notice.type}`}>
      {notice.type === "success" ? (
        <CheckCircle2 size={17} />
      ) : (
        <AlertCircle size={17} />
      )}

      <span>{notice.message}</span>

      <button type="button" onClick={onClose}>
        <X size={15} />
      </button>
    </div>
  );
}

function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="assess-empty-state">
      <div className="assess-empty-icon">
        <FileCheck2 size={27} />
      </div>

      <h3>{title}</h3>
      <p>{description}</p>

      {action}
    </div>
  );
}

function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="assess-loading">
      <LoaderCircle size={25} className="assess-spinning" />
      <span>{label}</span>
    </div>
  );
}

function MetricCard({
  title,
  value,
  caption,
  icon: Icon,
  trend,
}: {
  title: string;
  value: string | number;
  caption: string;
  icon: typeof BookOpen;
  trend?: "up" | "down";
}) {
  return (
    <div className="assess-summary-card">
      <div className="assess-summary-icon assess-summary-blue">
        <Icon size={21} />
      </div>

      <div>
        <span>{title}</span>
        <strong>{value}</strong>

        <small>
          {trend === "up" && <ArrowUpRight size={13} />}
          {trend === "down" && <ArrowDownRight size={13} />}
          {caption}
        </small>
      </div>
    </div>
  );
}

/* =========================================================
   MAIN PAGE
   ========================================================= */

export default function AssessPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);

  const [section, setSection] = useState<Section>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [attempts, setAttempts] = useState<ResourceRecord[]>([]);
  const [registrations, setRegistrations] = useState<ResourceRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  const [notice, setNotice] = useState<Notice | null>(null);
  const [search, setSearch] = useState("");
  const [showWorkspaceDialog, setShowWorkspaceDialog] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [createType, setCreateType] = useState<ResourceName>("assessments");
  const [selectedRecord, setSelectedRecord] = useState<ResourceRecord | null>(null);

  const [workspaceForm, setWorkspaceForm] = useState({
    name: "",
    workspace_type: "personal" as WorkspaceKind,
  });

  const [form, setForm] = useState({
    name: "",
    description: "",
    assessment_type: "examination",
    max_score: "100",
    duration_minutes: "60",
    pass_percentage: "50",
    subject: "",
    question_text: "",
    question_type: "multiple_choice",
    points: "1",
    full_name: "",
    candidate_reference: "",
    email: "",
  });

  const notify = useCallback(
    (type: Notice["type"], message: string) => {
      setNotice({ type, message });
    },
    [],
  );

  const workspaceQuery = useMemo(() => {
    if (!workspace) return "";

    return `workspace_id=${encodeURIComponent(workspace.id)}`;
  }, [workspace]);

  /* =======================================================
     WORKSPACE DISCOVERY
     ======================================================= */

  const loadWorkspaces = useCallback(async () => {
    setWorkspaceLoading(true);

    try {
      const response = await api<unknown>(
        `${BASE}/workspaces`,
      );

      const items = listFrom<Workspace>(response);

      setWorkspaces(items);

      const storedId = sessionStorage.getItem(
        "arqlique-assess-workspace",
      );

      const selected =
        items.find((item) => item.id === storedId) ??
        items.find((item) => item.workspace_type === "personal") ??
        items[0] ??
        null;

      setWorkspace(selected);

      if (selected) {
        sessionStorage.setItem(
          "arqlique-assess-workspace",
          selected.id,
        );
      }
    } catch (error) {
      setWorkspaces([]);
      setWorkspace(null);

      notify(
        "error",
        `Unable to load Assess workspaces: ${errorMessage(error)}`,
      );
    } finally {
      setWorkspaceLoading(false);
    }
  }, [notify]);

  const createWorkspace = async () => {
    if (!workspaceForm.name.trim()) {
      notify("error", "Enter a workspace name.");
      return;
    }

    setCreating(true);

    try {
      const created = await api<Workspace>(
        `${BASE}/workspaces`,
        "POST",
        {
          name: workspaceForm.name.trim(),
          workspace_type: workspaceForm.workspace_type,
        },
      );

      await loadWorkspaces();

      if (created?.id) {
        setWorkspace(created);
        sessionStorage.setItem(
          "arqlique-assess-workspace",
          created.id,
        );
      }

      setShowWorkspaceDialog(false);
      setWorkspaceForm({
        name: "",
        workspace_type: "personal",
      });

      notify("success", "Assess workspace created.");
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const changeWorkspace = (id: string) => {
    const next = workspaces.find((item) => item.id === id);

    if (!next) return;

    setWorkspace(next);

    sessionStorage.setItem(
      "arqlique-assess-workspace",
      next.id,
    );

    setSection("overview");
    setSelectedRecord(null);
  };

  /* =======================================================
     DATA LOADING
     ======================================================= */

  const loadDashboard = useCallback(async () => {
    if (!workspace) return;

    setLoading(true);

    const results = await Promise.allSettled([
      api<unknown>(`${BASE}/assessments?${workspaceQuery}`),
      api<unknown>(`${BASE}/banks?${workspaceQuery}`),
      api<unknown>(`${BASE}/questions?${workspaceQuery}`),
      api<unknown>(`${BASE}/candidates?${workspaceQuery}`),
      api<unknown>(`${BASE}/registrations?${workspaceQuery}`),
      api<unknown>(`${BASE}/attempts?${workspaceQuery}`),
      api<unknown>(`${BASE}/results?${workspaceQuery}`),
      api<unknown>(`${BASE}/certificates?${workspaceQuery}`),
    ]);

    const [a, b, q, c, r, t, res, cert] = results;

    if (a.status === "fulfilled") {
      setAssessments(listFrom<Assessment>(a.value));
    } else {
      setAssessments([]);
    }

    if (b.status === "fulfilled") {
      setBanks(listFrom<Bank>(b.value));
    } else {
      setBanks([]);
    }

    if (q.status === "fulfilled") {
      setQuestions(listFrom<Question>(q.value));
    } else {
      setQuestions([]);
    }

    if (c.status === "fulfilled") {
      setCandidates(listFrom<Candidate>(c.value));
    } else {
      setCandidates([]);
    }

    if (r.status === "fulfilled") {
      setRegistrations(listFrom<ResourceRecord>(r.value));
    } else {
      setRegistrations([]);
    }

    if (t.status === "fulfilled") {
      setAttempts(listFrom<ResourceRecord>(t.value));
    } else {
      setAttempts([]);
    }

    if (res.status === "fulfilled") {
      setResults(listFrom<Result>(res.value));
    } else {
      setResults([]);
    }

    if (cert.status === "fulfilled") {
      setCertificates(listFrom<Certificate>(cert.value));
    } else {
      setCertificates([]);
    }

    const failures = results.filter(
      (item) => item.status === "rejected",
    ).length;

    if (failures === results.length) {
      notify(
        "error",
        "Assess data could not be loaded. Check the Assess API and workspace permissions.",
      );
    }

    setLoading(false);
  }, [workspace, workspaceQuery, notify]);

  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    if (workspace) {
      loadDashboard();
    } else if (!workspaceLoading) {
      setLoading(false);
    }
  }, [workspace, workspaceLoading, loadDashboard]);

  useEffect(() => {
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);

    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);

    return () => {
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
    };
  }, []);

  /* =======================================================
     RESOURCE CREATION
     ======================================================= */

  const openCreate = (type: ResourceName) => {
    setCreateType(type);
    setForm({
      name: "",
      description: "",
      assessment_type: "examination",
      max_score: "100",
      duration_minutes: "60",
      pass_percentage: "50",
      subject: "",
      question_text: "",
      question_type: "multiple_choice",
      points: "1",
      full_name: "",
      candidate_reference: "",
      email: "",
    });
    setShowCreateDialog(true);
  };

  const createResource = async () => {
    if (!workspace) return;

    setCreating(true);

    try {
      let path = "";
      let body: Record<string, unknown> = {
        workspace_id: workspace.id,
      };

      if (createType === "assessments") {
        if (!form.name.trim()) {
          throw new Error("Enter an assessment name.");
        }

        path = `${BASE}/assessments`;

        body = {
          ...body,
          name: form.name.trim(),
          description: form.description.trim(),
          assessment_type: form.assessment_type,
          max_score: Number(form.max_score),
          duration_minutes: Number(form.duration_minutes),
          pass_percentage: Number(form.pass_percentage),
        };
      }

      if (createType === "banks") {
        if (!form.name.trim()) {
          throw new Error("Enter a question bank name.");
        }

        path = `${BASE}/banks`;

        body = {
          ...body,
          name: form.name.trim(),
          description: form.description.trim(),
        };
      }

      if (createType === "questions") {
        if (!form.question_text.trim()) {
          throw new Error("Enter the question text.");
        }

        path = `${BASE}/questions`;

        body = {
          ...body,
          question_text: form.question_text.trim(),
          question_type: form.question_type,
          points: Number(form.points),
        };
      }

      if (createType === "candidates") {
        if (!form.full_name.trim()) {
          throw new Error("Enter the candidate's name.");
        }

        path = `${BASE}/candidates`;

        body = {
          ...body,
          full_name: form.full_name.trim(),
          candidate_reference: form.candidate_reference.trim(),
          email: form.email.trim() || undefined,
        };
      }

      await api(path, "POST", body);

      setShowCreateDialog(false);

      notify("success", "Record created successfully.");

      await loadDashboard();
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  /* =======================================================
     RESOURCE ACTIONS
     ======================================================= */

  const runAction = async (
    path: string,
    body?: Record<string, unknown>,
    successMessage = "Operation completed.",
  ) => {
    if (!workspace) return;

    setCreating(true);

    try {
      await api(
        `${BASE}${path}`,
        "POST",
        {
          workspace_id: workspace.id,
          ...body,
        },
      );

      notify("success", successMessage);
      await loadDashboard();
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const publishAssessment = (assessment: Assessment) => {
    void runAction(
      `/assessments/${assessment.id}/publish`,
      {},
      "Assessment published.",
    );
  };

  const publishResults = (assessmentId: string) => {
    void runAction(
      "/results/publish",
      { assessment_id: assessmentId },
      "Results publication request completed.",
    );
  };

  const createRegistration = (candidateId: string, assessmentId: string) => {
    void runAction(
      "/registrations",
      {
        candidate_id: candidateId,
        assessment_id: assessmentId,
      },
      "Candidate registration created.",
    );
  };

  const filtered = <T extends Record<string, unknown>>(
    records: T[],
    keys: string[],
  ): T[] => {
    const value = search.trim().toLowerCase();

    if (!value) return records;

    return records.filter((record) =>
      keys.some((key) =>
        String(record[key] ?? "")
          .toLowerCase()
          .includes(value),
      ),
    );
  };

  /* =======================================================
     OVERVIEW
     ======================================================= */

  const renderOverview = () => (
    <>
      <section className="assess-welcome-banner">
        <div>
          <span>ARQLIQUE ASSESS V2</span>

          <h2>
            Your complete assessment and examination command centre.
          </h2>

          <p>
            Create assessments, organise candidates, conduct examinations,
            manage marking and publish results from one workspace.
            Institution registration is not required for personal workspaces.
          </p>

          <div className="assess-banner-features">
            <span><ShieldCheck size={14} /> Secure examination workflows</span>
            <span><BrainCircuit size={14} /> AI-assisted academic operations</span>
            <span><Cloud size={14} /> Workspace-based management</span>
          </div>
        </div>

        <div className="assess-banner-icon">
          <GraduationCap size={76} strokeWidth={1.15} />
        </div>
      </section>

      <div className="assess-summary-grid">
        <MetricCard
          title="Assessments"
          value={assessments.length}
          caption="In this workspace"
          icon={ClipboardList}
        />

        <MetricCard
          title="Question Banks"
          value={banks.length}
          caption="Available banks"
          icon={BookOpen}
        />

        <MetricCard
          title="Candidates"
          value={candidates.length}
          caption="Managed candidates"
          icon={Users}
        />

        <MetricCard
          title="Examination Attempts"
          value={attempts.length}
          caption="Recorded attempts"
          icon={Activity}
        />

        <MetricCard
          title="Results"
          value={results.length}
          caption="Recorded results"
          icon={BarChart3}
        />

        <MetricCard
          title="Certificates"
          value={certificates.length}
          caption="Certificate records"
          icon={Award}
        />
      </div>

      <div className="assess-dashboard-columns">
        <section className="assess-panel">
          <div className="assess-section-heading">
            <div>
              <h2>Quick actions</h2>
              <p>Start a new academic operation.</p>
            </div>
          </div>

          <div className="assess-quick-actions">
            <button onClick={() => openCreate("assessments")}>
              <ClipboardList size={19} />
              <span>Create assessment</span>
              <ChevronRight size={16} />
            </button>

            <button onClick={() => openCreate("banks")}>
              <BookOpen size={19} />
              <span>Create question bank</span>
              <ChevronRight size={16} />
            </button>

            <button onClick={() => openCreate("questions")}>
              <FileText size={19} />
              <span>Create question</span>
              <ChevronRight size={16} />
            </button>

            <button onClick={() => openCreate("candidates")}>
              <Users size={19} />
              <span>Add candidate</span>
              <ChevronRight size={16} />
            </button>

            <button onClick={() => setSection("creative")}>
              <Sparkles size={19} />
              <span>Open Creative Workspace</span>
              <ChevronRight size={16} />
            </button>

            <button onClick={() => setSection("results")}>
              <BarChart3 size={19} />
              <span>Manage results</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </section>

        <section className="assess-panel">
          <div className="assess-section-heading">
            <div>
              <h2>Recent assessments</h2>
              <p>Your latest assessment records.</p>
            </div>

            <button
              className="assess-text-button"
              onClick={() => setSection("assessments")}
            >
              View all <ArrowRight size={14} />
            </button>
          </div>

          {assessments.length ? (
            <div className="assess-recent-list">
              {assessments.slice(0, 5).map((item) => (
                <div className="assess-recent-item" key={item.id}>
                  <div className="assess-recent-icon">
                    <FileCheck2 size={19} />
                  </div>

                  <div>
                    <strong>{item.name}</strong>
                    <span>{humanize(item.assessment_type)}</span>
                  </div>

                  <span className={`assess-status assess-status-${item.status}`}>
                    {humanize(item.status)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No assessments yet"
              description="Create your first assessment to start building your Assess workspace."
              action={
                <button
                  className="assess-button assess-button-primary"
                  onClick={() => openCreate("assessments")}
                >
                  <Plus size={15} /> Create assessment
                </button>
              }
            />
          )}
        </section>
      </div>
    </>
  );

  /* =======================================================
     GENERIC TABLE
     ======================================================= */

  const renderTable = (
    records: ResourceRecord[],
    columns: { key: string; label: string }[],
    emptyTitle: string,
    emptyDescription: string,
  ) => {
    if (loading) return <LoadingState />;

    if (!records.length) {
      return (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
        />
      );
    }

    return (
      <div className="assess-table-wrapper">
        <table className="assess-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key}>{column.label}</th>
              ))}
              <th>Details</th>
            </tr>
          </thead>

          <tbody>
            {records.map((record, index) => (
              <tr key={String(record.id ?? index)}>
                {columns.map((column) => (
                  <td key={column.key}>
                    {column.key === "status" ? (
                      <span className="assess-status">
                        {humanize(String(record[column.key] ?? ""))}
                      </span>
                    ) : (
                      String(record[column.key] ?? "—")
                    )}
                  </td>
                ))}

                <td>
                  <button
                    type="button"
                    className="assess-icon-button"
                    onClick={() => setSelectedRecord(record)}
                    aria-label="View record"
                  >
                    <ChevronRight size={17} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  /* =======================================================
     RESOURCE SECTIONS
     ======================================================= */

  const renderAssessments = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Assessment management</h2>
          <p>Create, organise, publish and manage assessments.</p>
        </div>

        <button
          className="assess-button assess-button-primary"
          onClick={() => openCreate("assessments")}
        >
          <Plus size={16} /> Create assessment
        </button>
      </div>

      <div className="assess-search">
        <Search size={17} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search assessments..."
        />
      </div>

      {loading ? (
        <LoadingState />
      ) : filtered(
          assessments as unknown as ResourceRecord[],
          ["name", "assessment_type", "status"],
        ).length ? (
        <div className="assess-assessment-grid">
          {filtered(
            assessments as unknown as ResourceRecord[],
            ["name", "assessment_type", "status"],
          ).map((record) => {
            const assessment = record as unknown as Assessment;

            return (
              <article className="assess-assessment-card" key={assessment.id}>
                <div className="assess-card-top">
                  <div className="assess-card-icon">
                    <FileCheck2 size={22} />
                  </div>

                  <span className="assess-published-status">
                    {humanize(assessment.status)}
                  </span>
                </div>

                <span className="assess-card-type">
                  {humanize(assessment.assessment_type)}
                </span>

                <h3>{assessment.name}</h3>

                <div className="assess-card-details">
                  <div>
                    <span>Maximum score</span>
                    <strong>{assessment.max_score}</strong>
                  </div>

                  <div>
                    <span>Duration</span>
                    <strong>
                      {assessment.duration_minutes ?? "—"} min
                    </strong>
                  </div>
                </div>

                <div className="assess-card-footer">
                  <span>{formatDate(assessment.created_at)}</span>

                  {assessment.status === "published" ? (
                    <span className="assess-status">Published</span>
                  ) : (
                    <button
                      className="assess-button assess-button-primary"
                      onClick={() => publishAssessment(assessment)}
                      disabled={creating}
                    >
                      Publish <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No assessments found"
          description="Create an assessment to begin organising your examination."
        />
      )}
    </>
  );

  const renderBanks = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Question banks</h2>
          <p>Build and maintain reusable question collections.</p>
        </div>

        <button
          className="assess-button assess-button-primary"
          onClick={() => openCreate("banks")}
        >
          <Plus size={16} /> Create bank
        </button>
      </div>

      {loading ? (
        <LoadingState />
      ) : banks.length ? (
        <div className="assess-assessment-grid">
          {banks.map((bank) => (
            <article className="assess-assessment-card" key={bank.id}>
              <div className="assess-card-icon">
                <BookOpen size={23} />
              </div>

              <h3>{bank.name}</h3>
              <p>{bank.description || "No description provided."}</p>

              <div className="assess-card-details">
                <div>
                  <span>Questions</span>
                  <strong>{bank.question_count ?? "—"}</strong>
                </div>

                <div>
                  <span>Status</span>
                  <strong>{humanize(bank.status)}</strong>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Your question library starts here"
          description="Create a question bank to organise questions for future examinations."
        />
      )}
    </>
  );

  const renderQuestions = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Question management</h2>
          <p>Create and maintain assessment questions.</p>
        </div>

        <button
          className="assess-button assess-button-primary"
          onClick={() => openCreate("questions")}
        >
          <Plus size={16} /> Create question
        </button>
      </div>

      {renderTable(
        filtered(
          questions as unknown as ResourceRecord[],
          ["question_text", "question_type", "difficulty"],
        ),
        [
          { key: "question_text", label: "Question" },
          { key: "question_type", label: "Type" },
          { key: "points", label: "Points" },
          { key: "difficulty", label: "Difficulty" },
          { key: "status", label: "Status" },
        ],
        "No questions yet",
        "Create questions and organise them into your question banks.",
      )}
    </>
  );

  const renderCandidates = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Candidate management</h2>
          <p>Manage candidate records in the selected workspace.</p>
        </div>

        <button
          className="assess-button assess-button-primary"
          onClick={() => openCreate("candidates")}
        >
          <Plus size={16} /> Add candidate
        </button>
      </div>

      {renderTable(
        filtered(
          candidates as unknown as ResourceRecord[],
          ["full_name", "candidate_reference", "email", "status"],
        ),
        [
          { key: "full_name", label: "Candidate" },
          { key: "candidate_reference", label: "Reference" },
          { key: "email", label: "Email" },
          { key: "status", label: "Status" },
        ],
        "No candidates registered",
        "Add candidates to this workspace or import them through a supported candidate onboarding workflow.",
      )}
    </>
  );

  const renderRegistrations = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Candidate registrations</h2>
          <p>Connect candidates to the assessments they are authorised to take.</p>
        </div>
      </div>

      {renderTable(
        registrations,
        [
          { key: "candidate_id", label: "Candidate" },
          { key: "assessment_id", label: "Assessment" },
          { key: "status", label: "Registration status" },
          { key: "created_at", label: "Registered" },
        ],
        "No registrations yet",
        "Candidate registrations will appear here when they are created.",
      )}
    </>
  );

  const renderExaminations = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Examination operations</h2>
          <p>Manage examination availability, publication and delivery.</p>
        </div>

        <button
          className="assess-button assess-button-primary"
          onClick={() => openCreate("assessments")}
        >
          <Plus size={16} /> New examination
        </button>
      </div>

      {renderTable(
        assessments.filter((item) =>
          item.assessment_type.toLowerCase().includes("exam"),
        ) as unknown as ResourceRecord[],
        [
          { key: "name", label: "Examination" },
          { key: "assessment_type", label: "Type" },
          { key: "max_score", label: "Maximum score" },
          { key: "status", label: "Status" },
        ],
        "No examinations available",
        "Create an examination to begin the examination lifecycle.",
      )}
    </>
  );

  const renderAttempts = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Examination sessions</h2>
          <p>Review recorded examination attempts and session status.</p>
        </div>
      </div>

      {renderTable(
        attempts,
        [
          { key: "id", label: "Attempt reference" },
          { key: "assessment_id", label: "Assessment" },
          { key: "candidate_id", label: "Candidate" },
          { key: "status", label: "Status" },
          { key: "started_at", label: "Started" },
        ],
        "No examination attempts",
        "Examination attempts will appear when candidates begin authorised assessments.",
      )}
    </>
  );

  const renderResults = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Results management</h2>
          <p>Review, publish and manage examination results.</p>
        </div>
      </div>

      {renderTable(
        results as unknown as ResourceRecord[],
        [
          { key: "assessment_id", label: "Assessment" },
          { key: "candidate_id", label: "Candidate" },
          { key: "score", label: "Score" },
          { key: "percentage", label: "Percentage" },
          { key: "passed", label: "Passed" },
          { key: "published_at", label: "Published" },
        ],
        "No results available",
        "Results will appear after examination attempts have been marked and processed.",
      )}

      {assessments.length > 0 && (
        <div className="assess-panel">
          <h3>Result publication</h3>
          <p>Select an assessment to request result publication.</p>

          <div className="assess-quick-actions">
            {assessments.map((item) => (
              <button
                key={item.id}
                onClick={() => publishResults(item.id)}
                disabled={creating}
              >
                <FileCheck2 size={18} />
                <span>{item.name}</span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const renderCertificates = () => (
    <>
      <div className="assess-section-heading">
        <div>
          <h2>Certificates</h2>
          <p>Manage certificate records and issuance status.</p>
        </div>
      </div>

      {renderTable(
        certificates as unknown as ResourceRecord[],
        [
          { key: "certificate_number", label: "Certificate number" },
          { key: "candidate_id", label: "Candidate" },
          { key: "status", label: "Status" },
          { key: "issued_at", label: "Issued" },
        ],
        "No certificates issued",
        "Certificate records will appear after eligible results have been approved for certification.",
      )}
    </>
  );

  /* =======================================================
     EXAM OPERATIONS AND REVIEW
     ======================================================= */

  const renderOperationalSection = (
    title: string,
    description: string,
    icon: typeof Shield,
    records: ResourceRecord[],
    columns: { key: string; label: string }[],
    emptyDescription: string,
  ) => {
    const Icon = icon;

    return (
      <>
        <div className="assess-panel">
          <div className="assess-panel-icon">
            <Icon size={25} />
          </div>

          <h2>{title}</h2>
          <p>{description}</p>
        </div>

        {renderTable(
          records,
          columns,
          `No ${title.toLowerCase()} records`,
          emptyDescription,
        )}
      </>
    );
  };

  const renderMonitoring = () =>
    renderOperationalSection(
      "Live examination monitoring",
      "Monitor active attempts, candidate activity and examination session status. Integrity signals must be reviewed by authorised humans and must not automatically establish misconduct.",
      Activity,
      attempts.filter((item) => item.status === "started"),
      [
        { key: "id", label: "Attempt" },
        { key: "assessment_id", label: "Assessment" },
        { key: "candidate_id", label: "Candidate" },
        { key: "status", label: "Status" },
        { key: "last_activity_at", label: "Last activity" },
      ],
      "There are no active examination attempts.",
    );

  const renderExamGuard = () =>
    renderOperationalSection(
      "Exam Guard",
      "Examination integrity events and review signals. Events are indicators for investigation, not automatic proof of candidate misconduct.",
      ShieldAlert,
      attempts,
      [
        { key: "id", label: "Attempt" },
        { key: "assessment_id", label: "Assessment" },
        { key: "status", label: "Attempt status" },
        { key: "last_activity_at", label: "Last activity" },
      ],
      "No examination integrity records are available.",
    );

  const renderVerification = () =>
    renderOperationalSection(
      "Candidate verification",
      "Review candidate identity-verification records and examination eligibility.",
      ShieldCheck,
      registrations,
      [
        { key: "candidate_id", label: "Candidate" },
        { key: "assessment_id", label: "Assessment" },
        { key: "status", label: "Registration status" },
        { key: "created_at", label: "Registered" },
      ],
      "No candidate verification records are available.",
    );

  const renderMarking = () =>
    renderOperationalSection(
      "Marking Centre",
      "Review submitted attempts, award marks and apply approved marking rubrics. AI suggestions require human approval.",
      ClipboardCheck,
      attempts.filter((item) =>
        ["submitted", "marked", "pending_marking"].includes(
          String(item.status),
        ),
      ),
      [
        { key: "id", label: "Attempt" },
        { key: "assessment_id", label: "Assessment" },
        { key: "candidate_id", label: "Candidate" },
        { key: "status", label: "Marking status" },
        { key: "submitted_at", label: "Submitted" },
      ],
      "There are no submitted attempts awaiting marking.",
    );

  const renderModeration = () =>
    renderOperationalSection(
      "Moderation",
      "Review marking decisions, adjustments and moderation status before results are finalised.",
      CheckCircle2,
      results as unknown as ResourceRecord[],
      [
        { key: "assessment_id", label: "Assessment" },
        { key: "candidate_id", label: "Candidate" },
        { key: "score", label: "Score" },
        { key: "percentage", label: "Percentage" },
        { key: "passed", label: "Passed" },
      ],
      "No results are available for moderation.",
    );

  const renderAnalytics = () => (
    <div className="assess-panel">
      <div className="assess-panel-icon">
        <BarChart3 size={25} />
      </div>

      <h2>Assessment analytics</h2>

      <p>
        Workspace-level performance reporting will be populated from
        verified assessment, marking and results data.
      </p>

      <div className="assess-summary-grid">
        <MetricCard
          title="Assessments"
          value={assessments.length}
          caption="Current workspace"
          icon={ClipboardList}
        />

        <MetricCard
          title="Attempts"
          value={attempts.length}
          caption="Recorded attempts"
          icon={Activity}
        />

        <MetricCard
          title="Results"
          value={results.length}
          caption="Available results"
          icon={BarChart3}
        />

        <MetricCard
          title="Candidates"
          value={candidates.length}
          caption="Registered records"
          icon={Users}
        />
      </div>

      <div className="assess-notice assess-notice-info">
        <AlertCircle size={17} />
        <span>
          Advanced analytics, cohort comparisons, item analysis,
          difficulty statistics and downloadable reports require the
          V2 analytics API. This screen does not fabricate those metrics.
        </span>
      </div>
    </div>
  );

  /* =======================================================
     CREATIVE WORKSPACE
     ======================================================= */

  const renderCreative = () => (
    <>
      <section className="assess-welcome-banner">
        <div>
          <span>ARCADE × ARQLIQUE ASSESS</span>

          <h2>Creative Workspace</h2>

          <p>
            AI-assisted examination creation, question development,
            marking support, moderation and assessment intelligence.
            All generated academic decisions remain subject to human review.
          </p>

          <div className="assess-banner-features">
            <span><BrainCircuit size={14} /> 15 specialised tools</span>
            <span><ShieldCheck size={14} /> Human approval</span>
            <span><LockKeyhole size={14} /> Permission-controlled actions</span>
          </div>
        </div>

        <div className="assess-banner-icon">
          <Sparkles size={75} strokeWidth={1.15} />
        </div>
      </section>

      <div className="assess-section-heading">
        <div>
          <h2>Creative tools</h2>
          <p>Choose a tool to begin an assisted academic workflow.</p>
        </div>
      </div>

      <div className="assess-assessment-grid">
        {CREATIVE_TOOLS.map((tool) => (
          <article className="assess-assessment-card" key={tool.id}>
            <div className="assess-card-top">
              <div className="assess-card-icon">
                <BrainCircuit size={22} />
              </div>

              <span className="assess-card-type">
                {tool.category}
              </span>
            </div>

            <h3>{tool.name}</h3>
            <p>{tool.description}</p>

            <div className="assess-card-footer">
              <span>Human review required</span>

              <button
                type="button"
                className="assess-button assess-button-secondary"
                onClick={() =>
                  notify(
                    "info",
                    `${tool.name} is listed in the V2 Creative Workspace. Its execution requires the corresponding authorised Integration Platform action to be registered and enabled.`,
                  )
                }
              >
                Open tool <ArrowRight size={15} />
              </button>
            </div>
          </article>
        ))}
      </div>

      <div className="assess-notice assess-notice-info">
        <AlertCircle size={17} />
        <span>
          These 15 tools are represented in the interface. Actual AI
          execution must be connected to registered Integration Platform
          actions, permissions, audit logging and human approval. The
          current API package does not yet expose all 15 execution actions.
        </span>
      </div>
    </>
  );

  /* =======================================================
     TEAM, SETTINGS, AUDIT AND TEMPLATES
     ======================================================= */

  const renderTeam = () => (
    <div className="assess-panel">
      <div className="assess-panel-icon">
        <Users size={25} />
      </div>

      <h2>Team and permissions</h2>

      <p>
        Workspace access must be controlled through authenticated
        workspace membership and backend role enforcement.
      </p>

      <div className="assess-notice assess-notice-info">
        <ShieldCheck size={17} />
        <span>
          The V2 workspace API supports workspace membership. The full
          team administration interface requires member invitation,
          role-change and revocation endpoints to be available.
        </span>
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="assess-panel">
      <div className="assess-panel-icon">
        <Settings size={25} />
      </div>

      <h2>Workspace settings</h2>

      <div className="assess-setting-row">
        <div>
          <strong>Workspace name</strong>
          <p>{workspace?.name}</p>
        </div>
      </div>

      <div className="assess-setting-row">
        <div>
          <strong>Workspace type</strong>
          <p>{workspace ? workspaceLabel(workspace.workspace_type) : "—"}</p>
        </div>
      </div>

      <div className="assess-setting-row">
        <div>
          <strong>Workspace status</strong>
          <p>{humanize(workspace?.status)}</p>
        </div>
      </div>

      <div className="assess-setting-row">
        <div>
          <strong>Institution affiliation</strong>
          <p>
            {workspace?.institution_id
              ? "Institution-linked"
              : "Independent workspace"}
          </p>
        </div>
      </div>
    </div>
  );

  const renderAudit = () => (
    <div className="assess-panel">
      <div className="assess-panel-icon">
        <LockKeyhole size={25} />
      </div>

      <h2>Audit logs</h2>

      <p>
        Review workspace activity, administrative operations,
        examination lifecycle events and security-relevant actions.
      </p>

      <div className="assess-notice assess-notice-info">
        <AlertCircle size={17} />
        <span>
          The V2 database includes audit records. A complete audit
          interface requires the corresponding authorised audit-list
          API endpoint. No audit events are fabricated here.
        </span>
      </div>
    </div>
  );

  const renderTemplates = () => (
    <div className="assess-panel">
      <div className="assess-panel-icon">
        <FileCheck2 size={25} />
      </div>

      <h2>Assessment templates</h2>

      <p>
        Reusable examination structures, assessment blueprints,
        marking rubrics and configuration templates.
      </p>

      <div className="assess-notice assess-notice-info">
        <AlertCircle size={17} />
        <span>
          Template management requires the V2 template persistence
          and retrieval operations. The Creative Workspace includes
          examination blueprint assistance as a separate tool.
        </span>
      </div>
    </div>
  );

  /* =======================================================
     SECTION ROUTING
     ======================================================= */

  const renderSection = () => {
    switch (section) {
      case "overview":
        return renderOverview();

      case "assessments":
        return renderAssessments();

      case "examinations":
        return renderExaminations();

      case "banks":
        return renderBanks();

      case "questions":
        return renderQuestions();

      case "candidates":
        return renderCandidates();

      case "registrations":
        return renderRegistrations();

      case "sessions":
        return renderAttempts();

      case "monitoring":
        return renderMonitoring();

      case "exam-guard":
        return renderExamGuard();

      case "verification":
        return renderVerification();

      case "marking":
        return renderMarking();

      case "moderation":
        return renderModeration();

      case "results":
        return renderResults();

      case "analytics":
        return renderAnalytics();

      case "certificates":
        return renderCertificates();

      case "templates":
        return renderTemplates();

      case "creative":
        return renderCreative();

      case "team":
        return renderTeam();

      case "settings":
        return renderSettings();

      case "audit":
        return renderAudit();

      default:
        return renderOverview();
    }
  };

  /* =======================================================
     WORKSPACE EMPTY STATE
     ======================================================= */

  if (workspaceLoading) {
    return (
      <div className="assess-page">
        <LoadingState label="Loading your Assess workspaces..." />
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="assess-page">
        <section className="assess-welcome-banner">
          <div>
            <span>ARQLIQUE ASSESS V2</span>

            <h2>Start your independent assessment workspace.</h2>

            <p>
              You do not need an institution to use ARQLIQUE Assess.
              Create a personal workspace and manage your own
              assessments, question banks, candidates, examinations
              and results.
            </p>

            <button
              className="assess-button assess-button-primary"
              onClick={() => {
                setWorkspaceForm({
                  name: "My Assess Workspace",
                  workspace_type: "personal",
                });
                setShowWorkspaceDialog(true);
              }}
            >
              <Plus size={16} /> Create personal workspace
            </button>
          </div>

          <div className="assess-banner-icon">
            <GraduationCap size={75} />
          </div>
        </section>

        <div className="assess-panel">
          <h2>Other workspace types</h2>

          <p>
            You can also use Assess through an institution,
            organisation or examination body workspace when
            those options are relevant.
          </p>
        </div>

        {showWorkspaceDialog && renderWorkspaceDialog()}
      </div>
    );
  }

  /* =======================================================
     DIALOGS
     ======================================================= */

  function renderWorkspaceDialog() {
    return (
      <div
        className="assess-modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setShowWorkspaceDialog(false);
          }
        }}
      >
        <div className="assess-modal">
          <h2>Create Assess workspace</h2>

          <p>
            A personal workspace is independent of institution registration.
          </p>

          <label className="assess-form-field">
            Workspace name

            <input
              value={workspaceForm.name}
              onChange={(event) =>
                setWorkspaceForm((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
              placeholder="My Assess Workspace"
            />
          </label>

          <label className="assess-form-field">
            Workspace type

            <select
              value={workspaceForm.workspace_type}
              onChange={(event) =>
                setWorkspaceForm((current) => ({
                  ...current,
                  workspace_type: getWorkspaceKind(event.target.value),
                }))
              }
            >
              <option value="personal">Personal</option>
              <option value="organisation">Organisation</option>
              <option value="examination_body">Examination Body</option>
            </select>
          </label>

          <div className="assess-modal-actions">
            <button
              className="assess-button assess-button-secondary"
              onClick={() => setShowWorkspaceDialog(false)}
              disabled={creating}
            >
              Cancel
            </button>

            <button
              className="assess-button assess-button-primary"
              onClick={createWorkspace}
              disabled={creating}
            >
              {creating ? "Creating..." : "Create workspace"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const renderCreateDialog = () => {
    const title: Record<ResourceName, string> = {
      assessments: "Create assessment",
      banks: "Create question bank",
      questions: "Create question",
      candidates: "Add candidate",
      registrations: "Create registration",
      attempts: "Create attempt",
      results: "Create result",
      certificates: "Create certificate",
    };

    return (
      <div className="assess-modal-backdrop">
        <div className="assess-modal assess-create-modal">
          <h2>{title[createType]}</h2>

          <p>
            This record will belong to the selected{" "}
            {workspaceLabel(workspace!.workspace_type).toLowerCase()} workspace.
          </p>

          {(createType === "assessments" || createType === "banks") && (
            <>
              <label className="assess-form-field">
                Name

                <input
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder={
                    createType === "assessments"
                      ? "Assessment name"
                      : "Question bank name"
                  }
                />
              </label>

              <label className="assess-form-field">
                Description

                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Describe this resource..."
                />
              </label>
            </>
          )}

          {createType === "assessments" && (
            <>
              <label className="assess-form-field">
                Assessment type

                <select
                  value={form.assessment_type}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      assessment_type: event.target.value,
                    }))
                  }
                >
                  <option value="examination">Examination</option>
                  <option value="quiz">Quiz</option>
                  <option value="test">Test</option>
                  <option value="assignment">Assignment</option>
                  <option value="practice">Practice</option>
                </select>
              </label>

              <div className="assess-form-grid">
                <label className="assess-form-field">
                  Maximum score

                  <input
                    type="number"
                    min="1"
                    value={form.max_score}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        max_score: event.target.value,
                      }))
                    }
                  />
                </label>

                <label className="assess-form-field">
                  Duration (minutes)

                  <input
                    type="number"
                    min="1"
                    value={form.duration_minutes}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        duration_minutes: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <label className="assess-form-field">
                Pass percentage

                <input
                  type="number"
                  min="0"
                  max="100"
                  value={form.pass_percentage}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      pass_percentage: event.target.value,
                    }))
                  }
                />
              </label>
            </>
          )}

          {createType === "questions" && (
            <>
              <label className="assess-form-field">
                Question

                <textarea
                  rows={5}
                  value={form.question_text}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      question_text: event.target.value,
                    }))
                  }
                  placeholder="Enter your question..."
                />
              </label>

              <label className="assess-form-field">
                Question type

                <select
                  value={form.question_type}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      question_type: event.target.value,
                    }))
                  }
                >
                  <option value="multiple_choice">Multiple choice</option>
                  <option value="multiple_select">Multiple select</option>
                  <option value="true_false">True / False</option>
                  <option value="short_answer">Short answer</option>
                  <option value="essay">Essay</option>
                  <option value="structured">Structured response</option>
                </select>
              </label>

              <label className="assess-form-field">
                Points

                <input
                  type="number"
                  min="1"
                  value={form.points}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      points: event.target.value,
                    }))
                  }
                />
              </label>
            </>
          )}

          {createType === "candidates" && (
            <>
              <label className="assess-form-field">
                Full name

                <input
                  value={form.full_name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      full_name: event.target.value,
                    }))
                  }
                  placeholder="Candidate's full name"
                />
              </label>

              <label className="assess-form-field">
                Candidate reference

                <input
                  value={form.candidate_reference}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      candidate_reference: event.target.value,
                    }))
                  }
                  placeholder="Candidate reference"
                />
              </label>

              <label className="assess-form-field">
                Email address

                <input
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      email: event.target.value,
                    }))
                  }
                  placeholder="candidate@example.com"
                />
              </label>
            </>
          )}

          <div className="assess-modal-actions">
            <button
              className="assess-button assess-button-secondary"
              onClick={() => setShowCreateDialog(false)}
              disabled={creating}
            >
              Cancel
            </button>

            <button
              className="assess-button assess-button-primary"
              onClick={createResource}
              disabled={creating}
            >
              {creating ? (
                <>
                  <LoaderCircle size={16} />
                  Creating...
                </>
              ) : (
                <>
                  <Plus size={16} />
                  Create
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  /* =======================================================
     MAIN RENDER
     ======================================================= */

  return (
    <div className="assess-page assess-v2-page">
      <aside
        className={`assess-v2-sidebar ${
          sidebarOpen ? "open" : ""
        }`}
      >
        <div className="assess-v2-brand">
          <div className="assess-v2-brand-icon">
            <GraduationCap size={23} />
          </div>

          <div>
            <strong>ARQLIQUE</strong>
            <span>ASSESS V2</span>
          </div>

          <button
            className="assess-v2-close-sidebar"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={19} />
          </button>
        </div>

        <div className="assess-v2-workspace-selector">
          <span>ACTIVE WORKSPACE</span>

          <select
            value={workspace.id}
            onChange={(event) => changeWorkspace(event.target.value)}
            aria-label="Select Assess workspace"
          >
            {workspaces.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          <small>
            {workspaceLabel(workspace.workspace_type)}
          </small>

          <button
            type="button"
            onClick={() => {
              setWorkspaceForm({
                name: "",
                workspace_type: "personal",
              });
              setShowWorkspaceDialog(true);
            }}
          >
            <Plus size={14} />
            New workspace
          </button>
        </div>

        <nav className="assess-v2-navigation">
          {NAVIGATION.map((group) => (
            <div className="assess-v2-nav-group" key={group.heading}>
              <span className="assess-v2-nav-heading">
                {group.heading}
              </span>

              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      section === item.id
                        ? "active"
                        : ""
                    }
                    onClick={() => {
                      setSection(item.id);
                      setSearch("");
                      setSidebarOpen(false);
                      setSelectedRecord(null);
                    }}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                    {section === item.id && (
                      <ChevronRight size={15} />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="assess-v2-sidebar-footer">
          <div className="assess-v2-security">
            <ShieldCheck size={17} />

            <div>
              <strong>Workspace protected</strong>
              <span>Access-controlled operations</span>
            </div>
          </div>

          <span>ARQLIQUE ASSESS · V2</span>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          className="assess-v2-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <main className="assess-v2-main">
        <header className="assess-v2-topbar">
          <div className="assess-v2-topbar-left">
            <button
              className="assess-v2-menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div>
              <span>ARQLIQUE / ASSESS</span>
              <h1>{SECTION_TITLES[section]}</h1>
            </div>
          </div>

          <div className="assess-v2-topbar-actions">
            <span className={`assess-v2-connection ${online ? "online" : "offline"}`}>
              {online ? <Wifi size={15} /> : <WifiOff size={15} />}
              {online ? "Connected" : "Offline"}
            </span>

            <button
              className="assess-v2-refresh"
              onClick={() => {
                void loadDashboard();
              }}
              disabled={loading}
              aria-label="Refresh Assess data"
            >
              <RefreshCw
                size={17}
                className={loading ? "assess-spinning" : ""}
              />
            </button>
          </div>
        </header>

        <div className="assess-v2-content">
          {notice && (
            <NoticeBanner
              notice={notice}
              onClose={() => setNotice(null)}
            />
          )}

          <div className="assess-v2-context">
            <div>
              <span>WORKSPACE</span>
              <strong>{workspace.name}</strong>
              <small>{workspaceLabel(workspace.workspace_type)}</small>
            </div>

            <div className="assess-v2-context-badge">
              {workspace.institution_id
                ? "Institution linked"
                : "Independent workspace"}
            </div>
          </div>

          {loading && section === "overview" ? (
            <LoadingState label="Loading your Assess workspace..." />
          ) : (
            renderSection()
          )}

          {selectedRecord && (
            <div className="assess-modal-backdrop">
              <div className="assess-modal">
                <div className="assess-section-heading">
                  <div>
                    <h2>Record details</h2>
                    <p>Workspace record information.</p>
                  </div>

                  <button
                    className="assess-icon-button"
                    onClick={() => setSelectedRecord(null)}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="assess-record-details">
                  {Object.entries(selectedRecord).map(([key, value]) => (
                    <div key={key}>
                      <span>{humanize(key)}</span>
                      <strong>
                        {typeof value === "object"
                          ? JSON.stringify(value)
                          : String(value ?? "—")}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="assess-v2-footer">
          <span>
            <GraduationCap size={17} />
            ARQLIQUE Assess
          </span>

          <span>
            Independent and institution-integrated assessment
          </span>
        </footer>
      </main>

      {showWorkspaceDialog && renderWorkspaceDialog()}
      {showCreateDialog && renderCreateDialog()}
    </div>
  );
}
