import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import InstitutionGatewayPage from "./pages/InstitutionGatewayPage";
import ArqliquepayPage from "./pages/ArqliquepayPage";
import TrailerPage from "./pages/TrailerPage";
import AboutPage from "./pages/AboutPage";
import TriviaPage from "./pages/TriviaPage";
import StudioInvitationAcceptPage from "./pages/StudioInvitationAcceptPage";
import ArcadePage from "./pages/ArcadePage";
import AcademicsPage from "./pages/AcademicsPage";
import LearnPage from "./pages/LearnPage";
import AssessPage from "./pages/AssessPage";
import VerifyPage from "./pages/VerifyPage";
import NestPage from "./pages/NestPage";
import StudioPage from "./pages/StudioPage";

import DownloadPage from "./pages/DownloadPage";
import TehraPage from "./pages/TehraPage";
import WebServicesPage from "./pages/WebServicesPage";
import WebIntegrationPage from "./pages/WebIntegrationPage";
import GoogleMfaVerificationPage from "./pages/GoogleMfaVerificationPage";
import PlatformAdminPage from "./pages/PlatformAdminPage";

import type { Session } from "@supabase/supabase-js";

import { useGsap } from "./hooks/useGsap";
import PortalAccessGate from "./PortalAccessGate";
import { motion, AnimatePresence } from "motion/react";
import AuthPage from "./pages/AuthPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import { useWorkspace } from "./contexts/WorkspaceContext";

import { ArcadeScreenProvider } from "./arcade/context/ArcadeScreenContext";

import {
  getCurrentSession,
  getAuthSecurityState,
  onAuthStateChange,
  signOut,
} from "./lib/auth";

import { apiRequest } from "./lib/api/client";

import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  Brain,
  CalendarDays,
  Camera,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock3,
  ExternalLink,
  Globe2,
  Grid2X2,
  HelpCircle,
  LogOut,
  Menu,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Settings,
  ShoppingBag,
  School,
  Sparkles,
  Upload,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

import { BrowserMultiFormatReader } from "@zxing/browser";

import "./App.css";
import gsap from "gsap";

// ---------------------------------------------------------
// ICONS
// ---------------------------------------------------------

type IconName =
  | "grid"
  | "school"
  | "book"
  | "check"
  | "globe"
  | "studio"
  | "brain"
  | "shop"
  | "settings"
  | "help"
  | "search"
  | "bell"
  | "arrow"
  | "users"
  | "calendar"
  | "chart"
  | "plus"
  | "clock"
  | "menu"
  | "chevron"
  | "external"
  | "wallet";

const iconComponents: Record<IconName, LucideIcon> = {
  grid: Grid2X2,
  school: School,
  book: BookOpen,
  check: CheckSquare,
  globe: Globe2,
  studio: Activity,
  brain: Brain,
  shop: ShoppingBag,
  settings: Settings,
  help: HelpCircle,
  search: Search,
  bell: Bell,
  arrow: ArrowRight,
  users: Users,
  calendar: CalendarDays,
  chart: Activity,
  plus: Plus,
  clock: Clock3,
  menu: Menu,
  chevron: ChevronRight,
  external: ExternalLink,
  wallet: Wallet,
};

function Icon({
  name,
  size = 20,
}: {
  name: IconName;
  size?: number;
}) {
  const LucideIconComponent = iconComponents[name];

  return (
    <LucideIconComponent
      size={size}
      strokeWidth={1.7}
      aria-hidden="true"
    />
  );
}

// ---------------------------------------------------------
// PRODUCT DEFINITIONS
// ---------------------------------------------------------

type Product = {
  name: string;
  description: string;
  icon: IconName;
  color: string;
  background: string;
};

const products: Product[] = [
  {
    name: "Academics",
    description:
      "Institution management, admissions and academic records",
    icon: "school",
    color: "#4263eb",
    background: "#edf1ff",
  },
  {
    name: "Learn",
    description:
      "Courses, learning management and virtual classrooms",
    icon: "book",
    color: "#0891b2",
    background: "#e6f8fc",
  },
  {
    name: "Assess",
    description:
      "Examinations, assessments, grading and results",
    icon: "check",
    color: "#0f9f76",
    background: "#e4f8ef",
  },
  {
    name: "Verify",
    description:
      "Academic credentials and qualification verification",
    icon: "check",
    color: "#2563eb",
    background: "#eaf0ff",
  },
  {
    name: "ARCADE",
    description:
      "Your AI assistant across the ARQLIQUE ecosystem",
    icon: "brain",
    color: "#db4e86",
    background: "#ffedf5",
  },
  {
    name: "Trivia",
    description:
      "Discover, purchase and access educational materials and resources",
    icon: "book",
    color: "#3157d5",
    background: "#edf2ff",
  },
  {
    name: "Studio",
    description:
      "Creator workspaces, learning offerings and packages",
    icon: "studio",
    color: "#db7b21",
    background: "#fff1df",
  },
  {
    name: "Nest",
    description:
      "A complete virtual-school experience for international and remote students",
    icon: "globe",
    color: "#7c4ce0",
    background: "#f1eaff",
  },
  {
    name: "TEHRA",
    description:
      "Advertising campaigns and campaign management",
    icon: "chart",
    color: "#ea580c",
    background: "#fff0e5",
  },
  {
    name: "TRAILER",
    description:
      "Centralized notifications, email communication and messaging orchestration",
    icon: "bell",
    color: "#7c4ce0",
    background: "#f1eaff",
  },
  {
    name: "ARQLIQUEPAY",
    description:
      "Payments, transactions and financial services across the ARQLIQUE ecosystem",
    icon: "wallet",
    color: "#0f9f76",
    background: "#e4f8ef",
  },
  {
    name: "Web Services",
    description:
      "API keys, API access and platform services",
    icon: "globe",
    color: "#0284c7",
    background: "#e0f2fe",
  },
  {
    name: "Web Integration",
    description:
      "Domain management, custom domains and subdomain routing",
    icon: "globe",
    color: "#0d9488",
    background: "#e6fffb",
  },
];

// ---------------------------------------------------------
// PRODUCT TASKBARS
// ---------------------------------------------------------

