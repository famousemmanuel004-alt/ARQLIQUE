import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  GraduationCap,
  Headphones,
  Library,
  MonitorUp,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  StickyNote,
  Wallet,
  Users,
  Video,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { apiRequest } from "../lib/api/client";
import { useWorkspace } from "../contexts/WorkspaceContext";
import LearnLiveRoom, { type LearnLiveMode } from "./LearnLiveRoom";
import "./learn.css";
import "./learn-live.css";
import "./learn-enhancements.css";

type Tab = "overview" | "courses" | "materials" | "enrollments" | "classrooms" | "notes" | "creative" | "earnings";
type Notice = { type: "success" | "error" | "info"; message: string };
type ModalKind = "workspace" | "course" | "module" | "lesson" | "material" | "enrollment" | "class" | null;
type JsonObject = Record<string, unknown>;

type LearnWorkspace = {
  id: string;
  product: "learn";
  workspace_type: "personal" | "organisation";
  name: string;
  status: string;
  role: string;
  created_at?: string;
};

type ActiveScope = {
  kind: "institution" | "workspace";
  id: string;
  name: string;
  role: string | null;
  institution_id?: string;
  workspace_id?: string;
};

type Course = {
  id: string;
  institution_id?: string | null;
  workspace_id?: string | null;
  title: string;
  code?: string | null;
  description?: string | null;
  course_type: string;
  status: string;
  thumbnail_url?: string | null;
  estimated_duration_minutes?: number | null;
  is_public?: boolean;
  is_active: boolean;
  created_at: string;
};

type Module = {
  id: string;
  course_id: string;
  title: string;
  description?: string | null;
  module_order: number;
  is_active: boolean;
};

type Lesson = {
  id: string;
  module_id: string;
  title: string;
  description?: string | null;
  lesson_type: string;
  lesson_order: number;
  content?: string | null;
  video_url?: string | null;
  estimated_duration_minutes?: number | null;
  is_preview?: boolean;
  is_required?: boolean;
  is_active: boolean;
};

type Material = {
  id: string;
  institution_id?: string | null;
  workspace_id?: string | null;
  course_id?: string | null;
  module_id?: string | null;
  lesson_id?: string | null;
  title: string;
  description?: string | null;
  material_type: string;
  storage_path?: string | null;
  external_url?: string | null;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  is_downloadable?: boolean;
  created_at: string;
  is_active: boolean;
};

type Enrollment = {
  id: string;
  institution_id?: string | null;
  workspace_id?: string | null;
  course_id: string;
  user_id: string;
  enrollment_status: string;
  enrolled_at?: string;
  started_at?: string | null;
  completed_at?: string | null;
};

type LessonProgress = {
  id: string;
  enrollment_id: string;
  lesson_id: string;
  status: "not_started" | "in_progress" | "completed";
  progress_percent: number;
  time_spent_seconds: number;
  first_started_at?: string | null;
  last_accessed_at?: string | null;
  completed_at?: string | null;
};

type EnrollmentProgressView = {
  enrollment: Enrollment;
  progress: LessonProgress[];
};

type ProgressWriteResult = {
  progress: LessonProgress;
  enrollment: Enrollment;
  course_completed: boolean;
  completion?: unknown;
};

type LiveClass = {
  id: string;
  institution_id?: string | null;
  workspace_id?: string | null;
  title: string;
  description?: string | null;
  mode: LearnLiveMode;
  status: "scheduled" | "live" | "ended" | "cancelled";
  scheduled_start_at: string;
  scheduled_end_at?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  max_participants: number;
  allow_screen_share: boolean;
  created_by: string;
};

type JoinToken = {
  token: string;
  server_url: string;
  room_name: string;
  class_id: string;
  mode: LearnLiveMode;
  participant_role: string;
  can_publish: boolean;
  can_screen_share: boolean;
};

const BASE = "/api/v1/learn";
const INTEGRATION_DISPATCH = "/v1/integration/dispatch";

/** Get a current session token from the same client used by ARQLIQUE auth. */
async function getAuthenticatedAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new Error(`Unable to verify your ARQLIQUE session: ${error.message}`);
  }

  let session = data.session;
  const now = Math.floor(Date.now() / 1000);
  const needsRefresh = !session ||
    (typeof session.expires_at === "number" && session.expires_at <= now + 60);

  if (needsRefresh) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) {
      throw new Error(
        "Authentication required. Your ARQLIQUE session is missing or expired. Sign out, sign in again, and retry.",
      );
    }
    session = refreshed.data.session;
  }

  if (!session?.access_token) {
    throw new Error("Authentication required. Sign in to ARQLIQUE before continuing.");
  }

  return session.access_token;
}

function errorMessage(value: unknown): string {
  if (value instanceof Error) return value.message;
  return "Something went wrong. Please try again.";
}

function unwrap<T>(value: unknown): T {
  let current: unknown = value;

  // Integration wraps the destination response in `data`; the destination
  // Learn handler may itself return { success, data }. Unwrap both layers.
  for (let depth = 0; depth < 4; depth += 1) {
    if (current && typeof current === "object" && "success" in current &&
      (current as { success?: boolean }).success === false) {
      const errorValue = (current as { error?: unknown }).error;
      if (typeof errorValue === "string") throw new Error(errorValue);
      if (errorValue && typeof errorValue === "object" && "message" in errorValue) {
        throw new Error(String((errorValue as { message?: unknown }).message ?? "The request could not be completed."));
      }
      throw new Error("The request could not be completed.");
    }

    if (current && typeof current === "object" && "data" in current) {
      current = (current as { data: unknown }).data;
      continue;
    }
    break;
  }

  return current as T;
}

async function api<T>(path: string, method: "GET" | "POST" | "PATCH" = "GET", body?: JsonObject): Promise<T> {
  const accessToken = await getAuthenticatedAccessToken();
  const targetUrl = new URL(path, window.location.origin);
  const institutionId =
    (typeof body?.institution_id === "string" ? body.institution_id : null) ??
    targetUrl.searchParams.get("institution_id");

  const dispatchBody: Record<string, unknown> = {
    source_product: "learn",
    target_product: "learn",
    method,
    path: `${targetUrl.pathname}${targetUrl.search}`,
    ...(body ? { payload: body } : {}),
    ...(institutionId ? { institution_id: institutionId } : {}),
    ...(method !== "GET" ? { confirmed: true } : {}),
  };

  const result = await apiRequest(INTEGRATION_DISPATCH, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(dispatchBody),
  });

  return unwrap<T>(result);
}

function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params.toString();
}

function scopeQuery(scope: ActiveScope): string {
  return queryString(scope.kind === "institution"
    ? { institution_id: scope.id }
    : { workspace_id: scope.id });
}

function scopeBody(scope: ActiveScope): Record<string, string> {
  return scope.kind === "institution"
    ? { institution_id: scope.id }
    : { workspace_id: scope.id };
}

