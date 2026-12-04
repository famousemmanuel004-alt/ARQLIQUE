import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { BrowserMultiFormatReader } from "@zxing/browser";

import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  FileBadge,
  FilePlus2,
  Fingerprint,
  Globe2,
  ImagePlus,
  LockKeyhole,
  Plus,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import "./verify.css";

// ==========================================================
// TYPES
// ==========================================================

type VerifyTab =
  | "overview"
  | "personal"
  | "institutional"
  | "creative"
  | "check";

type ScannerMode = "camera" | "upload";

type ScannerControls = {
  stop: () => void;
};

type CredentialType = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  credential_category: string;
  default_validity_days?: number | null;
  requires_expiration?: boolean;
  institution_id?: string | null;
};

type CredentialTemplate = {
  id: string;
  name: string;
  description?: string | null;
  credential_type_id: string;
  template_version: number;
  institution_id?: string | null;
  design_data?: Record<string, unknown>;
};

type Credential = {
  id: string;
  institution_id?: string | null;
  credential_type_id: string;
  template_id?: string | null;
  recipient_id: string;
  credential_number: string;
  title: string;
  description?: string | null;
  issue_date: string;
  effective_date?: string | null;
  expiration_date?: string | null;
  status: string;
  verification_status: string;
  credential_data?: Record<string, unknown>;
  achievement_data?: Record<string, unknown>;
  verification_identifier?: string | null;
  created_at: string;
};

type VerificationResult = {
  valid: boolean;
  message: string;
  credential?: {
    credential_number: string;
    title: string;
    description?: string | null;
    issue_date: string;
    effective_date?: string | null;
    expiration_date?: string | null;
    status: string;
    verification_status?: string;
    credential_data?: Record<string, unknown>;
  };
};

type ApiResult<T> = {
  success?: boolean;
  data?: T;
  error?: string;
};

type ShareResult = {
  id: string;
  share_token: string;
  expires_at?: string | null;
};

type ArcadePrompt = {
  id: string;
  title: string;
  description: string;
  category: string;
  prompt: string;
  starter_message?: string;
};

type WorkspaceContextValue = {
  kind?: string;
  id?: string;
  institutionId?: string;
  institution_id?: string;
};

// ==========================================================
// CONSTANTS
// ==========================================================

const features = [
  {
    icon: FileBadge,
    title: "Digital credentials",
    description:
      "Create and manage certificates, qualifications and achievements.",
  },
  {
    icon: ShieldCheck,
    title: "Trusted verification",
    description:
      "Verify credential authenticity against the ARQLIQUE registry.",
  },
  {
    icon: Globe2,
    title: "Secure sharing",
    description:
      "Share credentials through controlled links.",
  },
];

const fallbackPrompts: ArcadePrompt[] = [
  {
    id: "credential-description",
    title: "Credential description",
    description: "Write a clear and professional credential description.",
    category: "Writing",
    prompt:
      "Help me write a clear, professional description for a digital credential. Keep the wording accurate and avoid inventing achievements.",
  },
  {
    id: "achievement-statement",
    title: "Achievement statement",
    description: "Describe a learner's achievement and demonstrated skills.",
    category: "Achievement",
    prompt:
      "Help me create a concise achievement statement describing the recipient's demonstrated accomplishment and skills.",
  },
  {
    id: "certificate-copy",
    title: "Certificate wording",
    description: "Prepare polished certificate text.",
    category: "Writing",
    prompt:
      "Draft professional certificate wording using only the information I provide.",
  },
  {
    id: "digital-badge",
    title: "Digital badge",
    description: "Develop badge title and achievement criteria.",
    category: "Badge",
    prompt:
      "Help me develop a digital badge title, description and measurable earning criteria.",
  },
  {
    id: "award-credential",
    title: "Award credential",
    description: "Prepare wording for a formal award.",
    category: "Award",
    prompt:
      "Help me write formal wording for an award credential, including the achievement and recognition.",
  },
  {
    id: "qualification",
    title: "Qualification summary",
    description: "Summarise a qualification in a professional format.",
    category: "Qualification",
    prompt:
      "Help me write a professional qualification summary based on the supplied qualification details.",
  },
  {
    id: "credential-design",
    title: "Professional design brief",
    description: "Create a visual direction for a credential.",
    category: "Design",
    prompt:
      "Create a professional visual design brief for a digital credential, including layout, hierarchy and visual identity suggestions.",
  },
  {
    id: "verification-wording",
    title: "Verification statement",
    description: "Write clear credential verification wording.",
    category: "Verification",
    prompt:
      "Help me write a concise verification statement explaining what this credential confirms and how its authenticity can be checked.",
  },
  {
    id: "learning-outcomes",
    title: "Learning outcomes",
    description: "Express the skills or outcomes represented.",
    category: "Learning",
    prompt:
      "Help me express the learning outcomes represented by this credential in clear, measurable language.",
  },
  {
    id: "credential-review",
    title: "Credential review",
    description: "Review credential content for clarity and consistency.",
    category: "Review",
    prompt:
      "Review my credential content for clarity, consistency and professional wording. Identify unsupported claims rather than inventing information.",
  },
];

// ==========================================================
// WORKSPACE HELPERS
// ==========================================================

function readWorkspaceContext(): WorkspaceContextValue | null {
  try {
    const raw = sessionStorage.getItem(
      "arqlique-workspace-context",
    );

    if (!raw) return null;

    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return parsed as WorkspaceContextValue;
  } catch {
    return null;
  }
}

function getActiveInstitutionId(): string | null {
  const workspace = readWorkspaceContext();

  if (!workspace) return null;

  if (
    String(workspace.kind ?? "").toLowerCase() !==
    "institution"
  ) {
    return null;
  }

  return (
    workspace.institutionId ??
    workspace.institution_id ??
    workspace.id ??
    null
  );
}

function unwrap<T>(result: unknown): T {
  if (
    result &&
    typeof result === "object" &&
    "data" in result
  ) {
    const wrapped = result as ApiResult<T>;

    if (wrapped.success === false) {
      throw new Error(
        wrapped.error ||
          "The request could not be completed.",
      );
    }

    return wrapped.data as T;
  }

  return result as T;
}

// ==========================================================
// FORMATTERS
// ==========================================================