const productTaskbars: Record<string, string[]> = {
  Academics: [
    "Overview",
    "Sessions & terms",
    "Programmes",
    "Classes",
    "Academic records",
  ],

  Learn: [
    "Overview",
    "Courses",
    "Learning paths",
    "Classrooms",
    "Enrolments",
    "Progress",
  ],

  Assess: [
    "Overview",
    "Assessments",
    "Question bank",
    "Candidates",
    "Exam centres",
    "Results",
  ],

  Verify: [
    "Overview",
    "Verification requests",
    "Credentials",
    "Reports",
  ],

  ARCADE: [
    "Assistant",
    "Conversations",
    "Knowledge",
    "Integrations",
  ],

  Studio: [
    "Overview",
    "Courses",
    "Audience",
    "Products",
    "Insights",
  ],

  Nest: [
    "School home",
    "My learning",
    "Classes",
    "Timetable",
    "Community",
  ],

  TEHRA: [
    "Overview",
    "Campaigns",
    "Audiences",
    "Analytics",
  ],

  TRAILER: [
    "Overview",
    "Notifications",
    "Email",
    "Connections",
    "Templates",
    "Preferences",
    "Analytics",
  ],

  ARQLIQUEPAY: [
    "Overview",
    "Transactions",
    "Payment methods",
    "Customers",
    "Settlement",
    "Reports",
    "Settings",
  ],

  "Web Services": [
    "Overview",
    "API applications",
    "Credentials",
    "Usage",
    "Logs",
  ],

  "Web Integration": [
    "Overview",
    "Domains",
    "Webhooks",
    "Connections",
    "Logs",
  ],
};

// ---------------------------------------------------------
// INITIAL ACTIVITY
// ---------------------------------------------------------

const initialActivities = [
  {
    title: "Workspace created",
    description:
      "Your ARQLIQUE workspace is ready to configure.",
    time: "Getting started",
    icon: "studio" as IconName,
    color: "#4263eb",
  },
  {
    title: "Products available",
    description:
      "Explore the tools available in your ecosystem.",
    time: "Explore products",
    icon: "grid" as IconName,
    color: "#0891b2",
  },
  {
    title: "Account settings",
    description:
      "Review your profile and workspace preferences.",
    time: "Account",
    icon: "settings" as IconName,
    color: "#7c4ce0",
  },
];

type ScannerControls = {
  stop: () => void | Promise<void>;
};

// ---------------------------------------------------------
// SCANNER DESTINATION SECURITY
// ---------------------------------------------------------