function formatDate(value?: string | null): string {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function formatDuration(value?: number | null): string {
  if (!value || value <= 0) return "Duration not set";
  const hours = Math.floor(value / 60);
  const mins = value % 60;
  return hours ? `${hours}h${mins ? ` ${mins}m` : ""}` : `${mins} min`;
}

function titleCase(value: string): string {
  return value.replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatFileSize(bytes?: number | null): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function roleIsStaff(role?: string | null): boolean {
  return ["owner", "admin", "instructor", "teacher", "institution_admin", "super_admin"].includes(role ?? "");
}

function readDateTimeLocal(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function LearnPage() {
  const { workspace, selectWorkspace } = useWorkspace();
  const [learnWorkspaces, setLearnWorkspaces] = useState<LearnWorkspace[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [courses, setCourses] = useState<Course[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [lessons, setLessons] = useState<Record<string, Lesson[]>>({});
  const [materials, setMaterials] = useState<Material[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [progressView, setProgressView] = useState<EnrollmentProgressView | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);
  const [lessonProgress, setLessonProgress] = useState<LessonProgress[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [lessonOpenedAt, setLessonOpenedAt] = useState<number | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [roomSession, setRoomSession] = useState<JoinToken | null>(null);
  const [roomTitle, setRoomTitle] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);

  const activeScope = useMemo<ActiveScope | null>(() => {
    if (workspace.kind === "institution") {
      const id = workspace.institutionId || workspace.id;
      if (!id) return null;
      return {
        kind: "institution",
        id,
        institution_id: id,
        name: workspace.name || "Institution workspace",
        role: workspace.role,
      };
    }

    if ((workspace.kind === "personal" || workspace.kind === "organisation") && workspace.id) {
      const selected = learnWorkspaces.find((item) => item.id === workspace.id && item.status === "active");
      if (selected) {
        return {
          kind: "workspace",
          id: selected.id,
          workspace_id: selected.id,
          name: selected.name,
          role: selected.role,
        };
      }
    }

    return null;
  }, [workspace, learnWorkspaces]);

  const isStaff = roleIsStaff(activeScope?.role);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId) ?? null,
    [courses, selectedCourseId],
  );
  const activeEnrollment = useMemo(
    () => !isStaff
      ? enrollments.find((item) => item.course_id === selectedCourseId && item.enrollment_status === "active") ?? null
      : null,
    [enrollments, selectedCourseId, isStaff],
  );
  const selectedLesson = useMemo(
    () => Object.values(lessons).flat().find((lesson) => lesson.id === selectedLessonId) ?? null,
    [lessons, selectedLessonId],
  );
  const lessonProgressById = useMemo(
    () => new Map(lessonProgress.map((item) => [item.lesson_id, item])),
    [lessonProgress],
  );
  const totalLessons = useMemo(
    () => Object.values(lessons).reduce((sum, entries) => sum + entries.length, 0),
    [lessons],
  );
  const activeEnrollments = useMemo(
    () => enrollments.filter((item) => item.enrollment_status === "active").length,
    [enrollments],
  );
  const publishedCourses = useMemo(
    () => courses.filter((item) => item.status === "published" && item.is_active).length,
    [courses],
  );
  const filteredCourses = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return courses;
    return courses.filter((course) => [course.title, course.code, course.description, course.course_type, course.status]
      .filter(Boolean).some((field) => String(field).toLowerCase().includes(needle)));
  }, [courses, search]);

  const notify = useCallback((type: Notice["type"], message: string) => {
    setNotice({ type, message });
  }, []);

  const loadWorkspaces = useCallback(async () => {
    const result = await api<LearnWorkspace[]>(`${BASE}/workspaces`);
    setLearnWorkspaces(Array.isArray(result) ? result : []);
  }, []);

  const loadCore = useCallback(async (scope: ActiveScope) => {
    const q = scopeQuery(scope);
    const [courseResult, materialResult, enrollmentResult, classResult] = await Promise.allSettled([
      api<Course[]>(`${BASE}/courses?${q}`),
      api<Material[]>(`${BASE}/materials?${q}`),
      api<Enrollment[]>(`${BASE}/enrollments?${q}`),
      api<LiveClass[]>(`${BASE}/live-classes?${q}`),
    ]);

    if (courseResult.status === "fulfilled") {
      const records = Array.isArray(courseResult.value) ? courseResult.value : [];
      setCourses(records);
      setSelectedCourseId((current) => current && records.some((item) => item.id === current) ? current : "");
    } else {
      setCourses([]);
      throw courseResult.reason;
    }
    setMaterials(materialResult.status === "fulfilled" && Array.isArray(materialResult.value) ? materialResult.value : []);
    setEnrollments(enrollmentResult.status === "fulfilled" && Array.isArray(enrollmentResult.value) ? enrollmentResult.value : []);
    setClasses(classResult.status === "fulfilled" && Array.isArray(classResult.value) ? classResult.value : []);

    const failures = [materialResult, enrollmentResult, classResult].filter((item) => item.status === "rejected");
    if (failures.length) notify("info", "Some Learn sections could not be loaded. The available sections are still shown.");
  }, [notify]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setNotice(null);
    try {
      await loadWorkspaces();
      if (activeScope) await loadCore(activeScope);
      else {
        setCourses([]);
        setModules([]);
        setLessons({});
        setMaterials([]);
        setEnrollments([]);
        setClasses([]);
      }
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeScope, loadCore, loadWorkspaces, notify]);

  useEffect(() => {
    let cancelled = false;
    const initialise = async () => {
      try {
        const result = await api<LearnWorkspace[]>(`${BASE}/workspaces`);
        if (!cancelled) setLearnWorkspaces(Array.isArray(result) ? result : []);
      } catch (error) {
        if (!cancelled) notify("error", errorMessage(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void initialise();
    return () => { cancelled = true; };
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    if (!activeScope) {
      setCourses([]);
      setMaterials([]);
      setEnrollments([]);
      setClasses([]);
      setModules([]);
      setLessons({});
      return;
    }
    setLoading(true);
    const load = async () => {
      try {
        const q = scopeQuery(activeScope);
        const results = await Promise.allSettled([
          api<Course[]>(`${BASE}/courses?${q}`),
          api<Material[]>(`${BASE}/materials?${q}`),
          api<Enrollment[]>(`${BASE}/enrollments?${q}`),
          api<LiveClass[]>(`${BASE}/live-classes?${q}`),
        ]);
        if (cancelled) return;
        const courseResult = results[0];
        if (courseResult.status === "rejected") throw courseResult.reason;
        setCourses(Array.isArray(courseResult.value) ? courseResult.value : []);
        setMaterials(results[1].status === "fulfilled" && Array.isArray(results[1].value) ? results[1].value : []);
        setEnrollments(results[2].status === "fulfilled" && Array.isArray(results[2].value) ? results[2].value : []);
        setClasses(results[3].status === "fulfilled" && Array.isArray(results[3].value) ? results[3].value : []);
        if (results.slice(1).some((item) => item.status === "rejected")) {
          notify("info", "Some Learn information could not be loaded. Check the relevant permissions and API route.");
        }
      } catch (error) {
        if (!cancelled) notify("error", errorMessage(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [activeScope, notify]);

  const loadCourseContent = useCallback(async (courseId: string) => {
    if (!activeScope || !courseId) return;
    setDetailLoading(true);
    try {
      const q = queryString({ ...scopeBody(activeScope), course_id: courseId });
      const loadedModules = await api<Module[]>(`${BASE}/modules?${q}`);
      const moduleList = Array.isArray(loadedModules) ? loadedModules : [];
      setModules(moduleList);
      const lessonResults = await Promise.all(moduleList.map(async (module) => {
        const lessonQuery = queryString({ ...scopeBody(activeScope), module_id: module.id });
        const items = await api<Lesson[]>(`${BASE}/lessons?${lessonQuery}`).catch(() => []);
        return [module.id, Array.isArray(items) ? items : []] as const;
      }));
      setLessons(Object.fromEntries(lessonResults));
    } catch (error) {
      notify("error", errorMessage(error));
      setModules([]);
      setLessons({});
    } finally {
      setDetailLoading(false);
    }
  }, [activeScope, notify]);

  useEffect(() => {
    if (selectedCourseId && activeScope) void loadCourseContent(selectedCourseId);
    else {
      setModules([]);
      setLessons({});
    }
  }, [selectedCourseId, activeScope, loadCourseContent]);

  useEffect(() => {
    let cancelled = false;
    if (!activeScope || isStaff || !activeEnrollment) {
      setLessonProgress([]);
      return () => { cancelled = true; };
    }
    const q = queryString({ ...scopeBody(activeScope), enrollment_id: activeEnrollment.id });
    void api<EnrollmentProgressView>(`${BASE}/progress?${q}`)
      .then((result) => {
        if (!cancelled) setLessonProgress(Array.isArray(result.progress) ? result.progress : []);
      })
      .catch((error) => {
        if (!cancelled) notify("error", errorMessage(error));
      });
    return () => { cancelled = true; };
  }, [activeScope, isStaff, activeEnrollment, notify]);

  const openModal = (kind: Exclude<ModalKind, null>, initial: Record<string, string> = {}) => {
    setForm(initial);
    setModal(kind);
  };

  const setField = (field: string, value: string) => setForm((current) => ({ ...current, [field]: value }));

  const enrollInCourse = async (course: Course) => {
    if (!activeScope || isStaff) return;
    setSaving(true);
    try {
      await api<Enrollment>(`${BASE}/enrollments?${scopeQuery(activeScope)}`, "POST", {
        ...scopeBody(activeScope),
        course_id: course.id,
      });
      const updated = await api<Enrollment[]>(`${BASE}/enrollments?${scopeQuery(activeScope)}`);
      setEnrollments(Array.isArray(updated) ? updated : []);
      notify("success", `You are enrolled in ${course.title}.`);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const recordLessonProgress = async (lesson: Lesson, status: "in_progress" | "completed") => {
    if (!activeScope || !activeEnrollment || isStaff) return;
    setSaving(true);
    try {
      const result = await api<ProgressWriteResult>(`${BASE}/progress?${scopeQuery(activeScope)}`, "POST", {
        ...scopeBody(activeScope),
        enrollment_id: activeEnrollment.id,
        lesson_id: lesson.id,
        status,
        progress_percent: status === "completed" ? 100 : 0,
        time_spent_seconds: (lessonProgressById.get(lesson.id)?.time_spent_seconds ?? 0) +
          (status === "completed" && lessonOpenedAt !== null
            ? Math.max(0, Math.floor((Date.now() - lessonOpenedAt) / 1000))
            : 0),
      });
      setLessonProgress((current) => [
        result.progress,
        ...current.filter((item) => item.lesson_id !== result.progress.lesson_id),
      ]);
      setEnrollments((current) => current.map((item) =>
        item.id === result.enrollment.id ? result.enrollment : item
      ));
      if (result.course_completed) {
        notify("success", "Course completed. Your learning progress has been saved.");
      } else if (status === "completed") {
        notify("success", "Lesson marked as complete.");
      }
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const selectLearnWorkspace = (item: LearnWorkspace) => {
    selectWorkspace({
      kind: item.workspace_type,
      id: item.id,
      name: item.name,
      role: item.role,
    });
    setNotice({ type: "success", message: `${item.name} selected.` });
  };

  const saveModal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeScope && modal !== "workspace") return;
    setSaving(true);
    try {
      if (modal === "workspace") {
        const workspaceType = form.workspace_type === "organisation" ? "organisation" : "personal";
        const created = await api<LearnWorkspace>(`${BASE}/workspaces`, "POST", {
          workspace_type: workspaceType,
          name: form.name?.trim(),
          ...(workspaceType === "organisation" && form.organisation_name?.trim()
            ? { organisation_name: form.organisation_name.trim() }
            : {}),
        });
        await loadWorkspaces();
        selectWorkspace({ kind: workspaceType, id: created.id, name: created.name, role: "owner" });
        setModal(null);
        notify("success", "Your Learn workspace is ready.");
      } else if (modal === "course" && activeScope) {
        const created = await api<Course>(`${BASE}/courses?${scopeQuery(activeScope)}`, "POST", {
          ...scopeBody(activeScope),
          title: form.title?.trim(),
          code: form.code?.trim() || null,
          course_type: form.course_type || "course",
          description: form.description?.trim() || null,
          estimated_duration_minutes: form.estimated_duration_minutes ? Number(form.estimated_duration_minutes) : null,
          status: "draft",
        });
        setModal(null);
        setSelectedCourseId(created.id);
        setTab("courses");
        await loadCore(activeScope);
        notify("success", "Course created as a draft.");
      } else if (modal === "module" && activeScope && selectedCourseId) {
        await api(`${BASE}/modules?${queryString({ ...scopeBody(activeScope), course_id: selectedCourseId })}`, "POST", {
          title: form.title?.trim(),
          description: form.description?.trim() || null,
          module_order: modules.length + 1,
        });
        setModal(null);
        await loadCourseContent(selectedCourseId);
        notify("success", "Module added.");
      } else if (modal === "lesson" && activeScope && form.module_id) {
        const moduleLessons = lessons[form.module_id] ?? [];
        await api(`${BASE}/lessons?${queryString({ ...scopeBody(activeScope), module_id: form.module_id })}`, "POST", {
          title: form.title?.trim(),
          lesson_type: form.lesson_type || "text",
          description: form.description?.trim() || null,
          content: form.content?.trim() || null,
          video_url: form.video_url?.trim() || null,
          lesson_order: moduleLessons.length + 1,
        });
        setModal(null);
        await loadCourseContent(selectedCourseId);
        notify("success", "Lesson added.");
      } else if (modal === "material" && activeScope) {
        const title = form.title?.trim();
        const materialType = form.material_type || "document";
        const externalUrl = form.external_url?.trim() || null;

        if (!title) throw new Error("Enter a title for this learning material.");
        if (!externalUrl) {
          throw new Error(
            "File upload is not enabled until a secure Learn upload action is registered in Integration. Provide an external resource URL for now.",
          );
        }
        if (materialType === "link" && !externalUrl) {
          throw new Error("Enter the external resource URL.");
        }
        if (activeScope.kind === "workspace" && !form.course_id) {
          throw new Error("Select a course. Standalone materials must currently be attached to a Learn course.");
        }

        const createdMaterial = await api<Material>(
          `${BASE}/materials?${scopeQuery(activeScope)}`,
          "POST",
          {
            ...scopeBody(activeScope),
            title,
            description: form.description?.trim() || null,
            material_type: materialType,
                        storage_path: null,
            external_url: externalUrl,
            mime_type: null,
            file_size_bytes: null,
            is_downloadable: false,
            course_id: form.course_id || null,
            module_id: form.module_id || null,
            lesson_id: form.lesson_id || null,
          },
        );

        setMaterials((current) => [
          createdMaterial,
          ...current.filter((item) => item.id !== createdMaterial.id),
        ]);
        setModal(null);
        notify("success", "External learning resource saved.");
      } else if (modal === "enrollment" && activeScope) {
        if (!form.course_id) throw new Error("Select a course.");
        await api(`${BASE}/enrollments?${scopeQuery(activeScope)}`, "POST", {
          ...scopeBody(activeScope),
          course_id: form.course_id,
          ...(form.user_id?.trim() ? { user_id: form.user_id.trim() } : {}),
        });
        setModal(null);
        setEnrollments(await api<Enrollment[]>(`${BASE}/enrollments?${scopeQuery(activeScope)}`));
        notify("success", "Enrolment created.");
      } else if (modal === "class" && activeScope) {
        const start = readDateTimeLocal(form.scheduled_start_at || "");
        const end = readDateTimeLocal(form.scheduled_end_at || "");
        if (!start) throw new Error("Choose a valid class start date and time.");
        const created = await api<LiveClass>(`${BASE}/live-classes`, "POST", {
          ...scopeBody(activeScope),
          course_id: form.course_id || null,
          title: form.title?.trim(),
          description: form.description?.trim() || null,
          mode: form.mode || "conference",
          scheduled_start_at: start,
          scheduled_end_at: end,
          max_participants: form.max_participants ? Number(form.max_participants) : 100,
          allow_screen_share: form.allow_screen_share !== "false",
        });
        setModal(null);
        setClasses(await api<LiveClass[]>(`${BASE}/live-classes?${scopeQuery(activeScope)}`));
        notify("success", `Class scheduled: ${created.title}`);
      }
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const updateCourse = async (course: Course, updates: JsonObject) => {
    if (!activeScope) return;
    setSaving(true);
    try {
      await api(`${BASE}/courses/${course.id}?${scopeQuery(activeScope)}`, "PATCH", updates);
      await loadCore(activeScope);
      notify("success", "Course updated.");
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleLesson = async (lesson: Lesson) => {
    if (!activeScope || !selectedCourseId) return;
    setSaving(true);
    try {
      await api(`${BASE}/lessons/${lesson.id}?${scopeQuery(activeScope)}`, "PATCH", { is_active: !lesson.is_active });
      await loadCourseContent(selectedCourseId);
      notify("success", lesson.is_active ? "Lesson deactivated." : "Lesson activated.");
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const viewEnrollmentProgress = async (enrollment: Enrollment) => {
    if (!activeScope) return;
    setProgressLoading(true);
    setProgressView(null);
    try {
      const q = queryString({
        ...scopeBody(activeScope),
        enrollment_id: enrollment.id,
      });
      const result = await api<EnrollmentProgressView>(`${BASE}/progress?${q}`);
      setProgressView(result);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setProgressLoading(false);
    }
  };

  const joinClass = async (item: LiveClass) => {
    if (!activeScope) return;
    setSaving(true);
    try {
      const token = await api<JoinToken>(`${BASE}/live-classes/${item.id}/join-token?${scopeQuery(activeScope)}`, "POST", scopeBody(activeScope));
      setRoomTitle(item.title);
      setRoomSession(token);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const manageClass = async (item: LiveClass, action: "start" | "end") => {
    if (!activeScope) return;
    setSaving(true);
    try {
      await api(`${BASE}/live-classes/${item.id}/${action}?${scopeQuery(activeScope)}`, "POST", scopeBody(activeScope));
      setClasses(await api<LiveClass[]>(`${BASE}/live-classes?${scopeQuery(activeScope)}`));
      notify("success", action === "start" ? "Class is now live." : "Class has ended.");
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const renderNotice = () => notice ? (
    <div className={`learn-notice learn-notice-${notice.type}`} role="status">
      {notice.type === "success" ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
      <span>{notice.message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={16} /></button>
    </div>
  ) : null;

  if (roomSession) {
    return (
      <div className="learn-page">
        <LearnLiveRoom
          token={roomSession.token}
          serverUrl={roomSession.server_url}
          title={roomTitle}
          mode={roomSession.mode}
          canPublish={roomSession.can_publish}
          canScreenShare={roomSession.can_screen_share}
          onLeave={() => setRoomSession(null)}
          onError={(message) => notify("error", message)}
        />
      </div>
    );
  }

  if (!activeScope) {
    return (
      <div className="learn-page">
        <div className="learn-header">
          <div className="learn-heading">
            <div className="learn-eyebrow">ARQLIQUE <span>/</span> LEARN</div>
            <h1>Your learning workspace</h1>
            <p>Use Learn independently or connect it to an institution.</p>
          </div>
          <button type="button" className="learn-button learn-button-secondary" onClick={() => void refresh()} disabled={refreshing}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
        {renderNotice()}
        <div className="learn-scope-layout">
          <section className="learn-scope-card learn-scope-primary">
            <div className="learn-scope-icon"><GraduationCap size={28} /></div>
            <span className="learn-live-room-kicker">INDEPENDENT LEARNING</span>
            <h2>Create your Learn workspace</h2>
            <p>Build courses, publish learning materials, enrol learners and run virtual classes without needing an institution.</p>
            <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("workspace", { workspace_type: "personal" })}>
              <Plus size={16} /> Create workspace
            </button>
          </section>
          <section className="learn-scope-card">
            <div className="learn-panel-header">
              <div><h3>Your Learn workspaces</h3><p>Select an existing personal or organisation workspace.</p></div>
            </div>
            {learnWorkspaces.length ? (
              <div className="learn-workspace-list">
                {learnWorkspaces.map((item) => (
                  <button type="button" key={item.id} className="learn-workspace-option" onClick={() => selectLearnWorkspace(item)}>
                    <span className="learn-workspace-avatar">{item.workspace_type === "organisation" ? <Users size={19} /> : <GraduationCap size={19} />}</span>
                    <span><strong>{item.name}</strong><small>{titleCase(item.workspace_type)} · {titleCase(item.role || "member")}</small></span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="learn-inline-empty"><Library size={25} /><strong>No independent workspaces yet</strong><span>Create one to start learning independently.</span></div>
            )}
          </section>
          <section className="learn-scope-card learn-scope-institution">
            <div className="learn-scope-icon"><BookOpen size={25} /></div>
            <h3>Institutional learning</h3>
            <p>Switch to an institution using the shared ARQLIQUE workspace selector. Learn will then use that institution's membership and academic context.</p>
            <span className="learn-scope-note">Institution selection is managed by the shared workspace system.</span>
          </section>
        </div>
        {modal === "workspace" && (
          <div className="learn-modal-backdrop" role="presentation">
            <form className="learn-modal" onSubmit={saveModal}>
              <div className="learn-form-header"><div><h3>Create a Learn workspace</h3><p>Choose whether this workspace is personal or for an organisation.</p></div><button type="button" className="learn-icon-button" onClick={() => setModal(null)} aria-label="Close"><X size={19} /></button></div>
              <label>Workspace name *<input required maxLength={120} value={form.name ?? ""} onChange={(event) => setField("name", event.target.value)} placeholder="e.g. My Learning Studio" /></label>
              <label>Workspace type<select value={form.workspace_type ?? "personal"} onChange={(event) => setField("workspace_type", event.target.value)}><option value="personal">Personal</option><option value="organisation">Organisation</option></select></label>
              {form.workspace_type === "organisation" && <label>Organisation name<input value={form.organisation_name ?? ""} onChange={(event) => setField("organisation_name", event.target.value)} maxLength={120} /></label>}
              <div className="learn-form-actions"><button type="button" className="learn-button learn-button-secondary" onClick={() => setModal(null)}>Cancel</button><button className="learn-button learn-button-primary" disabled={saving}>{saving ? "Creating..." : "Create workspace"}</button></div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="learn-page">
      <div className="learn-header">
        <div className="learn-heading">
          <div className="learn-eyebrow">ARQLIQUE <span>/</span> LEARN</div>
          <h1>Learning, without boundaries.</h1>
          <p>Courses, learning resources and live teaching in one connected environment.</p>
          <div className="learn-active-workspace"><span className="learn-live-dot" /><span>{activeScope.name}</span><small>{activeScope.kind === "institution" ? "Institution" : "Independent workspace"}</small><ChevronDown size={14} /></div>
        </div>
        <div className="learn-header-actions">
          <button type="button" className="learn-button learn-button-secondary" onClick={() => void refresh()} disabled={refreshing}><RefreshCw size={16} className={refreshing ? "learn-spinning" : ""} />Refresh</button>
          {isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("course", { course_type: "course" })}><Plus size={17} />Create course</button>}
        </div>
      </div>
      {renderNotice()}

      <div className="learn-tabs learn-tabs-modern">
        <button type="button" className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}><GraduationCap size={16} />Overview</button>
        <button type="button" className={tab === "courses" ? "active" : ""} onClick={() => setTab("courses")}><BookOpen size={16} />Courses<span className="learn-tab-count">{courses.length}</span></button>
        <button type="button" className={tab === "materials" ? "active" : ""} onClick={() => setTab("materials")}><Library size={16} />Materials<span className="learn-tab-count">{materials.length}</span></button>
        <button type="button" className={tab === "enrollments" ? "active" : ""} onClick={() => setTab("enrollments")}><Users size={16} />Enrolments<span className="learn-tab-count">{enrollments.length}</span></button>
        <button type="button" className={tab === "classrooms" ? "active" : ""} onClick={() => setTab("classrooms")}><Video size={16} />Live classrooms<span className="learn-tab-count">{classes.filter((item) => item.status === "live").length}</span></button>
        <button type="button" className={tab === "notes" ? "active" : ""} onClick={() => setTab("notes")}><StickyNote size={16} />My notes</button>
        <button type="button" className={tab === "creative" ? "active" : ""} onClick={() => setTab("creative")}><Sparkles size={16} />Creative workspace</button>
        <button type="button" className={tab === "earnings" ? "active" : ""} onClick={() => setTab("earnings")}><Wallet size={16} />Creator earnings</button>
      </div>

      {loading ? (
        <div className="learn-loading"><div className="learn-loader" /><span>Loading {activeScope.name}...</span></div>
      ) : tab === "overview" ? (
        <section className="learn-overview">
          <div className="learn-welcome-card learn-welcome-modern">
            <div>
              <div className="learn-welcome-label">YOUR LEARNING ENVIRONMENT</div>
              <h2>Teach, learn and connect in real time.</h2>
              <p>Build structured courses and bring learning to life with interactive classrooms, audio sessions, broadcasts and screen sharing.</p>
              <button type="button" className="learn-button learn-button-light" onClick={() => setTab("classrooms")}>Explore live classrooms <ChevronRight size={16} /></button>
            </div>
            <div className="learn-welcome-icon"><Video size={70} strokeWidth={1.2} /></div>
          </div>
          <div className="learn-stat-grid">
            <div className="learn-stat-card"><div className="learn-stat-icon learn-stat-blue"><BookOpen size={21} /></div><div><span>Total courses</span><strong>{courses.length}</strong><small>In this workspace</small></div></div>
            <div className="learn-stat-card"><div className="learn-stat-icon learn-stat-green"><CheckCircle2 size={21} /></div><div><span>Published courses</span><strong>{publishedCourses}</strong><small>Available to learners</small></div></div>
            <div className="learn-stat-card"><div className="learn-stat-icon learn-stat-purple"><Layers3Icon /></div><div><span>Lessons</span><strong>{totalLessons}</strong><small>In selected course</small></div></div>
            <div className="learn-stat-card"><div className="learn-stat-icon learn-stat-orange"><Users size={21} /></div><div><span>Active enrolments</span><strong>{activeEnrollments}</strong><small>Visible in this scope</small></div></div>
          </div>
          <div className="learn-overview-grid">
            <div className="learn-panel"><div className="learn-panel-header"><div><h3>Recent courses</h3><p>Your latest learning programmes.</p></div><button type="button" className="learn-text-button" onClick={() => setTab("courses")}>View courses <ChevronRight size={15} /></button></div>
              {courses.length ? <div className="learn-recent-list">{courses.slice(0, 5).map((course) => <button type="button" className="learn-recent-item" key={course.id} onClick={() => { setSelectedCourseId(course.id); setSelectedLessonId(""); setLessonOpenedAt(null); setTab("courses"); }}><div className="learn-recent-icon"><BookOpen size={18} /></div><div className="learn-recent-info"><strong>{course.title}</strong><span>{course.code || titleCase(course.course_type)}</span></div><span className={`learn-status ${course.status === "published" ? "learn-status-success" : "learn-status-warning"}`}>{titleCase(course.status)}</span><ChevronRight size={16} /></button>)}</div> : <div className="learn-inline-empty"><BookOpen size={25} /><strong>No courses yet</strong><span>Create your first course to get started.</span></div>}
            </div>
            <div className="learn-panel"><div className="learn-panel-header"><div><h3>Live learning</h3><p>Start a virtual session or join an active class.</p></div></div>
              <div className="learn-quick-actions">
                <button type="button" onClick={() => { setTab("classrooms"); openModal("class", { mode: "conference" }); }}><span className="learn-quick-icon learn-quick-blue"><Video size={19} /></span><span><strong>Schedule a classroom</strong><small>Full audio/video conferencing.</small></span><ChevronRight size={16} /></button>
                <button type="button" onClick={() => { setTab("classrooms"); openModal("class", { mode: "broadcast" }); }}><span className="learn-quick-icon learn-quick-purple"><Radio size={19} /></span><span><strong>Schedule a broadcast</strong><small>Presenters stream to viewers.</small></span><ChevronRight size={16} /></button>
                <button type="button" onClick={() => { setTab("classrooms"); openModal("class", { mode: "podcast" }); }}><span className="learn-quick-icon learn-quick-orange"><Headphones size={19} /></span><span><strong>Start a podcast session</strong><small>Host-led audio conversation.</small></span><ChevronRight size={16} /></button>
              </div>
            </div>
          </div>
        </section>
      ) : tab === "courses" ? (
        <section>
          {selectedCourse ? (
            <>
              <button type="button" className="learn-text-button learn-back-link" onClick={() => { setSelectedCourseId(""); setSelectedLessonId(""); setLessonOpenedAt(null); }}><ArrowLeft size={16} />Back to course catalogue</button>
              <div className="learn-course-detail-header">
                <div className="learn-course-detail-icon"><BookOpen size={32} /></div>
                <div className="learn-course-detail-info"><div className="learn-course-type">{titleCase(selectedCourse.course_type)}{selectedCourse.code ? ` · ${selectedCourse.code}` : ""}</div><h2>{selectedCourse.title}</h2><p>{selectedCourse.description || "No course description has been added."}</p><div className="learn-course-detail-meta"><span className={`learn-status ${selectedCourse.status === "published" ? "learn-status-success" : "learn-status-warning"}`}>{titleCase(selectedCourse.status)}</span><span><Clock3 size={14} />{formatDuration(selectedCourse.estimated_duration_minutes)}</span></div></div>
                <div className="learn-detail-actions">
                  {isStaff ? (
                    <>
                      <button type="button" className="learn-button learn-button-secondary" disabled={saving} onClick={() => void updateCourse(selectedCourse, { is_active: !selectedCourse.is_active })}>{selectedCourse.is_active ? "Deactivate" : "Activate"}</button>
                      <button type="button" className="learn-button learn-button-primary" disabled={saving} onClick={() => void updateCourse(selectedCourse, { status: selectedCourse.status === "published" ? "draft" : "published" })}>{selectedCourse.status === "published" ? "Unpublish" : "Publish course"}</button>
                    </>
                  ) : activeEnrollment ? (
                    <span className="learn-status learn-status-success">Enrolled</span>
                  ) : (
                    <button type="button" className="learn-button learn-button-primary" disabled={saving || selectedCourse.status !== "published" || !selectedCourse.is_active} onClick={() => void enrollInCourse(selectedCourse)}>
                      {saving ? "Enrolling..." : "Enrol in course"}
                    </button>
                  )}
                </div>
              </div>
              <div className="learn-detail-stats"><div><BookOpen size={18} /><span><strong>{modules.length}</strong>Modules</span></div><div><FileText size={18} /><span><strong>{totalLessons}</strong>Lessons</span></div><div><Library size={18} /><span><strong>{materials.filter((item) => item.course_id === selectedCourse.id).length}</strong>Materials</span></div></div>
              <div className="learn-panel learn-curriculum-panel">
                <div className="learn-panel-header">
                  <div><h3>Course curriculum</h3><p>{isStaff ? "Organise this course into modules and lessons." : "Work through the lessons and track your learning progress."}</p></div>
                  {isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("module")}><Plus size={16} />Add module</button>}
                </div>
                {detailLoading ? (
                  <div className="learn-detail-loading"><div className="learn-loader" />Loading curriculum...</div>
                ) : !isStaff && !activeEnrollment ? (
                  <EmptyState icon={<GraduationCap size={27} />} title="Enrol to begin learning" text="Join this published course to access its lessons and record your progress." action={<button type="button" className="learn-button learn-button-primary" disabled={saving || selectedCourse.status !== "published" || !selectedCourse.is_active} onClick={() => void enrollInCourse(selectedCourse)}>Enrol in course</button>} />
                ) : !modules.length ? (
                  <div className="learn-inline-empty"><Layers3Icon /><strong>No modules yet</strong><span>{isStaff ? "Add the first module to structure this course." : "The course instructor has not published any lessons yet."}</span></div>
                ) : isStaff ? (
                  <div className="learn-module-list">{modules.map((module) => <ModuleCard key={module.id} module={module} lessons={lessons[module.id] ?? []} onAddLesson={() => openModal("lesson", { module_id: module.id, lesson_type: "text" })} onToggleLesson={toggleLesson} saving={saving} />)}</div>
                ) : selectedLesson ? (
                  <article className="learn-lesson-viewer">
                    <button type="button" className="learn-text-button learn-back-link" onClick={() => { setSelectedLessonId(""); setLessonOpenedAt(null); }}><ArrowLeft size={16} />Back to lessons</button>
                    <div className="learn-course-type">{titleCase(selectedLesson.lesson_type)} · {formatDuration(selectedLesson.estimated_duration_minutes)}</div>
                    <h3>{selectedLesson.title}</h3>
                    {selectedLesson.description && <p>{selectedLesson.description}</p>}
                    {selectedLesson.content && <div className="learn-lesson-content">{selectedLesson.content}</div>}
                    {selectedLesson.video_url && <a className="learn-button learn-button-secondary" href={selectedLesson.video_url} target="_blank" rel="noopener noreferrer">Open lesson media</a>}
                    <div className="learn-lesson-completion">
                      <span className={`learn-status ${lessonProgressById.get(selectedLesson.id)?.status === "completed" ? "learn-status-success" : "learn-status-warning"}`}>
                        {lessonProgressById.get(selectedLesson.id)?.status === "completed" ? "Completed" : "In progress"}
                      </span>
                      <button type="button" className="learn-button learn-button-primary" disabled={saving || lessonProgressById.get(selectedLesson.id)?.status === "completed"} onClick={() => void recordLessonProgress(selectedLesson, "completed")}>
                        {saving ? "Saving..." : lessonProgressById.get(selectedLesson.id)?.status === "completed" ? "Lesson completed" : "Mark lesson complete"}
                      </button>
                    </div>
                  </article>
                ) : (
                  <div className="learn-learner-curriculum">
                    {modules.map((module) => (
                      <section className="learn-learner-module" key={module.id}>
                        <h4>{module.module_order}. {module.title}</h4>
                        {module.description && <p>{module.description}</p>}
                        {(lessons[module.id] ?? []).map((lesson) => {
                          const progress = lessonProgressById.get(lesson.id);
                          return (
                            <button type="button" className="learn-learner-lesson" key={lesson.id} onClick={() => { setSelectedLessonId(lesson.id); setLessonOpenedAt(Date.now()); if (progress?.status !== "completed") void recordLessonProgress(lesson, "in_progress"); }}>
                              <span className="learn-learner-lesson-icon">{progress?.status === "completed" ? <CheckCircle2 size={18} /> : <FileText size={18} />}</span>
                              <span><strong>{lesson.title}</strong><small>{titleCase(lesson.lesson_type)}{lesson.estimated_duration_minutes ? ` · ${formatDuration(lesson.estimated_duration_minutes)}` : ""}</small></span>
                              <span className={`learn-status ${progress?.status === "completed" ? "learn-status-success" : progress?.status === "in_progress" ? "learn-status-warning" : "learn-status-muted"}`}>{progress ? titleCase(progress.status) : "Not started"}</span>
                              <ChevronRight size={16} />
                            </button>
                          );
                        })}
                      </section>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : <>
            <div className="learn-section-heading"><div><h2>Course catalogue</h2><p>Create courses and organise their learning content.</p></div>{isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("course", { course_type: "course" })}><Plus size={16} />New course</button>}</div>
            <div className="learn-toolbar"><div className="learn-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search courses..." /></div><span className="learn-results-count">{filteredCourses.length} courses</span></div>
            {filteredCourses.length ? <div className="learn-course-grid">{filteredCourses.map((course) => <article className="learn-course-card" key={course.id}><div className="learn-course-cover">{course.thumbnail_url ? <img src={course.thumbnail_url} alt="" /> : <div className="learn-course-cover-placeholder"><BookOpen size={36} /></div>}<span className={`learn-status ${course.status === "published" ? "learn-status-success" : "learn-status-warning"}`}>{titleCase(course.status)}</span></div><div className="learn-course-body"><div className="learn-course-type">{titleCase(course.course_type)}{course.code ? ` · ${course.code}` : ""}</div><h3>{course.title}</h3><p>{course.description || "No description has been added."}</p><div className="learn-course-meta"><span><Clock3 size={14} />{formatDuration(course.estimated_duration_minutes)}</span><span>{course.is_active ? "Active" : "Inactive"}</span></div><div className="learn-course-actions"><button type="button" className="learn-button learn-button-primary learn-button-block" onClick={() => { setSelectedCourseId(course.id); setSelectedLessonId(""); setLessonOpenedAt(null); }}>Open course <ChevronRight size={15} /></button>{isStaff && <button type="button" className="learn-button learn-button-secondary" disabled={saving} onClick={() => void updateCourse(course, { status: course.status === "published" ? "draft" : "published" })}>{course.status === "published" ? "Unpublish" : "Publish"}</button>}</div></div></article>)}</div> : <EmptyState icon={<BookOpen size={28} />} title="No courses found" text={search ? "Try a different search term." : "Create your first course to start building your learning catalogue."} action={!search ? <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("course", { course_type: "course" })}><Plus size={16} />Create course</button> : undefined} />}
                      </>}
        </section>
      ) : tab === "materials" ? (
        <section>
          <div className="learn-section-heading">
            <div><h2>Learning materials</h2><p>Manage documents, links, audio and video resources.</p></div>
            {isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("material", { material_type: "document" })}><Plus size={16} />Add material</button>}
          </div>
          {materials.length ? (
            <div className="learn-material-grid">
              {materials.map((item) => (
                <article className="learn-material-card" key={item.id}>
                  <div className="learn-material-icon"><FileText size={22} /></div>
                  <div className="learn-material-content">
                    <div className="learn-material-top">
                      <span className="learn-course-type">{titleCase(item.material_type)}</span>
                      <span className={`learn-status ${item.is_active ? "learn-status-success" : "learn-status-muted"}`}>
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <h3>{item.title}</h3>
                    <p>{item.description || "No description available."}</p>
                    <div className="learn-material-meta">
                      Added {formatDate(item.created_at)}
                      {item.storage_path && <> · {formatFileSize(item.file_size_bytes)} · {item.mime_type || "Uploaded file"}</>}
                    </div>
                    <div className="learn-material-actions">
                      {item.storage_path && (
                        <span className="learn-status learn-status-warning" title="Secure download action is not registered yet">
                          Secure download unavailable
                        </span>
                      )}
                      {item.external_url && (
                        <a className="learn-button learn-button-secondary" href={item.external_url}
                          target="_blank" rel="noopener noreferrer">Open resource</a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState icon={<Library size={28} />} title="No learning materials"
              text="Add external learning resources. Secure file uploads will appear when the backend upload contract is registered."
              action={<button type="button" className="learn-button learn-button-primary"
                onClick={() => openModal("material", { material_type: "document" })}><Plus size={16} />Add material</button>} />
          )}
        </section>
      ) : tab === "enrollments" ? (
        <section>
          <div className="learn-section-heading">
            <div>
              <h2>Course enrolments</h2>
              <p>Review enrolment records, inspect learner progress and add learners to published courses.</p>
            </div>
            {isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("enrollment")}><Plus size={16} />New enrolment</button>}
          </div>
          <div className="learn-enrollment-summary">
            <div><Users size={19} /><span><strong>{enrollments.length}</strong>Total enrolments</span></div>
            <div><CheckCircle2 size={19} /><span><strong>{activeEnrollments}</strong>Active enrolments</span></div>
          </div>
          {enrollments.length ? (
            <div className="learn-table-wrap">
              <table className="learn-table">
                <thead><tr><th>Learner</th><th>Course</th><th>Status</th><th>Enrolled</th><th>Completed</th><th>Progress</th></tr></thead>
                <tbody>
                  {enrollments.map((enrollment) => (
                    <tr key={enrollment.id}>
                      <td><span className="learn-user-id">{enrollment.user_id}</span></td>
                      <td>{courses.find((course) => course.id === enrollment.course_id)?.title ?? "Course unavailable"}</td>
                      <td><span className={`learn-status ${enrollment.enrollment_status === "active" ? "learn-status-success" : "learn-status-warning"}`}>{titleCase(enrollment.enrollment_status)}</span></td>
                      <td>{formatDate(enrollment.enrolled_at)}</td>
                      <td>{formatDate(enrollment.completed_at)}</td>
                      <td><button type="button" className="learn-small-action" disabled={progressLoading} onClick={() => void viewEnrollmentProgress(enrollment)}>View progress</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Users size={28} />} title="No enrolments yet" text="Enrolments will appear here as learners join your courses." action={<button type="button" className="learn-button learn-button-primary" onClick={() => openModal("enrollment")}><Plus size={16} />Create enrolment</button>} />
          )}
          {progressLoading && <div className="learn-loading"><div className="learn-loader" /><span>Loading learner progress...</span></div>}
          {progressView && (
            <div className="learn-progress-panel">
              <div className="learn-section-heading">
                <div>
                  <h3>Learner progress</h3>
                  <p>{courses.find((course) => course.id === progressView.enrollment.course_id)?.title ?? "Selected course"} · {progressView.progress.length} tracked lessons</p>
                </div>
                <button type="button" className="learn-small-action" onClick={() => setProgressView(null)}>Close</button>
              </div>
              {progressView.progress.length ? (
                <div className="learn-table-wrap">
                  <table className="learn-table">
                    <thead><tr><th>Lesson reference</th><th>Status</th><th>Completion</th><th>Time spent</th><th>Last accessed</th></tr></thead>
                    <tbody>
                      {progressView.progress.map((item) => (
                        <tr key={item.id}>
                          <td><span className="learn-user-id">{item.lesson_id}</span></td>
                          <td><span className={`learn-status ${item.status === "completed" ? "learn-status-success" : item.status === "in_progress" ? "learn-status-warning" : "learn-status-muted"}`}>{titleCase(item.status)}</span></td>
                          <td>{Math.round(item.progress_percent)}%</td>
                          <td>{formatDuration(Math.round(item.time_spent_seconds / 60))}</td>
                          <td>{formatDate(item.last_accessed_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="learn-classroom-note">No lesson activity has been recorded for this enrolment yet.</p>
              )}
            </div>
          )}
        </section>
      ) : tab === "classrooms" ? (
        <section className="learn-classrooms-section">
          <div className="learn-section-heading"><div><h2>Live classrooms</h2><p>Schedule interactive classes, broadcasts, audio rooms and podcast sessions.</p></div>{isStaff && <button type="button" className="learn-button learn-button-primary" onClick={() => openModal("class", { mode: "conference" })}><Plus size={16} />Schedule class</button>}</div>
          <div className="learn-class-type-grid">
            <div><span className="learn-class-type-icon"><Video size={19} /></span><strong>Full conferencing</strong><small>Camera, microphone and interactive screen sharing.</small></div>
            <div><span className="learn-class-type-icon"><Radio size={19} /></span><strong>Live broadcast</strong><small>Authorised presenters publish; audience members watch.</small></div>
            <div><span className="learn-class-type-icon"><Headphones size={19} /></span><strong>Audio & podcast</strong><small>Audio-first sessions with host and listener modes.</small></div>
          </div>
          {classes.length ? <div className="learn-live-class-list">{classes.map((item) => <article className="learn-live-class-card" key={item.id}><div className={`learn-live-class-icon learn-live-mode-${item.mode}`}>{item.mode === "broadcast" ? <Radio size={22} /> : item.mode === "podcast" || item.mode === "audio" ? <Headphones size={22} /> : <Video size={22} />}</div><div className="learn-live-class-main"><div className="learn-live-class-meta"><span>{titleCase(item.mode)}</span><span className={`learn-status ${item.status === "live" ? "learn-status-success" : item.status === "scheduled" ? "learn-status-warning" : "learn-status-muted"}`}>{item.status === "live" ? "LIVE NOW" : titleCase(item.status)}</span></div><h3>{item.title}</h3><p>{item.description || "No class description."}</p><div className="learn-live-class-details"><span><CalendarClock size={14} />{formatDate(item.scheduled_start_at)}</span><span><Users size={14} />Up to {item.max_participants} participants</span><span>{item.allow_screen_share ? "Screen sharing enabled" : "Screen sharing disabled"}</span></div></div><div className="learn-live-class-actions">{item.status === "live" && <button type="button" className="learn-button learn-button-primary" disabled={saving} onClick={() => void joinClass(item)}>Join class</button>}{item.status === "scheduled" && isStaff && <button type="button" className="learn-button learn-button-primary" disabled={saving} onClick={() => void manageClass(item, "start")}>Start class</button>}{item.status === "live" && isStaff && <button type="button" className="learn-button learn-button-secondary" disabled={saving} onClick={() => void manageClass(item, "end")}>End class</button>}</div></article>)}</div> : <EmptyState icon={<Video size={28} />} title="No live classes scheduled" text="Create a virtual class for real-time video, audio, broadcast or podcast-style teaching." action={<button type="button" className="learn-button learn-button-primary" onClick={() => openModal("class", { mode: "conference" })}><Plus size={16} />Schedule a class</button>} />}
          <p className="learn-classroom-note"><MonitorUp size={15} /> Screen sharing is enabled for authorised presenters in supported modes. Recording, attendance, persistent chat and external broadcast outputs require additional registered backend services.</p>
        </section>
      ) : tab === "notes" ? (
        <CapabilityPanel
          icon={<StickyNote size={30} />}
          title="Your learning notes"
          description="A personal notes workspace for independent notes, course and lesson notes, folders, search and pinned items."
          missing="The current Learn schema has no standalone notes-and-folders persistence contract. This area will activate when its Learn API actions and storage model are registered through Integration."
        />
      ) : tab === "creative" ? (
        <CapabilityPanel
          icon={<Sparkles size={30} />}
          title="ARCADE Creative Workspace"
          description="Create course outlines, research learning topics, explain concepts, compose lessons, build study guides and save reusable prompts."
          missing="Learn-specific ARCADE actions and saved-prompt persistence are not yet registered in the Integration Platform. No direct ARCADE call or simulated AI result is used here."
        />
      ) : (
        <CapabilityPanel
          icon={<Wallet size={30} />}
          title="Creator monetisation"
          description="Manage paid courses, subscriptions, paid learning programmes, transactions, refunds and creator earnings through ARQLIQUEPAY."
          missing="Verified Learn-to-ARQLIQUEPAY payment, entitlement, refund and creator-payout actions are not yet registered. No pricing or earnings figures are fabricated."
        />
      )}

      {modal && modal !== "workspace" && (
        <div className="learn-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <form className="learn-modal" onSubmit={saveModal}>
            <div className="learn-form-header">
              <div><h3>{modalTitle(modal)}</h3><p>{modalDescription(modal)}</p></div>
              <button type="button" className="learn-icon-button" onClick={() => setModal(null)} aria-label="Close"><X size={19} /></button>
            </div>
            {modal === "course" && (
              <>
                <label>Course title *<input required maxLength={180} value={form.title ?? ""} onChange={(event) => setField("title", event.target.value)} placeholder="e.g. Introduction to Biology" /></label>
                <label>Course code<input maxLength={40} value={form.code ?? ""} onChange={(event) => setField("code", event.target.value)} placeholder="e.g. BIO-101" /></label>
                <label>Course type<select value={form.course_type ?? "course"} onChange={(event) => setField("course_type", event.target.value)}><option value="course">Course</option><option value="academic">Academic</option><option value="professional">Professional</option><option value="short_course">Short course</option><option value="workshop">Workshop</option><option value="programme">Programme</option></select></label>
                <label>Description<textarea rows={4} value={form.description ?? ""} onChange={(event) => setField("description", event.target.value)} placeholder="What will learners gain from this course?" /></label>
                <label>Estimated duration (minutes)<input type="number" min="1" max="100000" value={form.estimated_duration_minutes ?? ""} onChange={(event) => setField("estimated_duration_minutes", event.target.value)} /></label>
              </>
            )}
            {modal === "module" && (
              <>
                <label>Module title *<input required maxLength={180} value={form.title ?? ""} onChange={(event) => setField("title", event.target.value)} /></label>
                <label>Description<textarea rows={3} value={form.description ?? ""} onChange={(event) => setField("description", event.target.value)} /></label>
              </>
            )}
            {modal === "lesson" && (
              <>
                <label>Lesson title *<input required maxLength={180} value={form.title ?? ""} onChange={(event) => setField("title", event.target.value)} /></label>
                <label>Lesson type<select value={form.lesson_type ?? "text"} onChange={(event) => setField("lesson_type", event.target.value)}><option value="text">Text</option><option value="video">Video</option><option value="audio">Audio</option><option value="document">Document</option><option value="external">External resource</option></select></label>
                <label>Description<input value={form.description ?? ""} onChange={(event) => setField("description", event.target.value)} /></label>
                <label>Lesson content<textarea rows={4} value={form.content ?? ""} onChange={(event) => setField("content", event.target.value)} /></label>
                <label>Video URL<input type="url" value={form.video_url ?? ""} onChange={(event) => setField("video_url", event.target.value)} placeholder="https://..." /></label>
              </>
            )}
            {modal === "material" && (
              <>
                <label>Material title *
                  <input required maxLength={240} value={form.title ?? ""}
                    onChange={(event) => setField("title", event.target.value)}
                    placeholder="e.g. Introduction to Biology Notes" />
                </label>
                <label>Material type *
                  <select required value={form.material_type ?? "document"}
                    onChange={(event) => setField("material_type", event.target.value)}>
                    <option value="document">Document</option>
                    <option value="video">Video</option>
                    <option value="audio">Audio</option>
                    <option value="presentation">Presentation</option>
                    <option value="link">External link</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <div className="learn-inline-notice" role="note">
                  Secure file uploads will be enabled when the Learn upload and signed-access actions are registered in the Integration Platform. This page does not upload directly to Supabase Storage.
                </div>
                <label>External URL *
                  <input type="url" value={form.external_url ?? ""}
                    onChange={(event) => setField("external_url", event.target.value)} placeholder="https://..." />
                </label>
                <label>Course (required for independent workspaces)
                  <select value={form.course_id ?? ""} onChange={(event) => setField("course_id", event.target.value)}>
                    <option value="">Not linked to a course</option>
                    {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                  </select>
                </label>
                <label>Description
                  <textarea rows={3} value={form.description ?? ""}
                    onChange={(event) => setField("description", event.target.value)}
                    placeholder="Describe this learning resource..." />
                </label>
              </>
            )}
            {modal === "enrollment" && <><label>Course *<select required value={form.course_id ?? ""} onChange={(event) => setField("course_id", event.target.value)}><option value="">Select a published course</option>{courses.filter((item) => item.is_active && item.status === "published").map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label>Learner user ID (optional)<input value={form.user_id ?? ""} onChange={(event) => setField("user_id", event.target.value)} placeholder="User UUID for staff enrolment" /></label></>}
            {modal === "class" && <><label>Class title *<input required maxLength={180} value={form.title ?? ""} onChange={(event) => setField("title", event.target.value)} placeholder="e.g. Live Biology Lecture" /></label><label>Related course (optional)<select value={form.course_id ?? ""} onChange={(event) => setField("course_id", event.target.value)}><option value="">Not linked to a course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label>Class experience<select value={form.mode ?? "conference"} onChange={(event) => setField("mode", event.target.value)}><option value="conference">Full audio/video conference</option><option value="broadcast">Live broadcast</option><option value="audio">Interactive audio classroom</option><option value="podcast">Podcast / host-led audio</option></select></label><label>Scheduled start *<input required type="datetime-local" value={form.scheduled_start_at ?? ""} onChange={(event) => setField("scheduled_start_at", event.target.value)} /></label><label>Scheduled end<input type="datetime-local" value={form.scheduled_end_at ?? ""} onChange={(event) => setField("scheduled_end_at", event.target.value)} /></label><label>Maximum participants<input type="number" min="2" max="500" value={form.max_participants ?? "100"} onChange={(event) => setField("max_participants", event.target.value)} /></label><label>Description<textarea rows={3} value={form.description ?? ""} onChange={(event) => setField("description", event.target.value)} /></label><label className="learn-checkbox-label"><input type="checkbox" checked={form.allow_screen_share !== "false"} onChange={(event) => setField("allow_screen_share", event.target.checked ? "true" : "false")} />Allow screen sharing for authorised presenters</label></>}
            <div className="learn-form-actions"><button type="button" className="learn-button learn-button-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="learn-button learn-button-primary" disabled={saving}>{saving ? "Saving..." : modal === "class" ? "Schedule class" : modal === "course" ? "Create course" : "Save"}</button></div>
          </form>
        </div>
      )}
      <footer className="learn-footer"><span><GraduationCap size={16} />ARQLIQUE Learn</span><span>{activeScope.kind === "institution" ? "Institution-connected learning" : "Independent learning workspace"}</span></footer>
    </div>
  );
}

function ModuleCard({
  module,
  lessons,
  onAddLesson,
  onToggleLesson,
  saving,
}: {
  module: Module;
  lessons: Lesson[];
  onAddLesson: () => void;
  onToggleLesson: (lesson: Lesson) => void;
  saving: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <div className="learn-module-card">
      <button type="button" className="learn-module-heading" onClick={() => setExpanded((value) => !value)}>
        <span className="learn-module-number">{module.module_order}</span>
        <span className="learn-module-info"><strong>{module.title}</strong><small>{lessons.length} lessons{module.description ? ` · ${module.description}` : ""}</small></span>
        <span className={`learn-status ${module.is_active ? "learn-status-success" : "learn-status-muted"}`}>{module.is_active ? "Active" : "Inactive"}</span>
        <ChevronRight size={17} className={expanded ? "learn-chevron expanded" : "learn-chevron"} />
      </button>
      {expanded && <div className="learn-module-content">
        {lessons.length ? <div className="learn-lesson-list">{lessons.map((lesson) => <div className="learn-lesson-item" key={lesson.id}><div className="learn-lesson-icon">{lesson.lesson_type === "video" ? <Video size={16} /> : lesson.lesson_type === "audio" ? <Headphones size={16} /> : <FileText size={16} />}</div><div className="learn-lesson-info"><strong>{lesson.title}</strong><small>{titleCase(lesson.lesson_type)}{lesson.estimated_duration_minutes ? ` · ${formatDuration(lesson.estimated_duration_minutes)}` : ""}</small></div><span className={`learn-status ${lesson.is_active ? "learn-status-success" : "learn-status-muted"}`}>{lesson.is_active ? "Active" : "Inactive"}</span><button type="button" className="learn-small-action" disabled={saving} onClick={() => onToggleLesson(lesson)}>{lesson.is_active ? "Deactivate" : "Activate"}</button></div>)}</div> : <div className="learn-inline-empty"><FileText size={22} /><strong>No lessons yet</strong><span>Add lessons to this module.</span></div>}
        <button type="button" className="learn-add-lesson" onClick={onAddLesson}><Plus size={15} />Add lesson</button>
      </div>}
    </div>
  );
}

function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return <div className="learn-empty-state"><div className="learn-empty-icon">{icon}</div><h3>{title}</h3><p>{text}</p>{action}</div>;
}

function CapabilityPanel({
  icon,
  title,
  description,
  missing,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  missing: string;
}) {
  return (
    <section className="learn-capability-panel">
      <div className="learn-capability-icon">{icon}</div>
      <span className="learn-live-room-kicker">ARQLIQUE LEARN · CAPABILITY</span>
      <h2>{title}</h2>
      <p className="learn-capability-description">{description}</p>
      <div className="learn-inline-notice" role="status">
        <strong>Backend capability pending registration</strong>
        <span>{missing}</span>
      </div>
    </section>
  );
}

function modalTitle(kind: Exclude<ModalKind, null>): string {
  const titles: Record<Exclude<ModalKind, null>, string> = {
    workspace: "Create Learn workspace",
    course: "Create a course",
    module: "Add course module",
    lesson: "Add lesson",
    material: "Add learning material",
    enrollment: "Create enrolment",
    class: "Schedule a live class",
  };
  return titles[kind];
}

function modalDescription(kind: Exclude<ModalKind, null>): string {
  const descriptions: Record<Exclude<ModalKind, null>, string> = {
    workspace: "Create an independent Learn environment.",
    course: "Start a new course in the selected scope.",
    module: "Group related lessons into a module.",
    lesson: "Add content to a course module.",
    material: "Register a stored file or external learning resource.",
    enrollment: "Enrol a learner in a published course.",
    class: "Choose the live teaching experience and schedule.",
  };
  return descriptions[kind];
}

function Layers3Icon() {
  return <GraduationCap size={21} />;
}