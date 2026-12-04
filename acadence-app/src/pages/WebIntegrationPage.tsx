import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import type {
  FormEvent,
  ReactNode,
} from "react";

import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Code2,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe2,
  LayoutDashboard,
  LayoutTemplate,
  LoaderCircle,
  Monitor,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";

import "./web-integration.css";

// ============================================================
// CONFIGURATION
// ============================================================

const API = "/v1/web-integration";

const DOMAIN_SUFFIX = ".arqlique.com";

const PRODUCT_OPTIONS = [
  { value: "web_integration", label: "Web Integration" },
  { value: "academics", label: "Academics" },
  { value: "learn", label: "Learn" },
  { value: "assess", label: "Assess" },
  { value: "verify", label: "Verify" },
  { value: "trivia", label: "Trivia" },
  { value: "studio", label: "Studio" },
  { value: "nest", label: "Nest" },
  { value: "tehra", label: "TEHRA" },
  { value: "arcade", label: "ARCADE" },
  { value: "web_services", label: "Web Services" },
] as const;

const OWNER_OPTIONS = [
  { value: "user", label: "Personal" },
  { value: "institution", label: "Institution" },
  { value: "studio_workspace", label: "Studio Workspace" },
  { value: "assess_body", label: "Assessment Body" },
  { value: "nest_institution", label: "Nest Institution" },
  { value: "other", label: "Other" },
] as const;

const PAGE_TYPES = [
  { value: "home", label: "Homepage" },
  { value: "standard", label: "Standard page" },
  { value: "landing", label: "Landing page" },
  { value: "admissions", label: "Admissions" },
  { value: "contact", label: "Contact" },
  { value: "blog", label: "Blog" },
  { value: "legal", label: "Legal" },
  { value: "other", label: "Other" },
] as const;

type ProductCode =
  (typeof PRODUCT_OPTIONS)[number]["value"];

type OwnerType =
  (typeof OWNER_OPTIONS)[number]["value"];

type WorkspaceTab =
  | "overview"
  | "websites"
  | "domains";

type WebsiteStatus =
  | "draft"
  | "published"
  | "suspended"
  | "archived";

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
};

// ============================================================
// DATA TYPES
// ============================================================

interface Domain {
  id: string;
  owner_user_id: string;
  institution_id: string | null;
  product_code: string;
  owner_type: string;
  owner_resource_id: string | null;
  domain_name: string;
  domain_type: string;
  subdomain_base?: string | null;
  subdomain_suffix?: number | null;
  verification_status: string;
  dns_status: string;
  tls_status: string;
  lifecycle_status: string;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

interface Site {
  id: string;
  owner_user_id: string;
  institution_id: string | null;
  product_code: string;
  owner_type: string;
  owner_resource_id: string | null;
  domain_id: string | null;
  name: string;
  site_slug: string;
  description: string | null;
  status: WebsiteStatus;
  default_locale: string | null;
  theme?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  domain?: Domain | null;
  website_url?: string | null;
}

interface Page {
  id: string;
  site_id: string;
  owner_user_id: string;
  parent_page_id: string | null;
  title: string;
  slug: string;
  page_type: string;
  status: string;
  seo_title: string | null;
  seo_description: string | null;
  canonical_url: string | null;
  sort_order: number;
  current_revision_id: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PageContent {
  [key: string]: unknown;
}

interface Revision {
  id: string;
  page_id: string;
  revision_number: number;
  content: PageContent;
  created_by: string;
  created_at: string;
}

interface Publication {
  id: string;
  site_id: string;
  publication_number: number;
  status: string;
  requested_by: string;
  metadata: Record<string, unknown>;
  created_at: string;
  completed_at: string | null;
}

interface WorkspaceOverview {
  summary: {
    total_websites: number;
    published_websites: number;
    draft_websites: number;
    total_domains: number;
    active_domains: number;
    pending_verification: number;
  };
  websites: Site[];
  domains: Domain[];
}

// ============================================================
// API CLIENT
// ============================================================

async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const result = await apiRequest<unknown>(
    `${API}${path}`,
    options,
  );

  const envelope = result as ApiEnvelope<T>;

  if (
    envelope &&
    typeof envelope === "object" &&
    envelope.success === false
  ) {
    throw new Error(
      envelope.error ||
        envelope.message ||
        "The request could not be completed.",
    );
  }

  return (
    envelope?.data !== undefined
      ? envelope.data
      : result
  ) as T;
}

function postOptions(
  body: Record<string, unknown>,
): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

function patchOptions(
  body: Record<string, unknown>,
): RequestInit {
  return {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  };
}

// ============================================================
// HELPERS
// ============================================================

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 45);
}

function pageSlugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatDate(
  value?: string | null,
): string {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function statusClass(
  value?: string | null,
): string {
  const status = (value || "unknown").toLowerCase();

  if (
    [
      "active",
      "published",
      "verified",
      "completed",
      "configured",
      "ready",
    ].includes(status)
  ) {
    return "cw-status-success";
  }

  if (
    [
      "pending",
      "draft",
      "processing",
      "provisioning",
      "queued",
      "started",
      "review",
    ].includes(status)
  ) {
    return "cw-status-warning";
  }

  if (
    [
      "failed",
      "error",
      "suspended",
      "rejected",
      "archived",
      "detached",
    ].includes(status)
  ) {
    return "cw-status-danger";
  }

  return "cw-status-neutral";
}

function labelStatus(
  value?: string | null,
): string {
  if (!value) return "Unknown";

  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase(),
    );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

function getProductLabel(
  product?: string | null,
): string {
  return (
    PRODUCT_OPTIONS.find(
      (item) => item.value === product,
    )?.label || "ARQLIQUE"
  );
}

function getOwnerLabel(
  owner?: string | null,
): string {
  return (
    OWNER_OPTIONS.find(
      (item) => item.value === owner,
    )?.label || "Other"
  );
}

function getWebsiteUrl(
  site: Site,
  domains: Domain[],
): string | null {
  if (site.website_url) {
    return site.website_url;
  }

  const domain =
    site.domain ||
    domains.find(
      (item) => item.id === site.domain_id,
    );

  if (!domain?.domain_name) {
    return null;
  }

  return `https://${domain.domain_name}`;
}

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function WebIntegrationPage() {
  const [activeTab, setActiveTab] =
    useState<WorkspaceTab>("overview");

  const [sites, setSites] = useState<Site[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);

  const [overview, setOverview] =
    useState<WorkspaceOverview["summary"] | null>(null);

  const [selectedSite, setSelectedSite] =
    useState<Site | null>(null);

  const [pages, setPages] = useState<Page[]>([]);
  const [selectedPage, setSelectedPage] =
    useState<Page | null>(null);

  const [revisions, setRevisions] =
    useState<Revision[]>([]);

  const [publications, setPublications] =
    useState<Publication[]>([]);

  const [pageContent, setPageContent] =
    useState("{}");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState("");

  const [showSiteModal, setShowSiteModal] =
    useState(false);

  const [showDomainModal, setShowDomainModal] =
    useState(false);

  const [showPageModal, setShowPageModal] =
    useState(false);

  const [showEditor, setShowEditor] =
    useState(false);

  const [showArcadeInfo, setShowArcadeInfo] =
    useState(false);

  // Website form
  const [siteName, setSiteName] = useState("");
  const [siteDescription, setSiteDescription] =
    useState("");

  const [siteProduct, setSiteProduct] =
    useState<ProductCode>("web_integration");

  const [siteOwnerType, setSiteOwnerType] =
    useState<OwnerType>("user");

  // Subdomain form
  const [domainBase, setDomainBase] = useState("");

  const [domainProduct, setDomainProduct] =
    useState<ProductCode>("web_integration");

  const [domainOwnerType, setDomainOwnerType] =
    useState<OwnerType>("user");

  // Page form
  const [pageTitle, setPageTitle] = useState("");
  const [pageSlug, setPageSlug] = useState("");
  const [pageType, setPageType] =
    useState("standard");

  // Editor form
  const [editorTitle, setEditorTitle] = useState("");
  const [editorSlug, setEditorSlug] = useState("");

  const [editorSeoTitle, setEditorSeoTitle] =
    useState("");

  const [editorSeoDescription, setEditorSeoDescription] =
    useState("");

  // ==========================================================
  // LOAD WORKSPACE
  // ==========================================================

  const loadData = useCallback(
    async (quiet = false) => {
      if (quiet) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError(null);

      try {
        const [
          workspace,
          siteData,
          domainData,
        ] = await Promise.all([
          request<WorkspaceOverview>("/workspace"),
          request<Site[]>("/sites"),
          request<Domain[]>("/domains"),
        ]);

        setOverview(workspace.summary);

        setSites(
          Array.isArray(siteData)
            ? siteData
            : [],
        );

        setDomains(
          Array.isArray(domainData)
            ? domainData
            : [],
        );
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // ==========================================================
  // LOAD WEBSITE DETAILS
  // ==========================================================

  const loadSiteDetails = useCallback(
    async (site: Site) => {
      setSelectedSite(site);
      setSelectedPage(null);
      setPages([]);
      setRevisions([]);
      setPublications([]);
      setShowEditor(false);
      setError(null);

      try {
        const [
          pageData,
          publicationData,
        ] = await Promise.all([
          request<Page[]>(
            `/pages?site_id=${encodeURIComponent(site.id)}`,
          ),
          request<Publication[]>(
            `/sites/${encodeURIComponent(site.id)}/publications`,
          ),
        ]);

        setPages(
          Array.isArray(pageData)
            ? pageData
            : [],
        );

        setPublications(
          Array.isArray(publicationData)
            ? publicationData
            : [],
        );
      } catch (err) {
        setError(getErrorMessage(err));
      }
    },
    [],
  );

  // ==========================================================
  // LOAD PAGE DETAILS
  // ==========================================================

  const loadPage = useCallback(
    async (page: Page) => {
      setSelectedPage(page);
      setShowEditor(true);
      setError(null);

      setEditorTitle(page.title);
      setEditorSlug(page.slug);
      setEditorSeoTitle(page.seo_title || "");
      setEditorSeoDescription(
        page.seo_description || "",
      );

      try {
        const revisionData = await request<Revision[]>(
          `/pages/${encodeURIComponent(page.id)}/revisions`,
        );

        const safeRevisions = Array.isArray(revisionData)
          ? revisionData
          : [];

        setRevisions(safeRevisions);

        const currentRevision =
          safeRevisions.find(
            (revision) =>
              revision.id === page.current_revision_id,
          ) || safeRevisions[0];

        setPageContent(
          JSON.stringify(
            currentRevision?.content || {
              sections: [
                {
                  type: "hero",
                  heading: page.title,
                  text: "Welcome to our website.",
                },
              ],
            },
            null,
            2,
          ),
        );
      } catch (err) {
        setRevisions([]);

        setPageContent(
          JSON.stringify(
            {
              sections: [
                {
                  type: "hero",
                  heading: page.title,
                  text: "Welcome to our website.",
                },
              ],
            },
            null,
            2,
          ),
        );

        setError(getErrorMessage(err));
      }
    },
    [],
  );

  // ==========================================================
  // FILTERING
  // ==========================================================

  const filteredSites = useMemo(() => {
    const term = search.toLowerCase().trim();

    return sites.filter((site) =>
      [
        site.name,
        site.site_slug,
        site.product_code,
        site.owner_type,
      ]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [sites, search]);

  const filteredDomains = useMemo(() => {
    const term = search.toLowerCase().trim();

    return domains.filter((domain) =>
      [
        domain.domain_name,
        domain.domain_type,
        domain.product_code,
        domain.owner_type,
      ]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [domains, search]);

  // ==========================================================
  // CREATE WEBSITE
  // ==========================================================

  async function handleCreateSite(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const name = siteName.trim();
    const slug = pageSlugify(name);

    if (!name || !slug) {
      setError("Enter a valid website name.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const site = await request<Site>(
        "/sites",
        postOptions({
          name,
          site_slug: slug,
          description: siteDescription.trim() || null,
          product_code: siteProduct,
          owner_type: siteOwnerType,
        }),
      );

      setShowSiteModal(false);
      setSiteName("");
      setSiteDescription("");
      setSiteProduct("web_integration");
      setSiteOwnerType("user");

      setNotice(
        site.website_url
          ? `${site.name} has been created. ${site.website_url}`
          : `${site.name} has been created successfully.`,
      );

      await loadData(true);
      await loadSiteDetails(site);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // CREATE ARQLIQUE SUBDOMAIN
  // ==========================================================

  async function handleCreateDomain(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const base = slugify(domainBase);

    if (base.length < 2) {
      setError(
        "Enter a subdomain name containing at least two characters.",
      );
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const domain = await request<Domain>(
        "/domains",
        postOptions({
          domain_type: "subdomain",
          subdomain_base: base,
          product_code: domainProduct,
          owner_type: domainOwnerType,
        }),
      );

      setShowDomainModal(false);
      setDomainBase("");
      setDomainProduct("web_integration");
      setDomainOwnerType("user");

      setNotice(
        domain.domain_name
          ? `${domain.domain_name} has been allocated.`
          : "Your ARQLIQUE subdomain has been allocated.",
      );

      await loadData(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // CREATE PAGE
  // ==========================================================

  async function handleCreatePage(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!selectedSite) return;

    const title = pageTitle.trim();
    const slug = pageSlugify(pageSlug || title);

    if (!title || !slug) {
      setError("Enter a valid page title and slug.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const page = await request<Page>(
        "/pages",
        postOptions({
          site_id: selectedSite.id,
          title,
          slug,
          page_type: pageType,
        }),
      );

      setShowPageModal(false);
      setPageTitle("");
      setPageSlug("");
      setPageType("standard");

      await loadSiteDetails(selectedSite);
      await loadPage(page);

      setNotice("Your new page has been created.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // SAVE PAGE
  // ==========================================================

  async function handleSavePage() {
    if (!selectedPage) return;

    if (!editorTitle.trim()) {
      setError("Page title is required.");
      return;
    }

    const slug = pageSlugify(editorSlug);

    if (!slug) {
      setError("Enter a valid page slug.");
      return;
    }

    let parsedContent: PageContent;

    try {
      parsedContent = JSON.parse(pageContent);

      if (
        !parsedContent ||
        typeof parsedContent !== "object" ||
        Array.isArray(parsedContent)
      ) {
        throw new Error("Content must be a JSON object.");
      }
    } catch {
      setError(
        "Page content must be valid JSON with an object at its root.",
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await request(
        `/pages/${encodeURIComponent(selectedPage.id)}`,
        patchOptions({
          title: editorTitle.trim(),
          slug,
          seo_title: editorSeoTitle.trim() || null,
          seo_description:
            editorSeoDescription.trim() || null,
        }),
      );

      await request(
        `/pages/${encodeURIComponent(selectedPage.id)}/revisions`,
        postOptions({
          content: parsedContent,
        }),
      );

      setNotice("Your page changes have been saved.");

      if (selectedSite) {
        await loadSiteDetails(selectedSite);
      }

      const updatedPage = {
        ...selectedPage,
        title: editorTitle.trim(),
        slug,
        seo_title: editorSeoTitle.trim() || null,
        seo_description:
          editorSeoDescription.trim() || null,
      };

      setSelectedPage(updatedPage);

      const revisionData = await request<Revision[]>(
        `/pages/${encodeURIComponent(selectedPage.id)}/revisions`,
      );

      setRevisions(
        Array.isArray(revisionData)
          ? revisionData
          : [],
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // RESTORE REVISION
  // ==========================================================

  async function handleRestoreRevision(
    revision: Revision,
  ) {
    if (!selectedPage) return;

    const confirmed = window.confirm(
      `Restore revision ${revision.revision_number}? This creates a new revision using the selected version.`,
    );

    if (!confirmed) return;

    setSaving(true);
    setError(null);

    try {
      await request(
        `/pages/${encodeURIComponent(selectedPage.id)}/revisions/${encodeURIComponent(revision.id)}/restore`,
        {
          method: "POST",
        },
      );

      setPageContent(
        JSON.stringify(revision.content, null, 2),
      );

      setNotice(
        `Revision ${revision.revision_number} restored.`,
      );

      await loadPage(selectedPage);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // REQUEST PUBLICATION
  // ==========================================================

  async function handlePublish() {
    if (!selectedSite) return;

    const confirmed = window.confirm(
      `Submit a publication request for "${selectedSite.name}"? This does not guarantee that the website is already publicly available.`,
    );

    if (!confirmed) return;

    setPublishing(true);
    setError(null);
    setNotice(null);

    try {
      await request(
        `/sites/${encodeURIComponent(selectedSite.id)}/publish`,
        postOptions({
          confirmed: true,
          requested_via: "web_integration",
        }),
      );

      setNotice(
        "Your publication request has been accepted for processing. Public delivery depends on the deployment infrastructure.",
      );

      await loadData(true);
      await loadSiteDetails(selectedSite);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPublishing(false);
    }
  }

  // ==========================================================
  // DELETE PAGE
  // ==========================================================

  async function handleDeletePage(page: Page) {
    const confirmed = window.confirm(
      `Delete "${page.title}"? This action cannot be undone.`,
    );

    if (!confirmed || !selectedSite) return;

    setSaving(true);
    setError(null);

    try {
      await request(
        `/pages/${encodeURIComponent(page.id)}`,
        {
          method: "DELETE",
        },
      );

      setSelectedPage(null);
      setShowEditor(false);

      await loadSiteDetails(selectedSite);

      setNotice("Page deleted successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // DELETE WEBSITE
  // ==========================================================

  async function handleDeleteSite(site: Site) {
    const confirmed = window.confirm(
      `Delete "${site.name}" and its associated pages? This cannot be undone.`,
    );

    if (!confirmed) return;

    setSaving(true);
    setError(null);

    try {
      await request(
        `/sites/${encodeURIComponent(site.id)}`,
        {
          method: "DELETE",
        },
      );

      setSelectedSite(null);
      setSelectedPage(null);
      setShowEditor(false);

      await loadData(true);

      setNotice("Website deleted successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ==========================================================
  // NAVIGATION
  // ==========================================================

  function changeTab(tab: WorkspaceTab) {
    setActiveTab(tab);
    setSelectedSite(null);
    setSelectedPage(null);
    setShowEditor(false);
    setSearch("");
    setError(null);
  }

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <main className="creative-workspace">

      {/* HEADER */}

      <header className="cw-header">

        <div className="cw-header-top">

          <div className="cw-brand">
            <div className="cw-brand-icon">
              <Globe2 size={23} />
            </div>

            <div>
              <span>ARQLIQUE</span>
              <strong>WEB INTEGRATION</strong>
            </div>
          </div>

          <div className="cw-header-actions">

            <span className="cw-platform-indicator">
              <span />
              Workspace
            </span>

            <button
              className="cw-icon-button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              title="Refresh workspace"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "cw-spin" : ""}
              />
            </button>

          </div>

        </div>

        <div className="cw-hero">

          <div className="cw-hero-copy">

            <span className="cw-eyebrow">
              YOUR DIGITAL PRESENCE
            </span>

            <h1>
              Create something
              <span> extraordinary.</span>
            </h1>

            <p>
              Build and manage your websites, organize
              your content and establish your digital
              presence across the ARQLIQUE ecosystem.
            </p>

            <div className="cw-hero-actions">

              <button
                className="cw-button cw-button-primary"
                onClick={() => setShowSiteModal(true)}
              >
                <Plus size={17} />
                Create a website
              </button>

              <button
                className="cw-button cw-button-ghost"
                onClick={() => changeTab("domains")}
              >
                <Globe2 size={17} />
                Manage subdomains
              </button>

            </div>

          </div>

          <div className="cw-hero-visual">

            <div className="cw-orbit cw-orbit-one" />
            <div className="cw-orbit cw-orbit-two" />

            <div className="cw-hero-globe">
              <Globe2 size={75} strokeWidth={1.1} />
            </div>

            <div className="cw-floating-card cw-floating-top">
              <CheckCircle2 size={16} />
              <span>Creative control</span>
            </div>

            <div className="cw-floating-card cw-floating-bottom">
              <Rocket size={16} />
              <span>Built for publishing</span>
            </div>

          </div>

        </div>

      </header>

      <div className="cw-content">

        {/* ALERTS */}

        {error && (
          <div className="cw-alert cw-alert-error">
            <CircleAlert size={18} />
            <span>{error}</span>

            <button
              onClick={() => setError(null)}
              aria-label="Dismiss error"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {notice && (
          <div className="cw-alert cw-alert-success">
            <CheckCircle2 size={18} />
            <span>{notice}</span>

            <button
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {/* ARCADE */}

        <section className="cw-arcade-panel">

          <div className="cw-arcade-icon">
            <Sparkles size={23} />
          </div>

          <div className="cw-arcade-copy">
            <span>OPTIONAL AI CREATIVE ASSISTANT</span>

            <h3>
              Create with ARCADE.
              <span> Or build independently.</span>
            </h3>

            <p>
              ARCADE can assist with ideas, website
              content and creative preparation. You
              remain in control of every change and
              publication.
            </p>
          </div>

          <button
            className="cw-button cw-button-arcade"
            onClick={() => setShowArcadeInfo((value) => !value)}
          >
            <Bot size={17} />
            {showArcadeInfo ? "Close information" : "About ARCADE"}
          </button>

          {showArcadeInfo && (
            <div className="cw-arcade-details">

              <div>
                <CheckCircle2 size={17} />
                Website creation does not require ARCADE.
              </div>

              <div>
                <CheckCircle2 size={17} />
                ARCADE cannot publish without authorization.
              </div>

              <div>
                <CheckCircle2 size={17} />
                Publishing permissions remain backend-controlled.
              </div>

              <p>
                ARCADE-assisted creative actions will be
                connected through the Integration Platform.
                This panel does not claim that an AI publishing
                connection is already active.
              </p>

            </div>
          )}

        </section>

        {/* SUMMARY */}

        <section className="cw-stats">

          <StatCard
            label="Your websites"
            value={
              overview?.total_websites ?? sites.length
            }
            description="Your digital properties"
            icon={Monitor}
          />

          <StatCard
            label="Published websites"
            value={
              overview?.published_websites ??
              sites.filter(
                (site) => site.status === "published",
              ).length
            }
            description="Websites marked published"
            icon={Rocket}
          />

          <StatCard
            label="Draft websites"
            value={
              overview?.draft_websites ??
              sites.filter(
                (site) => site.status === "draft",
              ).length
            }
            description="Work in progress"
            icon={FileText}
          />

          <StatCard
            label="Your subdomains"
            value={
              overview?.total_domains ?? domains.length
            }
            description="ARQLIQUE digital addresses"
            icon={Globe2}
          />

        </section>

        {/* MAIN WORKSPACE */}

        <section className="cw-workspace-panel">

          <div className="cw-section-heading">

            <div>
              <span className="cw-eyebrow">
                DIGITAL CONTROL CENTRE
              </span>

              <h2>Your workspace</h2>

              <p>
                Create, organize and manage your websites
                and ARQLIQUE subdomains.
              </p>
            </div>

            <div className="cw-heading-buttons">

              <button
                className="cw-button cw-button-secondary"
                onClick={() => setShowDomainModal(true)}
              >
                <Globe2 size={16} />
                New subdomain
              </button>

              <button
                className="cw-button cw-button-primary"
                onClick={() => setShowSiteModal(true)}
              >
                <Plus size={16} />
                New website
              </button>

            </div>

          </div>

          {/* NAVIGATION */}

          <div className="cw-tabs">

            <button
              className={
                activeTab === "overview"
                  ? "cw-tab cw-tab-active"
                  : "cw-tab"
              }
              onClick={() => changeTab("overview")}
            >
              <LayoutDashboard size={17} />
              Overview
            </button>

            <button
              className={
                activeTab === "websites"
                  ? "cw-tab cw-tab-active"
                  : "cw-tab"
              }
              onClick={() => changeTab("websites")}
            >
              <Monitor size={17} />
              Websites
              <span>{sites.length}</span>
            </button>

            <button
              className={
                activeTab === "domains"
                  ? "cw-tab cw-tab-active"
                  : "cw-tab"
              }
              onClick={() => changeTab("domains")}
            >
              <Globe2 size={17} />
              Subdomains
              <span>{domains.length}</span>
            </button>

          </div>

          {/* TOOLBAR */}

          <div className="cw-toolbar">

            <div className="cw-search">
              <Search size={17} />

              <input
                type="search"
                placeholder={
                  activeTab === "domains"
                    ? "Search your subdomains..."
                    : "Search your websites..."
                }
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />

              {search && (
                <button
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <span className="cw-result-count">
              {activeTab === "domains"
                ? `${filteredDomains.length} subdomains`
                : `${filteredSites.length} websites`}
            </span>

          </div>

          {/* LOADING */}

          {loading ? (
            <div className="cw-loading">
              <LoaderCircle
                size={29}
                className="cw-spin"
              />
              <span>
                Preparing your Web Integration workspace...
              </span>
            </div>

          ) : selectedSite && !showEditor ? (

            /* WEBSITE DETAILS */

            <div className="cw-site-detail">

              <div className="cw-detail-top">

                <button
                  className="cw-back-button"
                  onClick={() => {
                    setSelectedSite(null);
                    setPages([]);
                    setPublications([]);
                  }}
                >
                  <ArrowLeft size={16} />
                  All websites
                </button>

                <div className="cw-detail-actions">

                  <button
                    className="cw-button cw-button-secondary"
                    onClick={() =>
                      void handleDeleteSite(selectedSite)
                    }
                    disabled={saving}
                  >
                    <Trash2 size={15} />
                    Delete
                  </button>

                  <button
                    className="cw-button cw-button-primary"
                    onClick={() => void handlePublish()}
                    disabled={publishing}
                  >
                    {publishing ? (
                      <LoaderCircle
                        size={16}
                        className="cw-spin"
                      />
                    ) : (
                      <Rocket size={16} />
                    )}
                    Request publication
                  </button>

                </div>

              </div>

              <div className="cw-site-heading">

                <div className="cw-site-heading-icon">
                  <Monitor size={25} />
                </div>

                <div>
                  <span className="cw-eyebrow">
                    {getProductLabel(selectedSite.product_code)}
                  </span>

                  <h2>{selectedSite.name}</h2>

                  <p>
                    {selectedSite.description ||
                      "Your digital property."}
                  </p>
                </div>

                <span
                  className={`cw-status ${statusClass(selectedSite.status)}`}
                >
                  {labelStatus(selectedSite.status)}
                </span>

              </div>

              <div className="cw-site-information">

                <div>
                  <span>WEBSITE SLUG</span>
                  <strong>{selectedSite.site_slug}</strong>
                </div>

                <div>
                  <span>OWNER TYPE</span>
                  <strong>
                    {getOwnerLabel(selectedSite.owner_type)}
                  </strong>
                </div>

                <div>
                  <span>CONNECTED SUBDOMAIN</span>
                  <strong>
                    {getWebsiteUrl(selectedSite, domains) ||
                      "No subdomain connected"}
                  </strong>
                </div>

                <div>
                  <span>CREATED</span>
                  <strong>
                    {formatDate(selectedSite.created_at)}
                  </strong>
                </div>

              </div>

              {getWebsiteUrl(selectedSite, domains) && (
                <div className="cw-site-domain-action">
                  <a
                    href={getWebsiteUrl(selectedSite, domains)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cw-button cw-button-secondary"
                  >
                    <ExternalLink size={15} />
                    Open website
                  </a>
                </div>
              )}

              <div className="cw-pages-heading">

                <div>
                  <h3>Website pages</h3>
                  <p>
                    Manage your website content and structure.
                  </p>
                </div>

                <button
                  className="cw-button cw-button-primary"
                  onClick={() => setShowPageModal(true)}
                >
                  <FilePlus2 size={16} />
                  Add page
                </button>

              </div>

              {pages.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="Your website is ready for its first page"
                  description="Create a homepage, landing page, admissions page or another page."
                  action={
                    <button
                      className="cw-button cw-button-primary"
                      onClick={() => setShowPageModal(true)}
                    >
                      <Plus size={16} />
                      Create first page
                    </button>
                  }
                />
              ) : (
                <div className="cw-page-list">

                  {pages.map((page) => (
                    <article
                      className="cw-page-row"
                      key={page.id}
                    >

                      <div className="cw-page-icon">
                        <FileText size={20} />
                      </div>

                      <div className="cw-page-info">
                        <strong>{page.title}</strong>
                        <span>/{page.slug}</span>
                      </div>

                      <span
                        className={`cw-status ${statusClass(page.status)}`}
                      >
                        {labelStatus(page.status)}
                      </span>

                      <button
                        className="cw-button cw-button-secondary"
                        onClick={() => void loadPage(page)}
                      >
                        <Settings2 size={15} />
                        Edit page
                      </button>

                      <button
                        className="cw-icon-button cw-danger-icon"
                        onClick={() =>
                          void handleDeletePage(page)
                        }
                        title="Delete page"
                      >
                        <Trash2 size={16} />
                      </button>

                    </article>
                  ))}

                </div>
              )}

              {/* PUBLICATION HISTORY */}

              <div className="cw-publication-section">

                <div className="cw-pages-heading">
                  <div>
                    <h3>Publication history</h3>
                    <p>
                      Track publication requests for this website.
                    </p>
                  </div>
                </div>

                {publications.length === 0 ? (
                  <p className="cw-muted">
                    No publication requests yet.
                  </p>
                ) : (
                  <div className="cw-publication-list">

                    {publications.map((publication) => (
                      <div
                        className="cw-publication-row"
                        key={publication.id}
                      >

                        <div>
                          <strong>
                            Publication #{publication.publication_number}
                          </strong>

                          <span>
                            {formatDate(publication.created_at)}
                          </span>
                        </div>

                        <span
                          className={`cw-status ${statusClass(publication.status)}`}
                        >
                          {labelStatus(publication.status)}
                        </span>

                      </div>
                    ))}

                  </div>
                )}

              </div>

            </div>

          ) : showEditor && selectedPage ? (

            /* PAGE EDITOR */

            <div className="cw-editor">

              <div className="cw-editor-top">

                <button
                  className="cw-back-button"
                  onClick={() => setShowEditor(false)}
                >
                  <ArrowLeft size={16} />
                  Back to pages
                </button>

                <div className="cw-editor-actions">

                  <button
                    className="cw-button cw-button-secondary"
                    onClick={() => setShowEditor(false)}
                  >
                    Close editor
                  </button>

                  <button
                    className="cw-button cw-button-primary"
                    onClick={() => void handleSavePage()}
                    disabled={saving}
                  >
                    {saving ? (
                      <LoaderCircle
                        size={16}
                        className="cw-spin"
                      />
                    ) : (
                      <Save size={16} />
                    )}
                    Save changes
                  </button>

                </div>

              </div>

              <div className="cw-editor-heading">

                <div>
                  <span className="cw-eyebrow">
                    PAGE EDITOR
                  </span>

                  <h2>{selectedPage.title}</h2>

                  <p>
                    Edit page details, search settings and
                    structured content.
                  </p>
                </div>

                <span
                  className={`cw-status ${statusClass(selectedPage.status)}`}
                >
                  {labelStatus(selectedPage.status)}
                </span>

              </div>

              <div className="cw-editor-grid">

                <div className="cw-editor-main">

                  <div className="cw-editor-card">

                    <h3>
                      <FileText size={18} />
                      Page information
                    </h3>

                    <label className="cw-field">
                      <span>Page title</span>

                      <input
                        value={editorTitle}
                        onChange={(event) =>
                          setEditorTitle(event.target.value)
                        }
                        maxLength={150}
                      />
                    </label>

                    <label className="cw-field">
                      <span>Page URL slug</span>

                      <input
                        value={editorSlug}
                        onChange={(event) =>
                          setEditorSlug(event.target.value)
                        }
                        maxLength={120}
                      />
                    </label>

                    <div className="cw-editor-url">
                      <Globe2 size={15} />
                      /{pageSlugify(editorSlug)}
                    </div>

                  </div>

                  <div className="cw-editor-card">

                    <h3>
                      <Code2 size={18} />
                      Page content
                    </h3>

                    <p className="cw-editor-description">
                      Store structured page content as JSON.
                      The website renderer uses this content
                      to build the public page.
                    </p>

                    <textarea
                      className="cw-code-editor"
                      value={pageContent}
                      onChange={(event) =>
                        setPageContent(event.target.value)
                      }
                      spellCheck={false}
                    />

                    <div className="cw-editor-hint">
                      <CircleAlert size={15} />
                      Valid JSON is required before saving.
                    </div>

                  </div>

                  <div className="cw-editor-card">

                    <h3>
                      <Search size={18} />
                      Search engine optimization
                    </h3>

                    <label className="cw-field">
                      <span>SEO title</span>

                      <input
                        value={editorSeoTitle}
                        onChange={(event) =>
                          setEditorSeoTitle(event.target.value)
                        }
                        maxLength={200}
                        placeholder="Your page title for search engines"
                      />
                    </label>

                    <label className="cw-field">
                      <span>SEO description</span>

                      <textarea
                        value={editorSeoDescription}
                        onChange={(event) =>
                          setEditorSeoDescription(event.target.value)
                        }
                        maxLength={500}
                        rows={3}
                        placeholder="Describe this page for search engines..."
                      />
                    </label>

                  </div>

                </div>

                <aside className="cw-editor-sidebar">

                  <div className="cw-editor-card">

                    <h3>
                      <Activity size={17} />
                      Page status
                    </h3>

                    <span
                      className={`cw-status ${statusClass(selectedPage.status)}`}
                    >
                      {labelStatus(selectedPage.status)}
                    </span>

                    <p className="cw-muted">
                      Saving changes creates a new page revision.
                    </p>

                  </div>

                  <div className="cw-editor-card">

                    <h3>
                      <Clock3 size={17} />
                      Revision history
                    </h3>

                    {revisions.length === 0 ? (
                      <p className="cw-muted">
                        No saved revisions yet.
                      </p>
                    ) : (
                      <div className="cw-revision-list">

                        {revisions.map((revision) => (
                          <div
                            className="cw-revision-row"
                            key={revision.id}
                          >

                            <div>
                              <strong>
                                Revision {revision.revision_number}
                              </strong>

                              <span>
                                {formatDate(revision.created_at)}
                              </span>
                            </div>

                            <button
                              className="cw-icon-button"
                              onClick={() =>
                                void handleRestoreRevision(revision)
                              }
                              disabled={saving}
                              title="Restore revision"
                            >
                              <RefreshCw size={15} />
                            </button>

                          </div>
                        ))}

                      </div>
                    )}

                  </div>

                </aside>

              </div>

            </div>

          ) : activeTab === "domains" ? (

            /* SUBDOMAIN MANAGEMENT */

            <div className="cw-domain-grid">

              {filteredDomains.length === 0 ? (
                <EmptyState
                  icon={Globe2}
                  title="Your digital identity starts here"
                  description="Allocate your first ARQLIQUE subdomain."
                  action={
                    <button
                      className="cw-button cw-button-primary"
                      onClick={() => setShowDomainModal(true)}
                    >
                      <Plus size={16} />
                      Create subdomain
                    </button>
                  }
                />
              ) : (
                filteredDomains.map((domain) => (
                  <article
                    className="cw-domain-card"
                    key={domain.id}
                  >

                    <div className="cw-domain-card-top">

                      <div className="cw-domain-icon">
                        <Globe2 size={22} />
                      </div>

                      <span
                        className={`cw-status ${statusClass(domain.lifecycle_status)}`}
                      >
                        {labelStatus(domain.lifecycle_status)}
                      </span>

                    </div>

                    <h3>{domain.domain_name}</h3>

                    <span className="cw-domain-type">
                      ARQLIQUE subdomain
                    </span>

                    <div className="cw-domain-metrics">

                      <StatusLine
                        label="Verification"
                        value={domain.verification_status}
                      />

                      <StatusLine
                        label="DNS"
                        value={domain.dns_status}
                      />

                      <StatusLine
                        label="TLS"
                        value={domain.tls_status}
                      />

                    </div>

                    <div className="cw-domain-footer">
                      <span>
                        {getProductLabel(domain.product_code)}
                      </span>

                      <span>
                        {getOwnerLabel(domain.owner_type)}
                      </span>
                    </div>

                    <div className="cw-domain-date">
                      Added {formatDate(domain.created_at)}
                    </div>

                  </article>
                ))
              )}

            </div>

          ) : (

            /* WEBSITE LIST */

            <div className="cw-site-grid">

              {filteredSites.length === 0 ? (
                <EmptyState
                  icon={LayoutTemplate}
                  title="Your digital journey starts here"
                  description="Create your first website and establish your digital presence."
                  action={
                    <button
                      className="cw-button cw-button-primary"
                      onClick={() => setShowSiteModal(true)}
                    >
                      <Plus size={16} />
                      Create your first website
                    </button>
                  }
                />
              ) : (
                filteredSites.map((site) => {
                  const websiteUrl = getWebsiteUrl(
                    site,
                    domains,
                  );

                  return (
                    <article
                      className="cw-site-card"
                      key={site.id}
                    >

                      <div className="cw-site-card-preview">

                        <div className="cw-preview-browser">
                          <span />
                          <span />
                          <span />
                        </div>

                        <div className="cw-preview-content">

                          <div className="cw-preview-logo">
                            <Globe2 size={19} />
                          </div>

                          <div className="cw-preview-lines">
                            <span />
                            <span />
                            <span />
                          </div>

                          <div className="cw-preview-blocks">
                            <span />
                            <span />
                          </div>

                        </div>

                        <span className="cw-preview-label">
                          WEBSITE
                        </span>

                      </div>

                      <div className="cw-site-card-body">

                        <div className="cw-site-card-title">

                          <h3>{site.name}</h3>

                          <span
                            className={`cw-status ${statusClass(site.status)}`}
                          >
                            {labelStatus(site.status)}
                          </span>

                        </div>

                        <p>
                          {site.description ||
                            "Your digital property is ready for creative development."}
                        </p>

                        <div className="cw-site-card-domain">
                          <Globe2 size={14} />

                          {websiteUrl || "No subdomain connected"}
                        </div>

                        <div className="cw-site-card-meta">
                          <span>
                            {getProductLabel(site.product_code)}
                          </span>

                          <span>
                            {getOwnerLabel(site.owner_type)}
                          </span>
                        </div>

                        <div className="cw-site-card-footer">

                          <span>
                            Updated {formatDate(site.updated_at)}
                          </span>

                          <button
                            className="cw-button cw-button-secondary"
                            onClick={() =>
                              void loadSiteDetails(site)
                            }
                          >
                            Manage
                            <ArrowRight size={15} />
                          </button>

                        </div>

                      </div>

                    </article>
                  );
                })
              )}

            </div>

          )}

        </section>

        {/* FEATURES */}

        {!selectedSite && (
          <section className="cw-features">

            <div className="cw-section-heading">

              <div>
                <span className="cw-eyebrow">
                  CREATIVE TOOLS
                </span>

                <h2>Everything in one workspace.</h2>

                <p>
                  Your digital presence, organized around
                  your websites and ARQLIQUE products.
                </p>
              </div>

            </div>

            <div className="cw-feature-grid">

              <FeatureCard
                icon={LayoutTemplate}
                title="Website management"
                description="Create websites, organize pages and manage content."
              />

              <FeatureCard
                icon={Globe2}
                title="ARQLIQUE subdomains"
                description="Allocate unique addresses under *.arqlique.com."
              />

              <FeatureCard
                icon={Code2}
                title="Content management"
                description="Manage structured page content and revision history."
              />

              <FeatureCard
                icon={Rocket}
                title="Publishing"
                description="Submit and track authorized publication requests."
              />

            </div>

          </section>
        )}

        {/* INFRASTRUCTURE */}

        <section className="cw-infrastructure">

          <div className="cw-infrastructure-icon">
            <ShieldCheck size={22} />
          </div>

          <div>
            <strong>
              Your websites. Your control.
            </strong>

            <p>
              Website ownership and management are protected
              through authenticated access. Subdomain allocation,
              DNS routing, TLS provisioning and public delivery
              are separate infrastructure operations.
            </p>
          </div>

          <span className="cw-infrastructure-brand">
            ARQLIQUE
          </span>

        </section>

      </div>

      {/* =====================================================
          CREATE WEBSITE MODAL
      ===================================================== */}

      {showSiteModal && (
        <Modal
          title="Create a website"
          description="Set up a new digital property in ARQLIQUE."
          onClose={() =>
            !saving && setShowSiteModal(false)
          }
        >

          <form
            className="cw-form"
            onSubmit={handleCreateSite}
          >

            <label className="cw-field">
              <span>Website name</span>

              <input
                value={siteName}
                onChange={(event) =>
                  setSiteName(event.target.value)
                }
                placeholder="My digital studio"
                maxLength={150}
                required
              />
            </label>

            <label className="cw-field">
              <span>Description</span>

              <textarea
                value={siteDescription}
                onChange={(event) =>
                  setSiteDescription(event.target.value)
                }
                placeholder="What is this website about?"
                rows={3}
                maxLength={2000}
              />
            </label>

            <div className="cw-form-row">

              <label className="cw-field">
                <span>Connected product</span>

                <select
                  value={siteProduct}
                  onChange={(event) =>
                    setSiteProduct(
                      event.target.value as ProductCode,
                    )
                  }
                >
                  {PRODUCT_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="cw-field">
                <span>Ownership type</span>

                <select
                  value={siteOwnerType}
                  onChange={(event) =>
                    setSiteOwnerType(
                      event.target.value as OwnerType,
                    )
                  }
                >
                  {OWNER_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

            </div>

            <div className="cw-modal-note">
              <CheckCircle2 size={17} />

              <span>
                Websites can be created independently of
                an institution. Access is controlled by
                backend authorization.
              </span>
            </div>

            <FormActions
              onCancel={() => setShowSiteModal(false)}
              submitting={saving}
              label="Create website"
            />

          </form>

        </Modal>
      )}

      {/* =====================================================
          CREATE SUBDOMAIN MODAL
      ===================================================== */}

      {showDomainModal && (
        <Modal
          title="Create an ARQLIQUE subdomain"
          description="Allocate a unique digital address under the ARQLIQUE wildcard domain."
          onClose={() =>
            !saving && setShowDomainModal(false)
          }
        >

          <form
            className="cw-form"
            onSubmit={handleCreateDomain}
          >

            <label className="cw-field">

              <span>Choose your subdomain name</span>

              <div className="cw-domain-input">

                <input
                  value={domainBase}
                  onChange={(event) =>
                    setDomainBase(
                      slugify(event.target.value),
                    )
                  }
                  placeholder="mywebsite"
                  maxLength={45}
                  required
                />

                <span>{DOMAIN_SUFFIX}</span>

              </div>

              <small>
                ARQLIQUE automatically allocates a unique
                three-digit identifier.
              </small>

            </label>

            <div className="cw-domain-preview">

              <span>ADDRESS FORMAT</span>

              <strong>
                {slugify(domainBase) || "yourname"}123
                {DOMAIN_SUFFIX}
              </strong>

              <small>
                The actual identifier is generated by the
                backend and may differ from this preview.
              </small>

            </div>

            <div className="cw-form-row">

              <label className="cw-field">
                <span>Product</span>

                <select
                  value={domainProduct}
                  onChange={(event) =>
                    setDomainProduct(
                      event.target.value as ProductCode,
                    )
                  }
                >
                  {PRODUCT_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="cw-field">
                <span>Owner type</span>

                <select
                  value={domainOwnerType}
                  onChange={(event) =>
                    setDomainOwnerType(
                      event.target.value as OwnerType,
                    )
                  }
                >
                  {OWNER_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

            </div>

            <div className="cw-modal-note">
              <ShieldCheck size={17} />

              <span>
                Subdomain allocation does not automatically
                confirm DNS routing, TLS provisioning or
                public website deployment.
              </span>
            </div>

            <FormActions
              onCancel={() => setShowDomainModal(false)}
              submitting={saving}
              label="Allocate subdomain"
            />

          </form>

        </Modal>
      )}

      {/* =====================================================
          CREATE PAGE MODAL
      ===================================================== */}

      {showPageModal && (
        <Modal
          title="Create a page"
          description={`Add a new page to ${selectedSite?.name || "your website"}.`}
          onClose={() =>
            !saving && setShowPageModal(false)
          }
        >

          <form
            className="cw-form"
            onSubmit={handleCreatePage}
          >

            <label className="cw-field">
              <span>Page title</span>

              <input
                value={pageTitle}
                onChange={(event) => {
                  const value = event.target.value;

                  setPageTitle(value);

                  if (!pageSlug) {
                    setPageSlug(pageSlugify(value));
                  }
                }}
                placeholder="About us"
                maxLength={150}
                required
              />
            </label>

            <label className="cw-field">
              <span>Page slug</span>

              <input
                value={pageSlug}
                onChange={(event) =>
                  setPageSlug(
                    pageSlugify(event.target.value),
                  )
                }
                placeholder="about-us"
                maxLength={120}
                required
              />
            </label>

            <label className="cw-field">
              <span>Page type</span>

              <select
                value={pageType}
                onChange={(event) =>
                  setPageType(event.target.value)
                }
              >
                {PAGE_TYPES.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <FormActions
              onCancel={() => setShowPageModal(false)}
              submitting={saving}
              label="Create page"
            />

          </form>

        </Modal>
      )}

    </main>
  );
}

// ============================================================
// REUSABLE COMPONENTS
// ============================================================

function StatCard({
  label,
  value,
  description,
  icon: Icon,
}: {
  label: string;
  value: number;
  description: string;
  icon: typeof Globe2;
}) {
  return (
    <article className="cw-stat-card">

      <div className="cw-stat-top">
        <span>{label}</span>

        <div>
          <Icon size={19} />
        </div>
      </div>

      <strong>{value}</strong>

      <p>{description}</p>

    </article>
  );
}

function StatusLine({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  return (
    <div className="cw-status-line">

      <span>{label}</span>

      <span
        className={`cw-status ${statusClass(value)}`}
      >
        {labelStatus(value)}
      </span>

    </div>
  );
}

function FeatureCard({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Globe2;
  title: string;
  description: string;
}) {
  return (
    <article className="cw-feature-card">

      <div className="cw-feature-icon">
        <Icon size={21} />
      </div>

      <h3>{title}</h3>

      <p>{description}</p>

      <ArrowRight
        size={17}
        className="cw-feature-arrow"
      />

    </article>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Globe2;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="cw-empty">

      <div className="cw-empty-icon">
        <Icon size={29} />
      </div>

      <h3>{title}</h3>

      <p>{description}</p>

      {action && (
        <div className="cw-empty-action">
          {action}
        </div>
      )}

    </div>
  );
}

function Modal({
  title,
  description,
  children,
  onClose,
}: {
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="cw-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >

      <section
        className="cw-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cw-modal-title"
      >

        <header className="cw-modal-header">

          <div>
            <h2 id="cw-modal-title">
              {title}
            </h2>

            <p>{description}</p>
          </div>

          <button
            className="cw-icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={19} />
          </button>

        </header>

        <div className="cw-modal-body">
          {children}
        </div>

      </section>

    </div>
  );
}

function FormActions({
  onCancel,
  submitting,
  label,
}: {
  onCancel: () => void;
  submitting: boolean;
  label: string;
}) {
  return (
    <div className="cw-form-actions">

      <button
        type="button"
        className="cw-button cw-button-secondary"
        onClick={onCancel}
        disabled={submitting}
      >
        Cancel
      </button>

      <button
        type="submit"
        className="cw-button cw-button-primary"
        disabled={submitting}
      >
        {submitting ? (
          <LoaderCircle
            size={16}
            className="cw-spin"
          />
        ) : (
          <Check size={16} />
        )}

        {submitting ? "Saving..." : label}
      </button>

    </div>
  );
}