function getSafeArqliqueDestination(
  scannedValue: string,
): string | null {
  const value = scannedValue.trim();

  if (!value) return null;

  try {
    let destination: URL;

    if (value.startsWith("/") && !value.startsWith("//")) {
      destination = new URL(value, window.location.origin);
    } else if (/^https?:\/\//i.test(value)) {
      destination = new URL(value);
    } else {
      return null;
    }

    if (destination.username || destination.password) {
      return null;
    }

    const currentOrigin = window.location.origin;

    const isSameOrigin =
      destination.origin === currentOrigin;

    const configuredHosts = (
      import.meta.env.VITE_ARQLIQUE_ALLOWED_HOSTS ?? ""
    )
      .split(",")
      .map((host: string) => host.trim().toLowerCase())
      .filter(Boolean);

    const allowedHosts = new Set([
      window.location.hostname.toLowerCase(),
      ...configuredHosts,
    ]);

    const isApprovedArqliqueHost =
      destination.protocol === "https:" &&
      allowedHosts.has(destination.hostname.toLowerCase());

    if (!isSameOrigin && !isApprovedArqliqueHost) {
      return null;
    }

    return destination.href;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------
// APPLICATION
// ---------------------------------------------------------

function App() {
  const { workspace, clearWorkspace } = useWorkspace();

  const workspaceTypeLabels: Record<string, string> = {
    personal: "PERSONAL WORKSPACE",
    institution: "INSTITUTION WORKSPACE",
    organisation: "ORGANISATION WORKSPACE",
    examination_body: "EXAMINATION BODY",
    studio: "STUDIO WORKSPACE",
    nest: "NEST WORKSPACE",
    tehra: "TEHRA WORKSPACE",
  };

  const workspaceTypeLabel =
    workspaceTypeLabels[workspace.kind] ??
    "PERSONAL WORKSPACE";

  const workspaceInitial =
    workspace.name.trim().charAt(0).toUpperCase() || "A";

  const [activePage, setActivePage] = useState("Overview");

  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [mfaPending, setMfaPending] = useState(false);

  const [platformAdminAccess, setPlatformAdminAccess] =
    useState(false);

  const [platformAdminChecked, setPlatformAdminChecked] =
    useState(false);

  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("acadence-theme") === "dark",
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");

  const [showNotifications, setShowNotifications] =
    useState(false);

  const [featuredIndex, setFeaturedIndex] = useState(0);

  const [activeTaskbarAction, setActiveTaskbarAction] =
    useState("");

  const [arcadeOpen, setArcadeOpen] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);

  const [scannerMode, setScannerMode] = useState<
    "camera" | "upload"
  >("camera");

  const [scannerError, setScannerError] = useState("");
  const [scannerStatus, setScannerStatus] = useState("");
  const [scannerFeedback, setScannerFeedback] = useState("");

  const [scannerDestination, setScannerDestination] =
    useState<string | null>(null);

  const [scannerRawValue, setScannerRawValue] = useState("");

  const pageContentRef = useRef<HTMLDivElement | null>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const previousPageRef = useRef("Overview");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const scannerControlsRef =
    useRef<ScannerControls | null>(null);

  const scannerReaderRef =
    useRef<BrowserMultiFormatReader | null>(null);

  const scannedOnceRef = useRef(false);

  const featuredProduct = products[featuredIndex] ?? products[0];

  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.description}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const activeProduct = products.find(
    (product) => product.name === activePage,
  );

  const currentIcon: IconName =
    activeProduct?.icon ??
    (activePage === "My activity"
      ? "chart"
      : activePage === "Settings"
        ? "settings"
        : activePage === "Help & support"
          ? "help"
          : "grid");

  const taskbarActions =
    productTaskbars[activePage] ?? [];

  const isFullscreenProduct = [
    "Academics",
    "Nest",
    "Studio",
  ].includes(activePage);

  // ---------------------------------------------------------
  // AUTHENTICATION AND SESSION SECURITY
  // ---------------------------------------------------------

  useEffect(() => {
    let mounted = true;
    let revision = 0;

    async function evaluateSession(session: Session | null) {
      const currentRevision = ++revision;

      if (!mounted) return;

      setAuthReady(false);

      if (!session) {
        if (!mounted || currentRevision !== revision) return;

        setIsAuthenticated(false);
        setMfaPending(false);
        setPlatformAdminAccess(false);
        setPlatformAdminChecked(true);

        clearWorkspace();
        setAuthReady(true);
        return;
      }

      try {
        const security = await getAuthSecurityState(session);

        if (!mounted || currentRevision !== revision) return;

        setIsAuthenticated(true);

        setMfaPending(
          security.mfaRequired && !security.mfaVerified,
        );

        setAuthReady(true);
      } catch (error) {
        console.error(
          "ARQLIQUE session security check failed:",
          error,
        );

        if (!mounted || currentRevision !== revision) return;

        setIsAuthenticated(false);
        setMfaPending(false);
        setPlatformAdminAccess(false);
        setPlatformAdminChecked(true);

        clearWorkspace();
        setAuthReady(true);
      }
    }

    const {
      data: { subscription },
    } = onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        void evaluateSession(session);
      }, 0);
    });

    void getCurrentSession()
      .then((session) => evaluateSession(session))
      .catch(() => evaluateSession(null));

    return () => {
      mounted = false;
      revision += 1;
      subscription.unsubscribe();
    };
  }, [clearWorkspace]);

  // ---------------------------------------------------------
  // PLATFORM ADMIN ACCESS
  // ---------------------------------------------------------

  useEffect(() => {
    let mounted = true;

    async function checkPlatformAdminAccess() {
      if (!authReady || !isAuthenticated || mfaPending) {
        if (!mounted) return;

        setPlatformAdminAccess(false);
        setPlatformAdminChecked(authReady);

        if (activePage === "Super Admin") {
          setActivePage("Overview");
        }

        return;
      }

      setPlatformAdminChecked(false);

      try {
        await apiRequest("/api/v1/platform-admin/me");

        if (!mounted) return;

        setPlatformAdminAccess(true);
        setPlatformAdminChecked(true);
      } catch (error) {
        if (!mounted) return;

        setPlatformAdminAccess(false);
        setPlatformAdminChecked(true);

        console.error(
          "ARQLIQUE platform administrator verification failed:",
          error,
        );

        if (activePage === "Super Admin") {
          setActivePage("Overview");
        }
      }
    }

    void checkPlatformAdminAccess();

    return () => {
      mounted = false;
    };
  }, [
    authReady,
    isAuthenticated,
    mfaPending,
    activePage,
  ]);

  // ---------------------------------------------------------
  // THEME
  // ---------------------------------------------------------

  useEffect(() => {
    localStorage.setItem(
      "acadence-theme",
      darkMode ? "dark" : "light",
    );
  }, [darkMode]);

  useEffect(() => {
    setActiveTaskbarAction(
      productTaskbars[activePage]?.[0] ?? "",
    );
  }, [activePage]);

  // ---------------------------------------------------------
  // PAGE SCROLL RESTORATION
  // ---------------------------------------------------------

  useLayoutEffect(() => {
    const pageContent = pageContentRef.current;

    if (!pageContent) return;

    const previousPage = previousPageRef.current;

    scrollPositionsRef.current[previousPage] =
      pageContent.scrollTop;

    const savedPosition =
      scrollPositionsRef.current[activePage] ?? 0;

    pageContent.scrollTop = savedPosition;

    previousPageRef.current = activePage;
  }, [activePage]);

  // ---------------------------------------------------------
  // GSAP ANIMATIONS
  // ---------------------------------------------------------

  const dashboardRef = useGsap<HTMLElement>(
    (element, timeline) => {
      timeline.from(
        element.querySelectorAll(
          ".welcome-section, .stat-card, .product-card",
        ),
        {
          opacity: 0,
          y: 18,
          stagger: 0.06,
          duration: 0.5,
          ease: "power2.out",
          clearProps: "opacity,transform",
        },
      );
    },
  );

  const showcaseRef = useGsap<HTMLElement>(
    (element, timeline) => {
      timeline
        .from(element.querySelector(".showcase-heading"), {
          opacity: 0,
          y: 28,
          duration: 0.7,
          ease: "power3.out",
        })
        .from(
          element.querySelector(".featured-product-panel"),
          {
            opacity: 0,
            y: 32,
            scale: 0.98,
            duration: 0.8,
            ease: "power3.out",
          },
          "-=0.35",
        )
        .from(
          element.querySelectorAll(".showcase-selector"),
          {
            opacity: 0,
            y: 12,
            stagger: 0.045,
            duration: 0.35,
            ease: "power2.out",
          },
          "-=0.35",
        );

      const visual = element.querySelector("[data-gsap-visual]");

      if (visual) {
        gsap.from(visual, {
          opacity: 0,
          scale: 0.85,
          rotate: -6,
          duration: 1,
          ease: "elastic.out(1, 0.7)",
          delay: 0.15,
        });
      }
    },
  );

  // ---------------------------------------------------------
  // GLOBAL KEYBOARD SHORTCUTS
  // ---------------------------------------------------------

  useEffect(() => {
    function handleGlobalKeyboard(event: KeyboardEvent) {
      if (
        event.altKey &&
        event.key.toLowerCase() === "a" &&
        !event.repeat
      ) {
        event.preventDefault();
        setArcadeOpen(true);
      }

      if (event.key === "Escape") {
        setArcadeOpen(false);
        setScannerOpen(false);
        setSidebarOpen(false);
        setShowNotifications(false);
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();

        const input = document.querySelector<HTMLInputElement>(
          ".search-box input",
        );

        input?.focus();
      }
    }

    window.addEventListener("keydown", handleGlobalKeyboard);

    return () => {
      window.removeEventListener("keydown", handleGlobalKeyboard);
    };
  }, []);

  // ---------------------------------------------------------
  // MOBILE DOUBLE TAP
  // ---------------------------------------------------------

  useEffect(() => {
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    function handleMobileDoubleTap(event: TouchEvent) {
      if (event.touches.length !== 1) return;

      const touch = event.touches[0];
      const now = performance.now();

      const timeDifference = now - lastTapTime;

      const distance = Math.hypot(
        touch.clientX - lastTapX,
        touch.clientY - lastTapY,
      );

      const isDoubleTap =
        timeDifference > 0 &&
        timeDifference < 340 &&
        distance < 48;

      if (isDoubleTap) {
        event.preventDefault();
        setArcadeOpen(true);
        lastTapTime = 0;
        return;
      }

      lastTapTime = now;
      lastTapX = touch.clientX;
      lastTapY = touch.clientY;
    }

    window.addEventListener(
      "touchstart",
      handleMobileDoubleTap,
      {
        capture: true,
        passive: false,
      },
    );

    return () => {
      window.removeEventListener(
        "touchstart",
        handleMobileDoubleTap,
        true,
      );
    };
  }, []);

  // ---------------------------------------------------------
  // QR AND BARCODE SCANNER
  // ---------------------------------------------------------

  const processScannedCode = useCallback(
    (rawValue: string) => {
      const value = rawValue.trim();

      setScannerRawValue(value);
      setScannerError("");
      setScannerDestination(null);

      if (!value) {
        setScannerError("The scanned code is empty.");
        return;
      }

      const isArqliqueCode =
        /^ARQLIQUE:/i.test(value) ||
        /^ARQ-[A-Z0-9-]+$/i.test(value);

      if (isArqliqueCode) {
        window.dispatchEvent(
          new CustomEvent("arqlique:code-scanned", {
            detail: {
              value,
              source: "scanner",
            },
          }),
        );

        setScannerFeedback(
          "ARQLIQUE code recognised. It has been passed to the application's internal code handler.",
        );

        return;
      }

      const safeDestination =
        getSafeArqliqueDestination(value);

      if (!safeDestination) {
        setScannerFeedback(
          "This code is not an approved ARQLIQUE destination. External destinations are blocked.",
        );

        return;
      }

      setScannerDestination(safeDestination);

      setScannerFeedback(
        "Approved ARQLIQUE destination recognised.",
      );
    },
    [],
  );

  useEffect(() => {
    if (!scannerOpen || scannerMode !== "camera") {
      return;
    }

    const video = videoRef.current;

    if (!video) return;

    let active = true;

    scannedOnceRef.current = false;

    const reader = new BrowserMultiFormatReader();

    scannerReaderRef.current = reader;

    setScannerError("");
    setScannerStatus("Starting your camera...");

    reader
      .decodeFromVideoDevice(
        null,
        video,
        (result, _error, controls) => {
          if (controls) {
            scannerControlsRef.current = controls;
          }

          if (
            !active ||
            !result ||
            scannedOnceRef.current
          ) {
            return;
          }

          scannedOnceRef.current = true;

          void controls?.stop();

          processScannedCode(result.getText());
          setScannerStatus("Scan completed.");
        },
      )
      .then((controls) => {
        if (!active) {
          void controls.stop();
          return;
        }

        scannerControlsRef.current = controls;

        setScannerStatus(
          "Camera ready. Position a QR code or barcode inside the frame.",
        );
      })
      .catch((error: unknown) => {
        if (!active) return;

        const message =
          error instanceof Error
            ? error.message
            : "Camera access could not be started.";

        setScannerError(
          `${message} Check camera permissions and use a secure connection.`,
        );

        setScannerStatus("");
      });

    return () => {
      active = false;

      void scannerControlsRef.current?.stop();

      scannerControlsRef.current = null;
      scannerReaderRef.current = null;
    };
  }, [scannerOpen, scannerMode, processScannedCode]);

  function openScanner() {
    setScannerError("");
    setScannerFeedback("");
    setScannerDestination(null);
    setScannerRawValue("");
    setScannerStatus("");

    scannedOnceRef.current = false;

    setScannerMode("camera");
    setScannerOpen(true);
  }

  function closeScanner() {
    void scannerControlsRef.current?.stop();

    scannerControlsRef.current = null;
    scannerReaderRef.current = null;

    setScannerOpen(false);
    setScannerError("");
    setScannerStatus("");
  }

  async function handleScannerUpload(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) return;

    setScannerError("");
    setScannerFeedback("");
    setScannerDestination(null);
    setScannerRawValue("");

    if (!file.type.startsWith("image/")) {
      setScannerError(
        "Please upload an image containing a QR code or barcode.",
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const reader = new BrowserMultiFormatReader();

    setScannerStatus("Reading your image...");

    try {
      const result = await reader.decodeFromImageUrl(objectUrl);

      processScannedCode(result.getText());

      setScannerStatus("Image scan completed.");
    } catch {
      setScannerError(
        "No supported QR code or barcode could be detected in this image.",
      );

      setScannerStatus("");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  // ---------------------------------------------------------
  // NAVIGATION
  // ---------------------------------------------------------

  function navigate(page: string) {
    if (
      page === "Super Admin" &&
      (!platformAdminChecked || !platformAdminAccess)
    ) {
      return;
    }

    if (pageContentRef.current) {
      scrollPositionsRef.current[activePage] =
        pageContentRef.current.scrollTop;
    }

    setActivePage(page);
    setSidebarOpen(false);
    setShowNotifications(false);
  }

  function handleTaskbarAction(action: string) {
    setActiveTaskbarAction(action);

    window.dispatchEvent(
      new CustomEvent("arqlique:product-action", {
        detail: {
          product: activePage,
          action,
        },
      }),
    );
  }

  const handleSignOut = async () => {
    try {
      await signOut();
      window.location.assign("/");
    } catch (error) {
      console.error("Sign-out failed:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Unable to sign out. Please try again.",
      );
    }
  };

  function handleSearchChange(value: string) {
    setSearch(value);

    if (value && activePage !== "Overview") {
      navigate("Overview");
    }
  }


  const isDownloadRoute =
  window.location.pathname.replace(/\/+$/, "") === "/download";

if (isDownloadRoute) {
  return <DownloadPage />;
}


const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";

if (currentPath === "/about") {
  return <AboutPage />;
}
  // ---------------------------------------------------------
  // AUTHENTICATION ROUTES
  // ---------------------------------------------------------

  if (!authReady) {
    return (
      <div className="auth-loading-screen">
        <img src="/arqlique-logo.png" alt="ARQLIQUE" />
        <div className="auth-loading-spinner" />
        <p>Preparing your workspace...</p>
      </div>
    );
  }

    if (mfaPending) {
    return <GoogleMfaVerificationPage />;
  }

  const isResetPasswordRoute =
    window.location.pathname.replace(/\/+$/, "") ===
    "/reset-password";

  if (isResetPasswordRoute) {
    return <ResetPasswordPage />;
  }

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  const invitationToken = new URLSearchParams(
    window.location.search,
  ).get("studio_invitation");

  if (invitationToken) {
    return (
      <StudioInvitationAcceptPage token={invitationToken} />
    );
  }

  // ---------------------------------------------------------
  // MAIN APPLICATION
  // ---------------------------------------------------------

  return (
    <ArcadeScreenProvider>
      <div
        className={[
          "app-shell",
          darkMode ? "theme-dark" : "theme-light",
          isFullscreenProduct ? "is-fullscreen-product" : "",
        ].join(" ")}
        data-active-product={activePage}
      >
        {sidebarOpen && (
          <button
            type="button"
            className="sidebar-backdrop"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <aside
          className={`sidebar ${
            sidebarOpen ? "sidebar-open" : ""
          }`}
        >
          <a
            className="brand"
            href="#overview"
            onClick={(event) => {
              event.preventDefault();
              navigate("Overview");
            }}
            aria-label="ARQLIQUE home"
          >
            <span className="brand-symbol">
              <img
                src="/arqlique-logo.png"
                alt="ARQLIQUE"
                className="brand-logo-image"
                onError={(event) => {
                  event.currentTarget.style.visibility = "hidden";
                }}
              />
            </span>

            <span className="brand-name">
              <strong>ARQLIQUE</strong>
              <span>BUILT FOR WHAT'S NEXT</span>
            </span>
          </a>

          <div className="workspace-switcher">
            <div className="workspace-avatar">
              {workspaceInitial}
            </div>

            <div className="workspace-details">
              <span>My workspace</span>
              <strong>
                {workspace.name || "Personal workspace"}
              </strong>
            </div>

            <Icon name="chevron" size={16} />
          </div>

          <nav
            className="sidebar-nav"
            aria-label="Main navigation"
          >
            <span className="nav-label">WORKSPACE</span>

            <button
              type="button"
              className={`nav-item ${
                activePage === "Overview" ? "active" : ""
              }`}
              onClick={() => navigate("Overview")}
            >
              <Icon name="grid" />
              <span>Overview</span>
            </button>

            <button
              type="button"
              className={`nav-item ${
                activePage === "My Portal" ? "active" : ""
              }`}
              onClick={() => navigate("My Portal")}
            >
              <Icon name="school" />
              <span>My Portal</span>
            </button>

            <button
              type="button"
              className={`nav-item ${
                activePage === "My activity" ? "active" : ""
              }`}
              onClick={() => navigate("My activity")}
            >
              <Icon name="chart" />
              <span>My activity</span>
            </button>

            <span className="nav-label products-label">
              YOUR ECOSYSTEM
            </span>

            {products.map((product) => (
              <button
                type="button"
                className={`nav-item ${
                  activePage === product.name ? "active" : ""
                }`}
                key={product.name}
                onClick={() => navigate(product.name)}
              >
                <Icon name={product.icon} />
                <span>{product.name}</span>

                {product.name === "ARCADE" && (
                  <span className="nav-badge">AI</span>
                )}
              </button>
            ))}

            {platformAdminChecked && platformAdminAccess && (
              <>
                <span className="nav-label products-label">
                  PLATFORM MANAGEMENT
                </span>

                <button
                  type="button"
                  className={`nav-item platform-admin-nav-item ${
                    activePage === "Super Admin" ? "active" : ""
                  }`}
                  onClick={() => navigate("Super Admin")}
                >
                  <Settings size={19} strokeWidth={1.7} />
                  <span>Super Admin</span>
                  <span className="nav-badge">ADMIN</span>
                </button>
              </>
            )}

            <span className="nav-label settings-label">
              PREFERENCES
            </span>

            <button
              type="button"
              className={`nav-item ${
                activePage === "Settings" ? "active" : ""
              }`}
              onClick={() => navigate("Settings")}
            >
              <Icon name="settings" />
              <span>Settings</span>
            </button>

            <button
              type="button"
              className={`nav-item ${
                activePage === "Help & support" ? "active" : ""
              }`}
              onClick={() => navigate("Help & support")}
            >
              <Icon name="help" />
              <span>Help & support</span>
            </button>
          </nav>

          <div className="sidebar-bottom">
            <div className="upgrade-card">
              <div className="upgrade-icon">
                <Icon name="studio" size={19} />
              </div>

              <strong>Your ecosystem, your way.</strong>

              <p>
                Discover tools designed to work together.
              </p>

              <button
                type="button"
                onClick={() => navigate("Explore products")}
              >
                Explore ARQLIQUE
                <Icon name="arrow" size={15} />
              </button>
            </div>

            <div className="sidebar-footer">
              <span className="status-dot" />
              <span>ARQLIQUE ecosystem</span>
              <span className="footer-version">Preview</span>
            </div>
          </div>
        </aside>

        <main
          className="main-panel"
          data-gsap-dashboard
          ref={dashboardRef}
        >
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                onClick={() => setSidebarOpen(true)}
              >
                <Icon name="menu" />
              </button>

              <button
                type="button"
                className="topbar-brand"
                onClick={() => navigate("Overview")}
                aria-label="ARQLIQUE home"
              >
                <img src="/arqlique-logo.png" alt="ARQLIQUE" />
              </button>

              <div className="breadcrumbs">
                <span>Workspace</span>
                <Icon name="chevron" size={14} />
                <strong>{activePage}</strong>
              </div>
            </div>

            <div className="topbar-actions">
              <button
                type="button"
                className="icon-button theme-toggle"
                aria-label={
                  darkMode
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                title={
                  darkMode
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                onClick={() =>
                  setDarkMode((current) => !current)
                }
              >
                {darkMode ? "☀" : "☾"}
              </button>

              <label className="search-box">
                <Icon name="search" size={18} />

                <input
                  aria-label="Search ARQLIQUE products"
                  placeholder="Search anything..."
                  value={search}
                  onChange={(event) =>
                    handleSearchChange(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setSearch("");
                    }
                  }}
                />

                <kbd>Ctrl K</kbd>
              </label>

              <button
                type="button"
                className="icon-button scanner-trigger"
                aria-label="Open QR and barcode scanner"
                title="Scan an ARQLIQUE code"
                onClick={openScanner}
              >
                <QrCode size={20} />
              </button>

              <div className="notification-wrap">
                <button
                  type="button"
                  className={`icon-button ${
                    showNotifications
                      ? "icon-button-selected"
                      : ""
                  }`}
                  aria-label="Notifications"
                  aria-expanded={showNotifications}
                  onClick={() =>
                    setShowNotifications((visible) => !visible)
                  }
                >
                  <Icon name="bell" />
                  <span className="notification-dot" />
                </button>

                {showNotifications && (
                  <div
                    className="notification-popover"
                    role="status"
                  >
                    <strong>Notifications</strong>
                    <p>You're all caught up.</p>
                    <span>
                      New workspace updates will appear here.
                    </span>
                  </div>
                )}
              </div>

              <div className="topbar-divider" />

              <button
                type="button"
                className="profile-button"
                onClick={() => navigate("Settings")}
                aria-label="Open account settings"
              >
                <span className="profile-avatar">
                  {workspaceInitial}
                </span>

                <span className="profile-copy">
                  <strong>My account</strong>
                  <span>Workspace member</span>
                </span>

                <Icon name="chevron" size={15} />
              </button>

              <button
                type="button"
                className="topbar-signout"
                onClick={handleSignOut}
                title="Sign out of ARQLIQUE"
                aria-label="Sign out of ARQLIQUE"
              >
                <LogOut size={17} />
                <span>Sign out</span>
              </button>
            </div>
          </header>

          {activeProduct && taskbarActions.length > 0 && (
            <div className="product-taskbar">
              <div className="taskbar-product">
                <span
                  className="taskbar-product-icon"
                  style={{
                    color: activeProduct.color,
                    background: activeProduct.background,
                  }}
                >
                  <Icon name={activeProduct.icon} size={16} />
                </span>

                <strong>{activeProduct.name}</strong>
                <span className="taskbar-divider" />
              </div>

              <nav
                className="taskbar-actions"
                aria-label={`${activeProduct.name} navigation`}
              >
                {taskbarActions.map((action) => (
                  <button
                    type="button"
                    key={action}
                    className={`taskbar-item ${
                      activeTaskbarAction === action
                        ? "active"
                        : ""
                    }`}
                    onClick={() => handleTaskbarAction(action)}
                  >
                    {action}
                  </button>
                ))}
              </nav>
            </div>
          )}

          <div
            className="page-content"
            ref={pageContentRef}
            data-arcade-product={
              activePage === "Overview" ||
              activePage === "Explore products" ||
              activePage === "My Portal" ||
              activePage === "My activity" ||
              activePage === "Settings" ||
              activePage === "Help & support" ||
              activePage === "Super Admin"
                ? "workspace"
                : activePage.toLowerCase().replace(/\s+/g, "-")
            }
            data-arcade-page={activeTaskbarAction || activePage}
            data-arcade-title={`${activePage} | ARQLIQUE`}
          >
            {activePage === "Nest" ? (
              <NestPage />
            ) : activePage === "Super Admin" ? (
              platformAdminChecked && platformAdminAccess ? (
                <PlatformAdminPage />
              ) : (
                <section className="placeholder-page">
                  <div className="placeholder-icon">
                    <Settings size={28} />
                  </div>

                  <h1>Access unavailable</h1>

                  <p>
                    Your platform administrator access could not
                    be verified.
                  </p>

                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => navigate("Overview")}
                  >
                    Return to workspace
                  </button>
                </section>
              )
            ) : activePage === "TRAILER" ? (
              <TrailerPage />
            ) : activePage === "ARQLIQUEPAY" ? (
              <ArqliquepayPage />
            ) : activePage === "Trivia" ? (
              <TriviaPage />
            ) : activePage === "Verify" ? (
              <VerifyPage />
            ) : activePage === "TEHRA" ? (
              <TehraPage />
            ) : activePage === "Academics" ? (
  workspace.kind === "institution" &&
  Boolean(workspace.institutionId || workspace.id) ? (
    <AcademicsPage />
  ) : (
    <InstitutionGatewayPage
      onInstitutionSelected={() => navigate("Academics")}
    />
  )
) : activePage === "Learn" ? ( 
              <AcademicsPage />
            ) : activePage === "Learn" ? (
              <LearnPage />
            ) : activePage === "Assess" ? (
              <AssessPage />
            ) : activePage === "ARCADE" ? (
              <ArcadePage />
            ) : activePage === "Studio" ? (
              <StudioPage />
            ) : activePage === "Web Services" ? (
              <WebServicesPage />
            ) : activePage === "Web Integration" ? (
              <WebIntegrationPage />
            ) : activePage === "Overview" ||
              activePage === "Explore products" ? (
              <>
                <section className="welcome-section">
                  <div>
                    <div className="eyebrow">
                      <span className="eyebrow-dot" />
                      YOUR DIGITAL ECOSYSTEM
                    </div>

                    <h1>
                      Everything connected.
                      <br />
                      <span>One place to begin.</span>
                    </h1>

                    <p className="welcome-description">
                      Welcome to ARQLIQUE. Discover your workspace,
                      explore your products, and bring everything
                      together.
                    </p>

                    <div className="welcome-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() =>
                          navigate("Explore products")
                        }
                      >
                        Explore your ecosystem
                        <Icon name="arrow" size={17} />
                      </button>

                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => navigate("Settings")}
                      >
                        Configure workspace
                      </button>
                    </div>
                  </div>

                  <div
                    className="hero-visual"
                    aria-hidden="true"
                  >
                    <div className="hero-orbit orbit-one" />
                    <div className="hero-orbit orbit-two" />
                    <div className="hero-glow" />

                    <div className="hero-core">
                      <img
                        src="/arqlique-logo.png"
                        className="hero-logo-image"
                        alt=""
                      />
                    </div>

                    <span className="floating-square square-one" />
                    <span className="floating-square square-two" />
                    <span className="floating-square square-three" />

                    <span className="hero-caption">
                      BUILT FOR WHAT'S NEXT
                    </span>
                  </div>
                </section>

                <section
                  className="stats-grid"
                  aria-label="Workspace overview"
                >
                  <article className="stat-card">
                    <div className="stat-top">
                      <span className="stat-icon stat-blue">
                        <Icon name="grid" size={20} />
                      </span>

                      <span className="stat-tag">ECOSYSTEM</span>
                    </div>

                    <span className="stat-value">
                      {products.length}
                    </span>

                    <span className="stat-label">
                      Featured products
                    </span>

                    <span className="stat-footnote">
                      <span className="stat-footnote-dot" />
                      Discover what you can do
                    </span>
                  </article>

                  <article className="stat-card">
                    <div className="stat-top">
                      <span className="stat-icon stat-green">
                        <Icon name="users" size={20} />
                      </span>

                      <span className="stat-tag">WORKSPACE</span>
                    </div>

                    <span className="stat-value">01</span>

                    <span className="stat-label">
                      {workspaceTypeLabel}
                    </span>

                    <span className="stat-footnote">
                      Your starting point
                    </span>
                  </article>

                  <article className="stat-card">
                    <div className="stat-top">
                      <span className="stat-icon stat-purple">
                        <Icon name="chart" size={20} />
                      </span>

                      <span className="stat-tag">ACTIVITY</span>
                    </div>

                    <span className="stat-value">—</span>

                    <span className="stat-label">
                      Workspace activity
                    </span>

                    <span className="stat-footnote">
                      Awaiting live data connection
                    </span>
                  </article>

                  <article className="stat-card">
                    <div className="stat-top">
                      <span className="stat-icon stat-yellow">
                        <Icon name="clock" size={20} />
                      </span>

                      <span className="stat-tag">YOUR SPACE</span>
                    </div>

                    <span className="stat-value">Ready</span>

                    <span className="stat-label">
                      Workspace setup
                    </span>

                    <button
                      type="button"
                      className="stat-link"
                      onClick={() => navigate("Settings")}
                    >
                      Review your settings
                      <Icon name="arrow" size={14} />
                    </button>
                  </article>
                </section>

                <section className="products-section">
                  <div className="section-heading">
                    <div>
                      <div className="section-kicker">
                        BUILT TO WORK TOGETHER
                      </div>

                      <h2>Explore your ecosystem</h2>

                      <p>
                        Purpose-built products. One connected
                        experience.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        navigate("Explore products")
                      }
                    >
                      View all products
                      <Icon name="arrow" size={16} />
                    </button>
                  </div>

                  <motion.section
                    ref={showcaseRef}
                    className="featured-showcase"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.6,
                      ease: "easeOut",
                    }}
                  >
                    <div className="showcase-heading">
                      <div>
                        <span className="showcase-eyebrow">
                          DISCOVER ARQLIQUE
                        </span>

                        <h2>
                          One ecosystem. Endless possibilities.
                        </h2>

                        <p>
                          Explore the connected products transforming
                          how people learn, create, collaborate, and
                          grow.
                        </p>
                      </div>

                      <span className="showcase-counter">
                        {String(featuredIndex + 1).padStart(2, "0")}{" "}
                        / {String(products.length).padStart(2, "0")}
                      </span>
                    </div>

                    {featuredProduct && (
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={featuredProduct.name}
                          className="featured-product-panel"
                          initial={{ opacity: 0, x: 18 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -18 }}
                          transition={{ duration: 0.3 }}
                        >
                          <div className="featured-product-content">
                            <motion.span
                              className="featured-product-icon"
                              style={{
                                color: featuredProduct.color,
                                background:
                                  featuredProduct.background,
                              }}
                              whileHover={{
                                scale: 1.08,
                                rotate: -4,
                              }}
                            >
                              <Icon
                                name={featuredProduct.icon}
                                size={34}
                              />
                            </motion.span>

                            <span className="showcase-eyebrow">
                              FEATURED PRODUCT
                            </span>

                            <h3>{featuredProduct.name}</h3>

                            <p>{featuredProduct.description}</p>

                            <div className="featured-product-actions">
                              <button
                                type="button"
                                className="showcase-primary-button"
                                onClick={() =>
                                  navigate(featuredProduct.name)
                                }
                              >
                                Explore {featuredProduct.name}
                                <Icon name="arrow" size={17} />
                              </button>

                              <button
                                type="button"
                                className="showcase-secondary-button"
                                onClick={() =>
                                  setFeaturedIndex(
                                    (featuredIndex + 1) %
                                      products.length,
                                  )
                                }
                              >
                                Next product
                              </button>
                            </div>
                          </div>

                          <div
                            className="featured-product-visual"
                            data-gsap-visual
                            aria-hidden="true"
                          >
                            <motion.div
                              className="showcase-orbit showcase-orbit-one"
                              animate={{ rotate: 360 }}
                              transition={{
                                duration: 24,
                                repeat: Infinity,
                                ease: "linear",
                              }}
                            />

                            <motion.div
                              className="showcase-orbit showcase-orbit-two"
                              animate={{ rotate: -360 }}
                              transition={{
                                duration: 32,
                                repeat: Infinity,
                                ease: "linear",
                              }}
                            />

                            <div
                              className="showcase-visual-badge"
                              style={{
                                color: featuredProduct.color,
                                background:
                                  featuredProduct.background,
                              }}
                            >
                              <Icon
                                name={featuredProduct.icon}
                                size={28}
                              />
                            </div>
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    )}

                    <div className="showcase-selectors">
                      {products.map((product, index) => (
                        <button
                          type="button"
                          key={product.name}
                          className={`showcase-selector ${
                            index === featuredIndex ? "active" : ""
                          }`}
                          onClick={() => setFeaturedIndex(index)}
                        >
                          <span
                            className="showcase-selector-dot"
                            style={{ background: product.color }}
                          />

                          <span>{product.name}</span>
                        </button>
                      ))}
                    </div>
                  </motion.section>

                  <div className="products-grid">
                    {filteredProducts.length > 0 ? (
                      filteredProducts.map((product) => (
                        <button
                          type="button"
                          className="product-card"
                          key={product.name}
                          onClick={() => navigate(product.name)}
                        >
                          <div className="product-card-top">
                            <span
                              className="product-icon"
                              style={{
                                color: product.color,
                                background: product.background,
                              }}
                            >
                              <Icon name={product.icon} size={22} />
                            </span>

                            <span className="product-arrow">
                              <Icon name="arrow" size={16} />
                            </span>
                          </div>

                          <span className="product-name">
                            {product.name}
                          </span>

                          <p className="product-description">
                            {product.description}
                          </p>

                          <span
                            className="product-indicator"
                            style={{ background: product.color }}
                          />
                        </button>
                      ))
                    ) : (
                      <div className="empty-search">
                        <Icon name="search" size={24} />
                        <strong>No products found</strong>

                        <span>
                          Try searching for something else or browse
                          all products.
                        </span>

                        <button
                          type="button"
                          onClick={() => setSearch("")}
                        >
                          Clear search
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="bottom-grid">
                    <section className="activity-panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Recent activity</h2>
                          <p>Your workspace timeline and events</p>
                        </div>

                        <button
                          type="button"
                          className="subtle-icon-button"
                          aria-label="Activity options"
                        >
                          <Icon name="chevron" size={16} />
                        </button>
                      </div>

                      <div className="activity-list">
                        {initialActivities.map((activity) => (
                          <button
                            type="button"
                            className="activity-item"
                            key={activity.title}
                            onClick={() => navigate("My activity")}
                          >
                            <span
                              className="activity-icon"
                              style={{ color: activity.color }}
                            >
                              <Icon
                                name={activity.icon}
                                size={18}
                              />
                            </span>

                            <div className="activity-copy">
                              <strong>{activity.title}</strong>
                              <span>{activity.description}</span>
                            </div>

                            <span className="activity-time">
                              {activity.time}
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="assistant-panel">
                      <div className="assistant-decoration">
                        <span className="assistant-orb">
                          <Icon name="brain" size={26} />
                        </span>

                        <span className="assistant-sparkle sparkle-one">
                          ✦
                        </span>

                        <span className="assistant-sparkle sparkle-two">
                          ✦
                        </span>
                      </div>

                      <div className="assistant-content">
                        <span className="assistant-label">
                          ARQLIQUE ARCADE
                        </span>

                        <h2>Meet your ecosystem AI</h2>

                        <p>
                          Get answers, generate insights, and navigate
                          your workspace with ARCADE.
                        </p>

                        <button
                          type="button"
                          className="assistant-button"
                          onClick={() => setArcadeOpen(true)}
                        >
                          Start conversation
                          <Icon name="arrow" size={15} />
                        </button>
                      </div>
                    </section>
                  </div>

                  <footer className="page-footer">
                    <div>
                      <span>© ARQLIQUE</span>
                      <span className="footer-separator">•</span>
                      <span>All rights reserved</span>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => navigate("Help & support")}
                      >
                        Support
                      </button>

                      <span className="footer-separator">•</span>

                      <button
                        type="button"
                        onClick={() => navigate("Settings")}
                      >
                        Privacy & terms
                      </button>
                    </div>
                  </footer>
                </section>
              </>
            ) : (
              <section className="placeholder-page">
                <div className="placeholder-icon">
                  <Icon name={currentIcon} size={28} />
                </div>

                <h1>{activePage}</h1>

                <p>
                  You are currently viewing the {activePage} section
                  of your ARQLIQUE workspace.
                </p>

                <div className="placeholder-notice">
                  <Icon name="check" size={20} />

                  <span>
                    <strong>Workspace Ready</strong>

                    <span>
                      This page is integrated with your application
                      shell and workspace state.
                    </span>
                  </span>
                </div>
              </section>
            )}
          </div>
        </main>

        {/* GLOBAL ARCADE LAUNCHER */}

        <button
          type="button"
          className="global-arcade-launcher"
          onClick={() => setArcadeOpen(true)}
          aria-label="Open ARCADE assistant"
          title="Open ARCADE · Alt + A"
        >
          <span className="arcade-launcher-icon">
            <Brain size={20} />
          </span>

          <span className="arcade-launcher-label">
            ARCADE
          </span>

          <kbd>Alt A</kbd>
        </button>

        {/* ARCADE OVERLAY */}

        <AnimatePresence>
          {arcadeOpen && (
            <motion.div
              className="arcade-overlay"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setArcadeOpen(false);
                }
              }}
            >
              <motion.section
                className="arcade-overlay-panel"
                role="dialog"
                aria-modal="true"
                aria-label="ARQLIQUE ARCADE"
                initial={{ opacity: 0, y: 22, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.98 }}
                transition={{ duration: 0.22 }}
              >
                <div className="arcade-overlay-header">
                  <div className="arcade-overlay-title">
                    <span className="arcade-overlay-mark">
                      <Brain size={20} />
                    </span>

                    <div>
                      <strong>ARQLIQUE ARCADE</strong>
                      <span>
                        Available across your workspace
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Close ARCADE"
                    onClick={() => setArcadeOpen(false)}
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="arcade-overlay-content">
                  <ArcadePage />
                </div>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>

        {/* QR AND BARCODE SCANNER */}

        <AnimatePresence>
          {scannerOpen && (
            <motion.div
              className="scanner-overlay"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeScanner();
                }
              }}
            >
              <motion.section
                className="scanner-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="scanner-dialog-title"
                initial={{ opacity: 0, y: 20, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.98 }}
              >
                <header className="scanner-dialog-header">
                  <div className="scanner-dialog-title">
                    <span className="scanner-dialog-icon">
                      <QrCode size={22} />
                    </span>

                    <div>
                      <span className="scanner-eyebrow">
                        ARQLIQUE SCANNER
                      </span>

                      <h2 id="scanner-dialog-title">
                        Scan a code
                      </h2>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Close scanner"
                    onClick={closeScanner}
                  >
                    <X size={20} />
                  </button>
                </header>

                <p className="scanner-description">
                  Scan an ARQLIQUE QR code or supported barcode.
                  Unapproved external destinations are blocked.
                </p>

                <div className="scanner-mode-tabs">
                  <button
                    type="button"
                    className={
                      scannerMode === "camera" ? "active" : ""
                    }
                    onClick={() => {
                      setScannerError("");
                      setScannerFeedback("");
                      setScannerDestination(null);
                      scannedOnceRef.current = false;
                      setScannerMode("camera");
                    }}
                  >
                    <Camera size={16} />
                    Use camera
                  </button>

                  <button
                    type="button"
                    className={
                      scannerMode === "upload" ? "active" : ""
                    }
                    onClick={() => {
                      setScannerError("");
                      setScannerFeedback("");
                      setScannerDestination(null);
                      setScannerMode("upload");
                    }}
                  >
                    <Upload size={16} />
                    Upload image
                  </button>
                </div>

                {scannerMode === "camera" ? (
                  <div className="scanner-camera-area">
                    <div className="scanner-camera-frame">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                      />

                      <div
                        className="scanner-aim-frame"
                        aria-hidden="true"
                      >
                        <span />
                        <span />
                        <span />
                        <span />
                      </div>

                      <div className="scanner-camera-label">
                        <ScanLine size={16} />
                        Align your code inside the frame
                      </div>
                    </div>

                    <p className="scanner-status">
                      {scannerStatus ||
                        "Allow camera access to begin scanning."}
                    </p>
                  </div>
                ) : (
                  <div className="scanner-upload-area">
                    <span className="scanner-upload-icon">
                      <Upload size={27} />
                    </span>

                    <strong>
                      Upload a QR or barcode image
                    </strong>

                    <p>
                      Choose an image from your device. The scanner
                      will read supported codes from it.
                    </p>

                    <button
                      type="button"
                      className="scanner-upload-button"
                      onClick={() =>
                        fileInputRef.current?.click()
                      }
                    >
                      <Upload size={16} />
                      Choose image
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="scanner-file-input"
                      onChange={handleScannerUpload}
                    />

                    <span className="scanner-status">
                      {scannerStatus}
                    </span>
                  </div>
                )}

                {scannerError && (
                  <div className="scanner-message scanner-message-error">
                    <AlertCircle size={18} />
                    <span>{scannerError}</span>
                  </div>
                )}

                {scannerFeedback && (
                  <div
                    className={`scanner-message ${
                      scannerDestination
                        ? "scanner-message-success"
                        : "scanner-message-neutral"
                    }`}
                  >
                    {scannerDestination ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <AlertCircle size={18} />
                    )}

                    <span>{scannerFeedback}</span>
                  </div>
                )}

                {scannerRawValue && (
                  <div className="scanner-result">
                    <span>SCANNED CONTENT</span>
                    <code>{scannerRawValue}</code>
                  </div>
                )}

                {scannerDestination && (
                  <div className="scanner-destination">
                    <div>
                      <CheckCircle2 size={18} />

                      <span>
                        <strong>Approved destination</strong>
                        <small>
                          {new URL(scannerDestination).hostname}
                        </small>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const destination = scannerDestination;

                        closeScanner();

                        window.location.assign(destination);
                      }}
                    >
                      Open in ARQLIQUE
                      <ExternalLink size={15} />
                    </button>
                  </div>
                )}

                <footer className="scanner-dialog-footer">
                  <span>
                    <Sparkles size={14} />
                    ARQLIQUE protected scanning
                  </span>

                  <button
                    type="button"
                    onClick={closeScanner}
                  >
                    Close
                  </button>
                </footer>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ArcadeScreenProvider>
  );
}

export default App;