function formatDate(value?: string | null): string {
  if (!value) return "Not specified";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function statusLabel(credential: Credential): string {
  if (credential.status === "revoked") return "Revoked";
  if (credential.status === "replaced") return "Replaced";

  if (
    credential.expiration_date &&
    credential.expiration_date <
      new Date().toISOString().slice(0, 10)
  ) {
    return "Expired";
  }

  if (
    credential.status === "issued" &&
    credential.verification_status === "verifiable"
  ) {
    return "Verified";
  }

  return "Pending";
}

function statusClass(status: string): string {
  switch (status.toLowerCase()) {
    case "verified":
    case "issued":
      return "verified";

    case "revoked":
    case "replaced":
    case "expired":
    case "not verified":
      return "revoked";

    default:
      return "pending";
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

// ==========================================================
// COMPONENT
// ==========================================================

function VerifyPage() {
  // --------------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------------

  const [activeTab, setActiveTab] =
    useState<VerifyTab>("overview");

  const [institutionId, setInstitutionId] =
    useState<string | null>(() => getActiveInstitutionId());

  const isInstitutionTab = activeTab === "institutional";

  const activeScopeInstitutionId =
    isInstitutionTab ? institutionId : null;

  // --------------------------------------------------------
  // REGISTRY DATA
  // --------------------------------------------------------

  const [credentialTypes, setCredentialTypes] =
    useState<CredentialType[]>([]);

  const [templates, setTemplates] =
    useState<CredentialTemplate[]>([]);

  const [personalCredentials, setPersonalCredentials] =
    useState<Credential[]>([]);

  const [institutionCredentials, setInstitutionCredentials] =
    useState<Credential[]>([]);

  const [loading, setLoading] = useState(false);
  const [typesLoading, setTypesLoading] = useState(false);

  // --------------------------------------------------------
  // NOTIFICATIONS
  // --------------------------------------------------------

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // --------------------------------------------------------
  // CREDENTIAL FORM
  // --------------------------------------------------------

  const [showCreateForm, setShowCreateForm] = useState(false);

  const [credentialTitle, setCredentialTitle] = useState("");
  const [credentialTypeId, setCredentialTypeId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [credentialDescription, setCredentialDescription] =
    useState("");

  const [issueDate, setIssueDate] = useState(
    new Date().toISOString().slice(0, 10),
  );

  const [expirationDate, setExpirationDate] = useState("");

  // --------------------------------------------------------
  // VERIFICATION
  // --------------------------------------------------------

  const [verificationCode, setVerificationCode] = useState("");

  const [verificationResult, setVerificationResult] =
    useState<VerificationResult | null>(null);

  const [checkingCredential, setCheckingCredential] =
    useState(false);

  // --------------------------------------------------------
  // SCANNER
  // --------------------------------------------------------

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] =
    useState<ScannerMode>("camera");

  const [scannerError, setScannerError] = useState("");
  const [scannerStatus, setScannerStatus] = useState("");
  const [scannerFeedback, setScannerFeedback] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const scannerReaderRef =
    useRef<BrowserMultiFormatReader | null>(null);

  const scannerControlsRef =
    useRef<ScannerControls | null>(null);

  const scannedOnceRef = useRef(false);

  // --------------------------------------------------------
  // CREDENTIAL DETAILS AND SHARING
  // --------------------------------------------------------

  const [selectedCredential, setSelectedCredential] =
    useState<Credential | null>(null);

  const [showShareForm, setShowShareForm] = useState(false);

  const [shareRecipientEmail, setShareRecipientEmail] =
    useState("");

  const [shareExpiration, setShareExpiration] = useState("");

  const [shareResult, setShareResult] =
    useState<ShareResult | null>(null);

  // --------------------------------------------------------
  // ARCADE CREATIVE STUDIO
  // --------------------------------------------------------

  const [arcadePrompts, setArcadePrompts] =
    useState<ArcadePrompt[]>(fallbackPrompts);

  const [selectedPromptId, setSelectedPromptId] =
    useState("");

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiResponse, setAiResponse] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);

  // --------------------------------------------------------
  // SEARCH
  // --------------------------------------------------------

  const [searchQuery, setSearchQuery] = useState("");

  // ========================================================
  // ACTIVE DATA
  // ========================================================

  const activeCredentials = useMemo(() => {
    return activeTab === "institutional"
      ? institutionCredentials
      : personalCredentials;
  }, [
    activeTab,
    personalCredentials,
    institutionCredentials,
  ]);

  const verifiedCount = useMemo(
    () =>
      activeCredentials.filter(
        (credential) =>
          statusLabel(credential) === "Verified",
      ).length,
    [activeCredentials],
  );

  const pendingCount = useMemo(
    () =>
      activeCredentials.filter(
        (credential) =>
          statusLabel(credential) === "Pending",
      ).length,
    [activeCredentials],
  );

  const filteredCredentials = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return activeCredentials;

    return activeCredentials.filter((credential) =>
      [
        credential.title,
        credential.credential_number,
        credential.status,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(query),
        ),
    );
  }, [activeCredentials, searchQuery]);

  const availableTemplates = useMemo(
    () =>
      templates.filter(
        (template) =>
          template.credential_type_id === credentialTypeId,
      ),
    [templates, credentialTypeId],
  );

  const selectedPrompt = useMemo(
    () =>
      arcadePrompts.find(
        (prompt) => prompt.id === selectedPromptId,
      ) ?? null,
    [arcadePrompts, selectedPromptId],
  );

  // ========================================================
  // SCANNER CLEANUP
  // ========================================================

  const stopScanner = useCallback(() => {
    try {
      scannerControlsRef.current?.stop();
    } catch (scannerStopError) {
      console.warn(
        "Verify scanner cleanup warning:",
        scannerStopError,
      );
    }

    scannerControlsRef.current = null;
    scannerReaderRef.current = null;

    const video = videoRef.current;

    if (video?.srcObject instanceof MediaStream) {
      video.srcObject
        .getTracks()
        .forEach((track) => track.stop());

      video.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => stopScanner();
  }, [stopScanner]);

  // ========================================================
  // NAVIGATION
  // ========================================================

  const navigate = useCallback(
    (tab: VerifyTab) => {
      stopScanner();

      setScannerOpen(false);
      setScannerError("");
      setScannerStatus("");
      setScannerFeedback("");

      setActiveTab(tab);

      setNotice("");
      setError("");

      setVerificationResult(null);

      setShowCreateForm(false);
      setShowShareForm(false);

      setSelectedCredential(null);
      setShareResult(null);

      setSearchQuery("");
    },
    [stopScanner],
  );

  const openCredentialCreation = useCallback(
    (tab: "personal" | "institutional") => {
      navigate(tab);
      setShowCreateForm(true);
    },
    [navigate],
  );

  // ========================================================
  // LOAD CREDENTIAL TYPES
  // ========================================================

  const loadCredentialTypes = useCallback(
    async (scopeInstitutionId: string | null) => {
      setTypesLoading(true);

      try {
        const query = scopeInstitutionId
          ? `?institution_id=${encodeURIComponent(
              scopeInstitutionId,
            )}`
          : "";

        const response = await apiRequest(
          `/api/v1/verify/types${query}`,
        );

        setCredentialTypes(
          unwrap<CredentialType[]>(response) ?? [],
        );
      } catch (requestError) {
        setError(getErrorMessage(requestError));
      } finally {
        setTypesLoading(false);
      }
    },
    [],
  );

  // ========================================================
  // LOAD TEMPLATES
  // ========================================================

  const loadTemplates = useCallback(
    async (scopeInstitutionId: string | null) => {
      try {
        const query = scopeInstitutionId
          ? `?institution_id=${encodeURIComponent(
              scopeInstitutionId,
            )}`
          : "";

        const response = await apiRequest(
          `/api/v1/verify/templates${query}`,
        );

        setTemplates(
          unwrap<CredentialTemplate[]>(response) ?? [],
        );
      } catch (requestError) {
        console.error(
          "Verify template loading failed:",
          requestError,
        );
      }
    },
    [],
  );

  // ========================================================
  // LOAD ARCADE PROMPTS
  // ========================================================

  const loadArcadePrompts = useCallback(async () => {
    try {
      const response = await apiRequest(
        "/api/v1/verify/ai/prompts",
      );

      const prompts =
        unwrap<ArcadePrompt[]>(response);

      if (Array.isArray(prompts) && prompts.length > 0) {
        setArcadePrompts(prompts.slice(0, 10));
      }
    } catch {
      // Keep the built-in prompt templates available
      // if the API prompt endpoint is unavailable.
    }
  }, []);

  // ========================================================
  // LOAD PERSONAL CREDENTIALS
  // ========================================================

  const loadPersonalCredentials = useCallback(async () => {
    const response = await apiRequest(
      "/api/v1/verify/credentials",
    );

    const records = unwrap<Credential[]>(response) ?? [];

    setPersonalCredentials(records);

    return records;
  }, []);

  // ========================================================
  // LOAD INSTITUTION CREDENTIALS
  // ========================================================

  const loadInstitutionCredentials = useCallback(
    async (scopeInstitutionId: string) => {
      const query =
        `?institution_id=${encodeURIComponent(
          scopeInstitutionId,
        )}`;

      const response = await apiRequest(
        `/api/v1/verify/credentials${query}`,
      );

      const records = unwrap<Credential[]>(response) ?? [];

      setInstitutionCredentials(records);

      return records;
    },
    [],
  );

  // ========================================================
  // REFRESH ACTIVE REGISTRY
  // ========================================================

  const loadCredentials = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      if (activeTab === "institutional") {
        if (!institutionId) {
          setInstitutionCredentials([]);
          return;
        }

        await loadInstitutionCredentials(institutionId);
        return;
      }

      await loadPersonalCredentials();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    institutionId,
    loadInstitutionCredentials,
    loadPersonalCredentials,
  ]);

  // ========================================================
  // WORKSPACE CHANGE DETECTION
  // ========================================================

  useEffect(() => {
    const refreshWorkspace = () => {
      const nextInstitutionId = getActiveInstitutionId();

      setInstitutionId((current) =>
        current === nextInstitutionId
          ? current
          : nextInstitutionId,
      );
    };

    window.addEventListener("storage", refreshWorkspace);

    window.addEventListener(
      "arqlique-workspace-changed",
      refreshWorkspace,
    );

    return () => {
      window.removeEventListener(
        "storage",
        refreshWorkspace,
      );

      window.removeEventListener(
        "arqlique-workspace-changed",
        refreshWorkspace,
      );
    };
  }, []);

  // ========================================================
  // LOAD DATA
  // ========================================================

  useEffect(() => {
    void loadCredentialTypes(activeScopeInstitutionId);
    void loadTemplates(activeScopeInstitutionId);
  }, [
    activeScopeInstitutionId,
    loadCredentialTypes,
    loadTemplates,
  ]);

  useEffect(() => {
    void loadCredentials();
  }, [loadCredentials]);

  useEffect(() => {
    void loadArcadePrompts();
  }, [loadArcadePrompts]);

  // ========================================================
  // OPEN CREATIVE STUDIO PROMPT
  // ========================================================

  function chooseArcadePrompt(prompt: ArcadePrompt) {
    setSelectedPromptId(prompt.id);
    setAiPrompt(
      prompt.starter_message || prompt.prompt,
    );
    setAiResponse("");
    setShowAiAssistant(true);
  }

  // ========================================================
  // ISSUE CREDENTIAL
  // ========================================================

  async function handleCredentialSubmission(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setNotice("");
    setError("");

    if (!credentialTitle.trim()) {
      setError("Enter a credential title.");
      return;
    }

    if (!credentialTypeId) {
      setError("Select a credential type.");
      return;
    }

    if (!recipientId.trim()) {
      setError(
        "Enter the recipient account ID required by the credential registry.",
      );
      return;
    }

    if (expirationDate && expirationDate < issueDate) {
      setError(
        "Expiration date cannot be earlier than the issue date.",
      );
      return;
    }

    if (isInstitutionTab && !institutionId) {
      setError(
        "Select an authorised institution workspace before issuing institutional credentials.",
      );
      return;
    }

    setLoading(true);

    try {
      const payload: Record<string, unknown> = {
        title: credentialTitle.trim(),
        credential_type_id: credentialTypeId,
        recipient_id: recipientId.trim(),
        issue_date: issueDate,
        description: credentialDescription.trim() || null,
        credential_data: {
          source: isInstitutionTab
            ? "institutional"
            : "personal",
        },
        achievement_data: {},
      };

      if (templateId) {
        payload.template_id = templateId;
      }

      if (expirationDate) {
        payload.expiration_date = expirationDate;
      }

      if (studentId.trim() && isInstitutionTab) {
        payload.student_id = studentId.trim();
      }

      if (isInstitutionTab && institutionId) {
        payload.institution_id = institutionId;
      }

      const response = await apiRequest(
        "/api/v1/verify/credentials",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );

      const result = unwrap<Credential>(response);

      setNotice(
        `Credential issued successfully. Reference: ${result.credential_number}`,
      );

      setCredentialTitle("");
      setCredentialTypeId("");
      setTemplateId("");
      setRecipientId("");
      setStudentId("");
      setCredentialDescription("");
      setExpirationDate("");

      setShowCreateForm(false);

      await loadCredentials();

      if (result.id) {
        setSelectedCredential(result);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  // ========================================================
  // PUBLIC CREDENTIAL VERIFICATION
  // ========================================================

  const handleVerification = useCallback(
    async (identifierOverride?: string) => {
      const identifier = (
        identifierOverride ?? verificationCode
      ).trim();

      if (!identifier) {
        setError(
          "Enter a credential number or verification identifier.",
        );
        return;
      }

      setVerificationCode(identifier);
      setCheckingCredential(true);
      setError("");
      setNotice("");
      setVerificationResult(null);

      try {
        const response = await apiRequest(
          "/api/v1/verify/verification/check",
          {
            method: "POST",
            body: JSON.stringify({
              identifier,
              raw_value: identifier,
              scanned_value: identifier,
            }),
          },
        );

        const result =
          unwrap<VerificationResult>(response);

        setVerificationResult(result);

        setScannerFeedback(
          result.valid
            ? "The scanned credential was successfully verified."
            : "The scanned value was checked, but the credential could not be verified.",
        );
      } catch (requestError) {
        setError(getErrorMessage(requestError));

        setScannerFeedback(
          "The scanned value could not be checked. Review the value and try again.",
        );
      } finally {
        setCheckingCredential(false);
      }
    },
    [verificationCode],
  );

  // ========================================================
  // PROCESS SCANNED VALUE
  // ========================================================

  const processScannedCode = useCallback(
    (rawValue: string) => {
      const value = rawValue.trim();

      if (!value) return;

      stopScanner();

      setScannerOpen(false);
      setScannerError("");
      setScannerStatus("Code detected.");
      setScannerFeedback(
        "Code detected. Checking the credential registry...",
      );

      setVerificationCode(value);
      setVerificationResult(null);

      void handleVerification(value);
    },
    [handleVerification, stopScanner],
  );

  // ========================================================
  // START CAMERA SCANNER
  // ========================================================

  async function startCameraScanner() {
    stopScanner();

    setScannerError("");
    setScannerFeedback("");
    setScannerStatus("Starting camera...");
    setScannerMode("camera");
    setScannerOpen(true);

    scannedOnceRef.current = false;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera access is unavailable in this browser. Use image upload instead.",
        );
      }

      const video = videoRef.current;

      if (!video) {
        throw new Error(
          "The camera preview is not ready. Please try again.",
        );
      }

      const reader = new BrowserMultiFormatReader();

      scannerReaderRef.current = reader;

      const controls = await reader.decodeFromVideoDevice(
        undefined,
        video,
        (result, _scanError, callbackControls) => {
          if (callbackControls) {
            scannerControlsRef.current =
              callbackControls;
          }

          if (!result || scannedOnceRef.current) {
            return;
          }

          scannedOnceRef.current = true;

          processScannedCode(result.getText());
        },
      );

      scannerControlsRef.current = controls;

      setScannerStatus(
        "Camera active. Position the QR code or barcode inside the frame.",
      );
    } catch (scannerStartError) {
      setScannerError(getErrorMessage(scannerStartError));
      setScannerStatus("");
      stopScanner();
    }
  }

  // ========================================================
  // OPEN CAMERA
  // ========================================================

  function openCameraScanner() {
    setScannerMode("camera");
    setScannerOpen(true);
    setScannerError("");
    setScannerStatus("");
    setScannerFeedback("");

    scannedOnceRef.current = false;

    window.setTimeout(() => {
      void startCameraScanner();
    }, 100);
  }

  // ========================================================
  // OPEN IMAGE UPLOAD
  // ========================================================

  function openImageScanner() {
    setScannerMode("upload");
    setScannerError("");
    setScannerStatus("");
    setScannerFeedback("");

    fileInputRef.current?.click();
  }

  // ========================================================
  // SCAN UPLOADED IMAGE
  // ========================================================

  async function handleScannerImageUpload(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setScannerMode("upload");
    setScannerOpen(true);
    setScannerError("");
    setScannerFeedback("");
    setScannerStatus("Reading uploaded image...");
    setVerificationResult(null);

    let objectUrl: string | null = null;

    try {
      if (!file.type.startsWith("image/")) {
        throw new Error(
          "Select a supported image containing a QR code or barcode.",
        );
      }

      objectUrl = URL.createObjectURL(file);

      const reader = new BrowserMultiFormatReader();

      const result =
        await reader.decodeFromImageUrl(objectUrl);

      const scannedValue = result.getText();

      if (!scannedValue.trim()) {
        throw new Error(
          "No readable code was found in the uploaded image.",
        );
      }

      processScannedCode(scannedValue);
    } catch (scanError) {
      setScannerError(getErrorMessage(scanError));
      setScannerStatus("");
    } finally {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }

      event.target.value = "";
    }
  }

  // ========================================================
  // CLOSE SCANNER
  // ========================================================

  function closeScanner() {
    stopScanner();

    setScannerOpen(false);
    setScannerError("");
    setScannerStatus("");
  }

  // ========================================================
  // REVOKE CREDENTIAL
  // ========================================================

  async function handleRevoke(credential: Credential) {
    const reason = window.prompt(
      "Enter the reason for revoking this credential:",
    );

    if (!reason?.trim()) return;

    setError("");
    setNotice("");

    try {
      await apiRequest(
        `/api/v1/verify/credentials/${credential.id}/revoke`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: reason.trim(),
          }),
        },
      );

      setNotice("Credential revoked successfully.");
      setSelectedCredential(null);

      await loadCredentials();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  // ========================================================
  // CREATE SHARE LINK
  // ========================================================

  async function handleCreateShare(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!selectedCredential) return;

    setError("");
    setNotice("");

    try {
      const payload: Record<string, unknown> = {};

      if (shareRecipientEmail.trim()) {
        payload.recipient_email = shareRecipientEmail.trim();
      }

      if (shareExpiration) {
        const expiration = new Date(shareExpiration);

        if (Number.isNaN(expiration.getTime())) {
          setError("Enter a valid share-link expiration date.");
          return;
        }

        if (expiration <= new Date()) {
          setError("Share-link expiration must be in the future.");
          return;
        }

        payload.expires_at = expiration.toISOString();
      }

      const response = await apiRequest(
        `/api/v1/verify/credentials/${selectedCredential.id}/shares`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );

      const result = unwrap<ShareResult>(response);

      setShareResult(result);
      setShareRecipientEmail("");
      setShareExpiration("");
      setShowShareForm(false);

      setNotice("Credential sharing link created.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  // ========================================================
  // COPY SHARE LINK
  // ========================================================

  async function copyShareLink(token: string) {
    const link =
      `${window.location.origin}/verify/shared/${token}`;

    try {
      await navigator.clipboard.writeText(link);
      setNotice("Share link copied.");
    } catch {
      setNotice(`Share token: ${token}`);
    }
  }

  // ========================================================
  // EXPORT CREDENTIAL
  // ========================================================

  function exportCredential(credential: Credential) {
    setSelectedCredential(credential);

    window.setTimeout(() => {
      window.print();
    }, 100);
  }

  // ========================================================
  // ARCADE ASSISTANT
  // ========================================================

  async function handleAiAssist(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!aiPrompt.trim() && !selectedPromptId) return;

    setAiLoading(true);
    setError("");
    setAiResponse("");

    try {
      const response = await apiRequest(
        "/api/v1/verify/ai/assist",
        {
          method: "POST",
          body: JSON.stringify({
            message: aiPrompt.trim(),
            ...(selectedPromptId
              ? { prompt_id: selectedPromptId }
              : {}),
            ...(isInstitutionTab && institutionId
              ? { institution_id: institutionId }
              : {}),
          }),
        },
      );

      const result =
        unwrap<Record<string, unknown>>(response);

      setAiResponse(
        String(
          result.message ??
            result.response ??
            result.content ??
            JSON.stringify(result, null, 2),
        ),
      );
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setAiLoading(false);
    }
  }

  // ========================================================
  // NAVIGATION TABS
  // ========================================================

  const tabs: {
    id: VerifyTab;
    label: string;
    icon: typeof ShieldCheck;
  }[] = [
    {
      id: "overview",
      label: "Overview",
      icon: BookOpen,
    },
    {
      id: "personal",
      label: "My credentials",
      icon: FileBadge,
    },
    {
      id: "institutional",
      label: "Institutions",
      icon: Building2,
    },
    {
      id: "creative",
      label: "Creative Studio",
      icon: Sparkles,
    },
    {
      id: "check",
      label: "Verify credentials",
      icon: Search,
    },
  ];

  // ========================================================
  // RENDER
  // ========================================================

  return (
    <div className="verify-page verify-v2">

      {/* HEADER */}

      <section className="verify-header">
        <div>
          <div className="verify-eyebrow">
            <span className="verify-eyebrow-dot" />
            ARQLIQUE ECOSYSTEM
          </div>

          <h1>
            Verify<span>.</span>
          </h1>

          <p>
            Create, issue, manage, share and verify trusted digital
            credentials across personal and institutional workspaces.
          </p>
        </div>

        <div className="verify-header-actions">
          <button
            type="button"
            className="verify-outline-button"
            onClick={() => navigate("check")}
          >
            <Search size={17} />
            Verify a credential
          </button>

          <button
            type="button"
            className="verify-primary-button"
            onClick={() =>
              openCredentialCreation(
                institutionId ? "institutional" : "personal",
              )
            }
          >
            <Plus size={17} />
            Create a Credential
          </button>
        </div>
      </section>

      {/* NAVIGATION */}

      <nav className="verify-tabs" aria-label="Verify navigation">
        {tabs.map((tab) => {
          const Icon = tab.icon;

          return (
            <button
              type="button"
              key={tab.id}
              className={
                activeTab === tab.id
                  ? "verify-tab active"
                  : "verify-tab"
              }
              onClick={() => navigate(tab.id)}
            >
              <Icon size={17} />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* NOTIFICATIONS */}

      {(error || notice) && (
        <div
          className={
            error
              ? "verify-inline-notice error"
              : "verify-inline-notice"
          }
          role="status"
        >
          {error || notice}

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => {
              setError("");
              setNotice("");
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ==================================================
          OVERVIEW
      ================================================== */}

      {activeTab === "overview" && (
        <>
          <section className="verify-hero">
            <div className="verify-hero-content">
              <span className="verify-hero-label">
                THE CREDENTIAL TRUST PLATFORM
              </span>

              <h2>
                Every achievement
                <br />
                deserves to be <span>trusted.</span>
              </h2>

              <p>
                Create professional credentials, manage achievements,
                and establish authenticity through one connected platform.
              </p>

              <div className="verify-hero-actions">
                <button
                  type="button"
                  className="verify-hero-button"
                  onClick={() => navigate("personal")}
                >
                  Explore my credentials
                  <ArrowRight size={17} />
                </button>

                <button
                  type="button"
                  className="verify-hero-link"
                  onClick={() => navigate("check")}
                >
                  Check a credential
                  <ArrowUpRight size={16} />
                </button>
              </div>
            </div>

            <div className="verify-hero-visual">
              <div className="verify-visual-orbit orbit-a" />
              <div className="verify-visual-orbit orbit-b" />

              <div className="verify-document">
                <div className="verify-document-top">
                  <span>ARQLIQUE</span>
                  <BadgeCheck size={25} />
                </div>

                <div className="verify-document-seal">
                  <ShieldCheck size={35} />
                </div>

                <span className="verify-document-caption">
                  DIGITAL CREDENTIAL
                </span>

                <strong>Achievement</strong>

                <span className="verify-document-line" />
                <span className="verify-document-line short" />

                <div className="verify-document-footer">
                  <span>SECURE RECORD</span>
                  <CheckCircle2 size={19} />
                </div>
              </div>

              <div className="verify-floating-badge">
                <CheckCircle2 size={17} />
                Trusted credentials
              </div>
            </div>
          </section>

          <section className="verify-stats">
            <article className="verify-stat-card">
              <span className="verify-stat-icon blue">
                <FileBadge size={21} />
              </span>

              <span className="verify-stat-value">
                {loading ? "…" : personalCredentials.length}
              </span>

              <span className="verify-stat-label">
                Personal credentials
              </span>

              <span className="verify-stat-note">
                Records in your personal workspace
              </span>
            </article>

            <article className="verify-stat-card">
              <span className="verify-stat-icon green">
                <BadgeCheck size={21} />
              </span>

              <span className="verify-stat-value">
                {loading ? "…" : verifiedCount}
              </span>

              <span className="verify-stat-label">
                Verifiable credentials
              </span>

              <span className="verify-stat-note">
                Active records in the current view
              </span>
            </article>

            <article className="verify-stat-card">
              <span className="verify-stat-icon purple">
                <Building2 size={21} />
              </span>

              <span className="verify-stat-value">
                {institutionId ? "1" : "0"}
              </span>

              <span className="verify-stat-label">
                Active institution
              </span>

              <span className="verify-stat-note">
                {institutionId
                  ? "Institution workspace available"
                  : "No institution workspace selected"}
              </span>
            </article>

            <article className="verify-stat-card">
              <span className="verify-stat-icon orange">
                <Clock3 size={21} />
              </span>

              <span className="verify-stat-value">
                {loading ? "…" : pendingCount}
              </span>

              <span className="verify-stat-label">
                Pending credentials
              </span>

              <span className="verify-stat-note">
                Awaiting completion
              </span>
            </article>
          </section>

          {/* FEATURES */}

          <section className="verify-section">
            <div className="verify-section-heading">
              <div>
                <span className="verify-section-kicker">
                  ONE CONNECTED PLATFORM
                </span>

                <h2>Everything your credentials need.</h2>

                <p>
                  A unified experience for individuals, institutions
                  and credential verification.
                </p>
              </div>
            </div>

            <div className="verify-feature-grid">
              {features.map((feature) => {
                const Icon = feature.icon;

                return (
                  <article
                    className="verify-feature-card"
                    key={feature.title}
                  >
                    <span className="verify-feature-icon">
                      <Icon size={24} />
                    </span>

                    <h3>{feature.title}</h3>

                    <p>{feature.description}</p>

                    <ArrowUpRight
                      className="verify-feature-arrow"
                      size={19}
                    />
                  </article>
                );
              })}
            </div>
          </section>

          {/* CREATIVE STUDIO PROMOTION */}

          <section className="verify-v2-studio-banner">
            <div className="verify-v2-studio-copy">
              <span className="verify-section-kicker">
                ARQLIQUE VERIFY CREATIVE STUDIO
              </span>

              <h2>
                Bring every achievement to life.
              </h2>

              <p>
                Use ARCADE prompt templates to develop credential
                descriptions, achievement statements, badge content
                and professional design concepts.
              </p>

              <button
                type="button"
                className="verify-primary-button"
                onClick={() => navigate("creative")}
              >
                <Sparkles size={17} />
                Open Creative Studio
                <ArrowRight size={17} />
              </button>
            </div>

            <div className="verify-v2-studio-art">
              <Sparkles size={48} />
              <span>CREATE</span>
              <strong>WITH PURPOSE</strong>
            </div>
          </section>

          {/* QUICK ACTIONS */}

          <section className="verify-section">
            <div className="verify-section-heading">
              <div>
                <span className="verify-section-kicker">
                  GET STARTED
                </span>

                <h2>What would you like to do?</h2>
              </div>
            </div>

            <div className="verify-action-grid">
              <button
                type="button"
                className="verify-action-card"
                onClick={() =>
                  openCredentialCreation("personal")
                }
              >
                <span className="verify-action-icon blue">
                  <FilePlus2 size={23} />
                </span>

                <span>
                  <strong>Create a personal credential</strong>
                  <small>
                    Create a credential in your personal workspace.
                  </small>
                </span>

                <ChevronRight size={19} />
              </button>

              <button
                type="button"
                className="verify-action-card"
                onClick={() => navigate("institutional")}
              >
                <span className="verify-action-icon purple">
                  <Building2 size={23} />
                </span>

                <span>
                  <strong>Institution workspace</strong>
                  <small>
                    Manage institution-authorised credentials.
                  </small>
                </span>

                <ChevronRight size={19} />
              </button>

              <button
                type="button"
                className="verify-action-card"
                onClick={() => navigate("check")}
              >
                <span className="verify-action-icon green">
                  <Fingerprint size={23} />
                </span>

                <span>
                  <strong>Verify a credential</strong>
                  <small>
                    Check a record against the Verify registry.
                  </small>
                </span>

                <ChevronRight size={19} />
              </button>
            </div>
          </section>
        </>
      )}

      {/* ==================================================
          PERSONAL / INSTITUTIONAL WORKSPACES
      ================================================== */}

      {(activeTab === "personal" ||
        activeTab === "institutional") && (
        <section className="verify-workspace">
          <div className="verify-workspace-heading">
            <div>
              <span className="verify-section-kicker">
                {activeTab === "personal"
                  ? "PERSONAL WORKSPACE"
                  : "INSTITUTIONAL WORKSPACE"}
              </span>

              <h2>
                {activeTab === "personal"
                  ? "My credentials"
                  : "Institution credentials"}
              </h2>

              <p>
                {activeTab === "personal"
                  ? "Issue and manage credentials owned by your personal workspace."
                  : "Manage official credential records under your institution's authority."}
              </p>
            </div>

            {(activeTab === "personal" ||
              Boolean(institutionId)) && (
              <button
                type="button"
                className="verify-primary-button"
                onClick={() => setShowCreateForm((value) => !value)}
              >
                <Plus size={17} />
                Create a Credential
              </button>
            )}
          </div>

          {activeTab === "institutional" && !institutionId && (
            <div className="verify-institution-banner">
              <span className="verify-institution-icon">
                <Building2 size={30} />
              </span>

              <div>
                <h3>No institution workspace selected</h3>

                <p>
                  Switch to an authorised institution workspace
                  to manage institution-owned credentials.
                  Personal credential management remains available
                  independently.
                </p>
              </div>
            </div>
          )}

          {/* CREDENTIAL FORM */}

          {showCreateForm && (
            <form
              className="verify-form-card"
              onSubmit={handleCredentialSubmission}
            >
              <div className="verify-form-heading">
                <div>
                  <h3>Create a Credential</h3>

                  <p>
                    Create a credential using an available type
                    and recipient record.
                  </p>
                </div>

                <button
                  type="button"
                  className="verify-close-button"
                  aria-label="Close form"
                  onClick={() => setShowCreateForm(false)}
                >
                  <XCircle size={20} />
                </button>
              </div>

              <div className="verify-form-grid">
                <label>
                  Credential title *
                  <input
                    value={credentialTitle}
                    onChange={(event) =>
                      setCredentialTitle(event.target.value)
                    }
                    placeholder="e.g. Professional Certificate"
                    required
                  />
                </label>

                <label>
                  Credential type *
                  <select
                    value={credentialTypeId}
                    onChange={(event) => {
                      setCredentialTypeId(event.target.value);
                      setTemplateId("");
                    }}
                    required
                    disabled={typesLoading}
                  >
                    <option value="">
                      {typesLoading
                        ? "Loading types..."
                        : "Select credential type"}
                    </option>

                    {credentialTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name} ({type.credential_category})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Recipient account ID *
                  <input
                    value={recipientId}
                    onChange={(event) =>
                      setRecipientId(event.target.value)
                    }
                    placeholder="Recipient UUID"
                    required
                  />

                  <small>
                    Use the recipient record ID recognised by
                    the Verify registry.
                  </small>
                </label>

                {activeTab === "institutional" &&
                  institutionId && (
                    <label>
                      Student record ID
                      <input
                        value={studentId}
                        onChange={(event) =>
                          setStudentId(event.target.value)
                        }
                        placeholder="Optional student UUID"
                      />
                    </label>
                  )}

                <label>
                  Credential template
                  <select
                    value={templateId}
                    onChange={(event) =>
                      setTemplateId(event.target.value)
                    }
                  >
                    <option value="">No template</option>

                    {availableTemplates.map((template) => (
                      <option
                        key={template.id}
                        value={template.id}
                      >
                        {template.name} · v
                        {template.template_version}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Issue date *
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(event) =>
                      setIssueDate(event.target.value)
                    }
                    required
                  />
                </label>

                <label>
                  Expiration date
                  <input
                    type="date"
                    value={expirationDate}
                    min={issueDate}
                    onChange={(event) =>
                      setExpirationDate(event.target.value)
                    }
                  />
                </label>

                <label className="verify-form-full">
                  Description
                  <textarea
                    value={credentialDescription}
                    onChange={(event) =>
                      setCredentialDescription(event.target.value)
                    }
                    placeholder="Describe the qualification, award or achievement..."
                    rows={4}
                  />
                </label>
              </div>

              <div className="verify-submission-notice">
                <LockKeyhole size={17} />

                <span>
                  {activeTab === "institutional"
                    ? "This credential will be issued under the selected institution's authority."
                    : "This credential will be issued in your personal workspace. It will not be represented as institution-issued."}
                </span>
              </div>

              <div className="verify-form-actions">
                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="verify-primary-button"
                  disabled={
                    loading ||
                    typesLoading ||
                    credentialTypes.length === 0 ||
                    (activeTab === "institutional" &&
                      !institutionId)
                  }
                >
                  {loading ? "Creating..." : "Create credential"}
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* SEARCH */}

          <div className="verify-list-toolbar">
            <div className="verify-search-input">
              <Search size={18} />

              <input
                value={searchQuery}
                onChange={(event) =>
                  setSearchQuery(event.target.value)
                }
                placeholder="Search credentials..."
              />
            </div>

            <button
              type="button"
              className="verify-outline-button"
              onClick={() => {
                void loadCredentials();
                void loadCredentialTypes(activeScopeInstitutionId);
                void loadTemplates(activeScopeInstitutionId);
              }}
              disabled={loading}
            >
              Refresh records
            </button>
          </div>

          {/* CREDENTIAL LIST */}

          {loading ? (
            <div className="verify-empty-state">
              <span className="verify-empty-icon">
                <Clock3 size={30} />
              </span>

              <h3>Loading credentials</h3>

              <p>
                Retrieving records from the Verify registry.
              </p>
            </div>
          ) : filteredCredentials.length > 0 ? (
            <div className="verify-credential-list">
              {filteredCredentials.map((credential) => {
                const status = statusLabel(credential);

                return (
                  <article
                    className="verify-credential-card"
                    key={credential.id}
                  >
                    <span className="verify-credential-icon">
                      <FileBadge size={25} />
                    </span>

                    <div className="verify-credential-main">
                      <h3>{credential.title}</h3>

                      <p>{credential.credential_number}</p>

                      <small>
                        Issued {formatDate(credential.issue_date)}
                        {credential.expiration_date
                          ? ` · Expires ${formatDate(
                              credential.expiration_date,
                            )}`
                          : ""}
                      </small>
                    </div>

                    <span
                      className={`verify-status ${statusClass(status)}`}
                    >
                      {status}
                    </span>

                    <div className="verify-credential-actions">
                      <button
                        type="button"
                        className="verify-outline-button"
                        onClick={() =>
                          setSelectedCredential(credential)
                        }
                      >
                        Details
                      </button>

                      <button
                        type="button"
                        className="verify-outline-button"
                        onClick={() =>
                          exportCredential(credential)
                        }
                      >
                        <Download size={15} />
                        PDF
                      </button>

                      {status === "Verified" && (
                        <button
                          type="button"
                          className="verify-outline-button"
                          onClick={() => {
                            setSelectedCredential(credential);
                            setShowShareForm(true);
                          }}
                        >
                          Share
                        </button>
                      )}

                      {status === "Verified" && (
                        <button
                          type="button"
                          className="verify-danger-button"
                          onClick={() =>
                            void handleRevoke(credential)
                          }
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="verify-empty-state">
              <span className="verify-empty-icon">
                <FileBadge size={31} />
              </span>

              <h3>
                {searchQuery
                  ? "No matching credentials"
                  : "No credentials found"}
              </h3>

              <p>
                {searchQuery
                  ? "Try another search term."
                  : "Credential records created in this workspace will appear here."}
              </p>

              {!showCreateForm &&
                !searchQuery &&
                (activeTab === "personal" ||
                  Boolean(institutionId)) && (
                  <button
                    type="button"
                    className="verify-primary-button"
                    onClick={() => setShowCreateForm(true)}
                  >
                    <Plus size={17} />
                    Create your first credential
                  </button>
                )}
            </div>
          )}

          {/* CREDENTIAL DETAILS */}

          {selectedCredential && !showShareForm && (
            <div className="verify-detail-panel">
              <div className="verify-form-heading">
                <div>
                  <span className="verify-section-kicker">
                    CREDENTIAL RECORD
                  </span>

                  <h3>{selectedCredential.title}</h3>
                </div>

                <button
                  type="button"
                  className="verify-close-button"
                  onClick={() => setSelectedCredential(null)}
                  aria-label="Close credential details"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="verify-detail-grid">
                <div>
                  <small>Credential number</small>
                  <strong>
                    {selectedCredential.credential_number}
                  </strong>
                </div>

                <div>
                  <small>Status</small>
                  <strong>
                    {statusLabel(selectedCredential)}
                  </strong>
                </div>

                <div>
                  <small>Issue date</small>
                  <strong>
                    {formatDate(selectedCredential.issue_date)}
                  </strong>
                </div>

                <div>
                  <small>Expiration date</small>
                  <strong>
                    {formatDate(selectedCredential.expiration_date)}
                  </strong>
                </div>

                <div className="verify-form-full">
                  <small>Description</small>
                  <strong>
                    {selectedCredential.description ||
                      "No description provided."}
                  </strong>
                </div>

                {selectedCredential.verification_identifier && (
                  <div className="verify-form-full">
                    <small>Verification identifier</small>
                    <strong className="verify-v2-identifier">
                      {selectedCredential.verification_identifier}
                    </strong>
                  </div>
                )}
              </div>

              <div className="verify-form-actions">
                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() =>
                    exportCredential(selectedCredential)
                  }
                >
                  <Download size={16} />
                  Download PDF
                </button>

                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() => {
                    setVerificationCode(
                      selectedCredential.credential_number,
                    );

                    navigate("check");
                  }}
                >
                  <Search size={16} />
                  Verify record
                </button>

                {statusLabel(selectedCredential) ===
                  "Verified" && (
                  <button
                    type="button"
                    className="verify-primary-button"
                    onClick={() => setShowShareForm(true)}
                  >
                    <Globe2 size={16} />
                    Create share link
                  </button>
                )}
              </div>
            </div>
          )}

          {/* SHARE FORM */}

          {showShareForm && selectedCredential && (
            <form
              className="verify-form-card"
              onSubmit={handleCreateShare}
            >
              <div className="verify-form-heading">
                <div>
                  <h3>Share credential</h3>
                  <p>{selectedCredential.title}</p>
                </div>

                <button
                  type="button"
                  className="verify-close-button"
                  onClick={() => setShowShareForm(false)}
                  aria-label="Close sharing form"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="verify-form-grid">
                <label>
                  Recipient email
                  <input
                    type="email"
                    value={shareRecipientEmail}
                    onChange={(event) =>
                      setShareRecipientEmail(event.target.value)
                    }
                    placeholder="recipient@example.com"
                  />
                </label>

                <label>
                  Link expiration
                  <input
                    type="datetime-local"
                    value={shareExpiration}
                    min={new Date().toISOString().slice(0, 16)}
                    onChange={(event) =>
                      setShareExpiration(event.target.value)
                    }
                  />
                </label>
              </div>

              <div className="verify-form-actions">
                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() => setShowShareForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="verify-primary-button"
                >
                  Create share link
                  <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}

          {/* SHARE RESULT */}

          {shareResult && (
            <div className="verify-share-result">
              <CheckCircle2 size={19} />

              <div>
                <strong>Share link created</strong>
                <p>Token: {shareResult.share_token}</p>
              </div>

              <button
                type="button"
                className="verify-outline-button"
                onClick={() =>
                  void copyShareLink(shareResult.share_token)
                }
              >
                Copy link
              </button>
            </div>
          )}
        </section>
      )}

      {/* ==================================================
          CREATIVE STUDIO
      ================================================== */}

      {activeTab === "creative" && (
        <section className="verify-v2-creative">
          <div className="verify-v2-creative-hero">
            <div>
              <span className="verify-section-kicker">
                ARQLIQUE VERIFY · CREATIVE STUDIO
              </span>

              <h2>
                Design credentials
                <br />
                <span>with intelligence.</span>
              </h2>

              <p>
                Start with a guided prompt, develop your credential
                content with ARCADE, and move into credential creation.
              </p>

              <button
                type="button"
                className="verify-primary-button"
                onClick={() =>
                  openCredentialCreation(
                    institutionId ? "institutional" : "personal",
                  )
                }
              >
                <FilePlus2 size={17} />
                Create a Credential
                <ArrowRight size={17} />
              </button>
            </div>

            <div className="verify-v2-creative-symbol">
              <Sparkles size={55} />
              <span>CREATIVE</span>
              <strong>STUDIO</strong>
            </div>
          </div>

          <div className="verify-v2-prompt-heading">
            <div>
              <span className="verify-section-kicker">
                START WITH A PROMPT
              </span>

              <h3>Choose your creative direction.</h3>

              <p>
                Select a prompt template to guide ARCADE.
              </p>
            </div>

            <span className="verify-v2-prompt-count">
              {arcadePrompts.length} templates
            </span>
          </div>

          <div className="verify-v2-prompt-grid">
            {arcadePrompts.slice(0, 10).map((prompt, index) => (
              <button
                type="button"
                key={prompt.id}
                className={
                  selectedPromptId === prompt.id
                    ? "verify-v2-prompt-card active"
                    : "verify-v2-prompt-card"
                }
                onClick={() => chooseArcadePrompt(prompt)}
              >
                <span className="verify-v2-prompt-number">
                  {String(index + 1).padStart(2, "0")}
                </span>

                <span className="verify-v2-prompt-category">
                  {prompt.category}
                </span>

                <strong>{prompt.title}</strong>

                <p>{prompt.description}</p>

                <span className="verify-v2-prompt-action">
                  Use this prompt
                  <ArrowUpRight size={15} />
                </span>
              </button>
            ))}
          </div>

          <div className="verify-v2-studio-workspace">
            <div className="verify-v2-studio-workspace-heading">
              <div>
                <span className="verify-section-kicker">
                  ARCADE CREATIVE ASSISTANT
                </span>

                <h3>Develop your credential content.</h3>

                <p>
                  Refine your prompt, provide the relevant details,
                  and ask ARCADE to help with the content.
                </p>
              </div>

              <span className="verify-ai-icon">
                <Sparkles size={22} />
              </span>
            </div>

            {selectedPrompt && (
              <div className="verify-v2-selected-prompt">
                <span>SELECTED TEMPLATE</span>
                <strong>{selectedPrompt.title}</strong>
                <p>{selectedPrompt.description}</p>
              </div>
            )}

            <form
              className="verify-ai-form"
              onSubmit={handleAiAssist}
            >
              <label htmlFor="verify-v2-ai-prompt">
                Your creative instructions
              </label>

              <textarea
                id="verify-v2-ai-prompt"
                rows={5}
                value={aiPrompt}
                onChange={(event) =>
                  setAiPrompt(event.target.value)
                }
                placeholder="Describe the credential, achievement, recipient context or design direction..."
              />

              <div className="verify-v2-ai-actions">
                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() => {
                    setAiPrompt("");
                    setAiResponse("");
                    setSelectedPromptId("");
                  }}
                >
                  Clear
                </button>

                <button
                  type="submit"
                  className="verify-primary-button"
                  disabled={aiLoading || !aiPrompt.trim()}
                >
                  <Sparkles size={17} />
                  {aiLoading ? "Working..." : "Generate with ARCADE"}
                </button>
              </div>
            </form>

            {aiResponse && (
              <div className="verify-ai-response verify-v2-ai-response">
                <div>
                  <Sparkles size={18} />
                  <strong>ARCADE response</strong>
                </div>

                <p>{aiResponse}</p>

                <button
                  type="button"
                  className="verify-outline-button"
                  onClick={() => {
                    setCredentialDescription(aiResponse);
                    setCredentialTitle(
                      selectedPrompt?.title || "",
                    );

                    openCredentialCreation(
                      institutionId ? "institutional" : "personal",
                    );
                  }}
                >
                  Use content in a new credential
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>

          <div className="verify-v2-studio-footer">
            <div>
              <ShieldCheck size={20} />

              <span>
                ARCADE assists with content creation. Credential
                issuance and verification remain subject to the
                Verify registry and its authorisation rules.
              </span>
            </div>

            <button
              type="button"
              className="verify-primary-button"
              onClick={() =>
                openCredentialCreation(
                  institutionId ? "institutional" : "personal",
                )
              }
            >
              <Plus size={17} />
              Create a Credential
            </button>
          </div>
        </section>
      )}

      {/* ==================================================
          PUBLIC VERIFICATION
      ================================================== */}

      {activeTab === "check" && (
        <section className="verify-check-workspace">
          <div className="verify-check-intro">
            <span className="verify-check-icon">
              <Fingerprint size={32} />
            </span>

            <span className="verify-section-kicker">
              CREDENTIAL AUTHENTICITY
            </span>

            <h2>Verify a credential.</h2>

            <p>
              Enter a credential number or signed verification
              identifier, scan its QR code or barcode, or upload
              an image to check its status against the ARQLIQUE registry.
            </p>
          </div>

          <div className="verify-check-card">
            <label htmlFor="verify-code">
              Credential number or verification identifier
            </label>

            <div className="verify-search-input">
              <Search size={19} />

              <input
                id="verify-code"
                value={verificationCode}
                onChange={(event) => {
                  setVerificationCode(event.target.value);
                  setVerificationResult(null);
                  setScannerFeedback("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleVerification();
                  }
                }}
                placeholder="Enter credential number or identifier"
              />

              {verificationCode && (
                <button
                  type="button"
                  aria-label="Clear credential number"
                  onClick={() => {
                    setVerificationCode("");
                    setVerificationResult(null);
                    setScannerFeedback("");
                  }}
                >
                  <XCircle size={17} />
                </button>
              )}
            </div>

            <button
              type="button"
              className="verify-primary-button verify-check-button"
              onClick={() => void handleVerification()}
              disabled={checkingCredential}
            >
              {checkingCredential
                ? "Checking..."
                : "Check credential"}

              <ArrowRight size={17} />
            </button>

            <div className="verify-scanner-divider">
              <span>OR SCAN A CREDENTIAL</span>
            </div>

            <div className="verify-scanner-actions">
              <button
                type="button"
                className="verify-outline-button"
                onClick={openCameraScanner}
              >
                <Camera size={18} />
                Scan with camera
              </button>

              <button
                type="button"
                className="verify-outline-button"
                onClick={openImageScanner}
              >
                <ImagePlus size={18} />
                Upload QR / barcode image
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) =>
                  void handleScannerImageUpload(event)
                }
              />
            </div>

            {/* SCANNER */}

            {scannerOpen && (
              <div className="verify-scanner-panel">
                <div className="verify-scanner-heading">
                  <div>
                    <span className="verify-section-kicker">
                      {scannerMode === "camera"
                        ? "LIVE SCANNER"
                        : "IMAGE SCANNER"}
                    </span>

                    <h3>
                      {scannerMode === "camera"
                        ? "Position the code in the frame"
                        : "Processing credential image"}
                    </h3>
                  </div>

                  <button
                    type="button"
                    className="verify-close-button"
                    onClick={closeScanner}
                    aria-label="Close scanner"
                  >
                    <X size={19} />
                  </button>
                </div>

                {scannerMode === "camera" && (
                  <div className="verify-camera-frame">
                    <video
                      ref={videoRef}
                      className="verify-camera-video"
                      autoPlay
                      muted
                      playsInline
                    />

                    <div className="verify-camera-overlay">
                      <span className="verify-camera-corner top-left" />
                      <span className="verify-camera-corner top-right" />
                      <span className="verify-camera-corner bottom-left" />
                      <span className="verify-camera-corner bottom-right" />
                    </div>
                  </div>
                )}

                {scannerMode === "upload" && (
                  <div className="verify-upload-progress">
                    <ScanLine size={28} />

                    <span>
                      Reading the uploaded image for QR codes
                      and supported barcodes.
                    </span>
                  </div>
                )}

                {scannerStatus && (
                  <p className="verify-scanner-status">
                    {scannerStatus}
                  </p>
                )}

                {scannerError && (
                  <div className="verify-scanner-error">
                    <XCircle size={17} />
                    <span>{scannerError}</span>
                  </div>
                )}

                {scannerFeedback && (
                  <div className="verify-scanner-feedback">
                    <CheckCircle2 size={17} />
                    <span>{scannerFeedback}</span>
                  </div>
                )}

                <div className="verify-scanner-footer">
                  {scannerMode === "camera" && (
                    <button
                      type="button"
                      className="verify-outline-button"
                      onClick={() => void startCameraScanner()}
                    >
                      <Camera size={16} />
                      Restart camera
                    </button>
                  )}

                  <button
                    type="button"
                    className="verify-outline-button"
                    onClick={closeScanner}
                  >
                    Close scanner
                  </button>
                </div>
              </div>
            )}

            {/* VERIFICATION RESULT */}

            {verificationResult && (
              <div className="verify-verification-result">
                <span
                  className={
                    verificationResult.valid
                      ? "verify-result-icon valid"
                      : "verify-result-icon invalid"
                  }
                >
                  {verificationResult.valid ? (
                    <CheckCircle2 size={24} />
                  ) : (
                    <XCircle size={24} />
                  )}
                </span>

                <div>
                  <strong>
                    {verificationResult.valid
                      ? "Credential is valid"
                      : "Credential is not valid"}
                  </strong>

                  <p>{verificationResult.message}</p>

                  {verificationResult.credential && (
                    <div className="verify-detail-grid">
                      <div>
                        <small>Title</small>
                        <strong>
                          {verificationResult.credential.title}
                        </strong>
                      </div>

                      <div>
                        <small>Credential number</small>
                        <strong>
                          {
                            verificationResult.credential
                              .credential_number
                          }
                        </strong>
                      </div>

                      <div>
                        <small>Issue date</small>
                        <strong>
                          {formatDate(
                            verificationResult.credential.issue_date,
                          )}
                        </strong>
                      </div>

                      <div>
                        <small>Expiration</small>
                        <strong>
                          {formatDate(
                            verificationResult.credential
                              .expiration_date,
                          )}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="verify-check-security">
              <LockKeyhole size={16} />

              <span>
                Verification results are based on records available
                in the official registry. Scanning does not automatically
                open external links.
              </span>
            </div>
          </div>

          <div className="verify-check-footnote">
            <CheckCircle2 size={18} />

            <span>
              A personal credential is distinct from an
              institution-issued qualification. The issuer and
              credential status determine what the registry can establish.
            </span>
          </div>
        </section>
      )}

      {/* ==================================================
          ARCADE ASSISTANT PROMOTION
      ================================================== */}

      {activeTab !== "creative" && (
        <section className="verify-ai-panel">
          <div className="verify-ai-heading">
            <span className="verify-ai-icon">
              <Sparkles size={21} />
            </span>

            <div>
              <span className="verify-section-kicker">
                ARQLIQUE ARCADE
              </span>

              <h3>AI credential assistant</h3>

              <p>
                Get help with credential descriptions, achievement
                statements and professional design ideas.
              </p>
            </div>

            <button
              type="button"
              className="verify-outline-button"
              onClick={() =>
                navigate("creative")
              }
            >
              Open Creative Studio
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}

      {/* ==================================================
          PRINTABLE CREDENTIAL
      ================================================== */}

      {selectedCredential && (
        <section className="verify-v2-print-document">
          <div className="verify-v2-print-header">
            <strong>ARQLIQUE</strong>
            <span>VERIFIED DIGITAL CREDENTIAL</span>
          </div>

          <div className="verify-v2-print-body">
            <span className="verify-v2-print-kicker">
              CERTIFICATE OF ACHIEVEMENT
            </span>

            <h1>{selectedCredential.title}</h1>

            <p>
              This credential has been recorded in the
              ARQLIQUE Verify registry.
            </p>

            {selectedCredential.description && (
              <p>{selectedCredential.description}</p>
            )}

            <div className="verify-v2-print-details">
              <div>
                <span>Credential number</span>
                <strong>
                  {selectedCredential.credential_number}
                </strong>
              </div>

              <div>
                <span>Issue date</span>
                <strong>
                  {formatDate(selectedCredential.issue_date)}
                </strong>
              </div>

              <div>
                <span>Expiration date</span>
                <strong>
                  {formatDate(
                    selectedCredential.expiration_date,
                  )}
                </strong>
              </div>

              <div>
                <span>Registry status</span>
                <strong>
                  {statusLabel(selectedCredential)}
                </strong>
              </div>
            </div>

            {selectedCredential.verification_identifier && (
              <div className="verify-v2-print-identifier">
                <span>Signed verification identifier</span>
                <strong>
                  {selectedCredential.verification_identifier}
                </strong>
              </div>
            )}
          </div>

          <div className="verify-v2-print-footer">
            <span>ARQLIQUE VERIFY</span>
            <span>Credentials. Trust. Verification.</span>
          </div>
        </section>
      )}

      {/* FOOTER */}

      <footer className="verify-footer">
        <span>ARQLIQUE VERIFY</span>
        <span>Credentials. Trust. Verification.</span>
      </footer>
    </div>
  );
}

export default VerifyPage;