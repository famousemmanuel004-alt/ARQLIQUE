import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Code2,
  ExternalLink,
  Globe,
  Globe2,
  KeyRound,
  Layers3,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Server,
  ShieldCheck,
  Webhook,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import "./web-services.css";

/* =========================================================
   CONFIGURATION
========================================================= */

const BASE = "/api/v1/web-services";

type Tab =
  | "overview"
  | "api-access"
  | "applications"
  | "credentials"
  | "developer"
  | "websites"
  | "domains";

type ApiApplication = {
  id: string;
  institution_id: string;
  name: string;
  client_id: string;
  application_type: string;
  status: string;
  created_at: string;
  updated_at?: string;
};

type Domain = {
  id: string;
  institution_id: string;
  domain_name: string;
  domain_type: string;
  verification_status?: string;
  dns_status?: string;
  tls_status?: string;
  lifecycle_status?: string;
  is_primary?: boolean;
  created_at: string;
};

type Site = {
  id: string;
  institution_id: string;
  domain_id?: string | null;
  name: string;
  site_slug: string;
  description?: string;
  status: string;
  default_locale?: string;
  created_at: string;
};

type Page = {
  id: string;
  site_id: string;
  title: string;
  slug: string;
  page_type: string;
  status: string;
  seo_title?: string;
  seo_description?: string;
  sort_order?: number;
};

type Publication = {
  id: string;
  status: string;
  publication_number?: number;
  created_at?: string;
};

type Health = {
  status?: string;
  service?: string;
  version?: string;
};

type Notice = {
  type: "success" | "error" | "warning";
  message: string;
};

type Modal = "domain" | "site" | "page" | null;

/* =========================================================
   HELPERS
========================================================= */

function getInstitutionId(): string {
  try {
    const stored = sessionStorage.getItem(
      "acadence-selected-institution",
    );

    if (!stored) return "";

    const parsed: unknown = JSON.parse(stored);

    if (typeof parsed === "string") return parsed;

    if (typeof parsed === "object" && parsed !== null) {
      const value = parsed as Record<string, unknown>;

      if (typeof value.id === "string") return value.id;

      if (typeof value.institution_id === "string") {
        return value.institution_id;
      }
    }

    return "";
  } catch {
    return "";
  }
}

function unwrap<T>(response: unknown): T {
  if (
    typeof response === "object" &&
    response !== null &&
    "data" in response
  ) {
    return (response as { data: T }).data;
  }

  return response as T;
}

function asArray<T>(value: unknown): T[] {
  const result = unwrap<unknown>(value);
  return Array.isArray(result) ? (result as T[]) : [];
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "An unexpected error occurred.";
}

function formatDate(value?: string): string {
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

function statusClass(status?: string): string {
  const value = (status ?? "").toLowerCase();

  if (
    [
      "active",
      "published",
      "healthy",
      "verified",
      "completed",
      "success",
      "delivered",
    ].includes(value)
  ) {
    return "is-positive";
  }

  if (
    [
      "pending",
      "draft",
      "queued",
      "processing",
      "warning",
      "unverified",
    ].includes(value)
  ) {
    return "is-warning";
  }

  if (
    ["failed", "error", "revoked", "suspended", "disabled"].includes(
      value,
    )
  ) {
    return "is-negative";
  }

  return "is-neutral";
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* =========================================================
   MAIN PAGE
========================================================= */

export default function WebServicesPage() {
  const [institutionId, setInstitutionId] = useState(
    getInstitutionId,
  );

  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [applications, setApplications] = useState<ApiApplication[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [health, setHealth] = useState<Health | null>(null);

  const [selectedSite, setSelectedSite] = useState<Site | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [publication, setPublication] = useState<Publication | null>(
    null,
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [search, setSearch] = useState("");

  const [domainForm, setDomainForm] = useState({
    subdomain: "",
  });

  const [siteForm, setSiteForm] = useState({
    name: "",
    site_slug: "",
    description: "",
    domain_id: "",
  });

  const [pageForm, setPageForm] = useState({
    title: "",
    slug: "",
    page_type: "page",
    content: '{\n  "blocks": []\n}',
  });

  const notify = useCallback(
    (type: Notice["type"], message: string) => {
      setNotice({ type, message });
    },
    [],
  );

  /* -------------------------------------------------------
     INSTITUTION CONTEXT
  ------------------------------------------------------- */

  useEffect(() => {
    const updateInstitution = () => {
      const nextInstitution = getInstitutionId();

      setInstitutionId((current) =>
        current === nextInstitution ? current : nextInstitution,
      );
    };

    const interval = window.setInterval(updateInstitution, 1000);

    window.addEventListener("storage", updateInstitution);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", updateInstitution);
    };
  }, []);

  /* -------------------------------------------------------
     DATA LOADING
  ------------------------------------------------------- */

  const loadData = useCallback(
    async (showLoader = true) => {
      if (showLoader) setLoading(true);
      else setRefreshing(true);

      try {
        const [
          healthResult,
          applicationResult,
          domainResult,
          siteResult,
        ] = await Promise.allSettled([
          apiRequest(`${BASE}/health`),
          apiRequest(`${BASE}/applications`),
          apiRequest(`${BASE}/domains`),
          apiRequest(`${BASE}/sites`),
        ]);

        if (healthResult.status === "fulfilled") {
          setHealth(unwrap<Health>(healthResult.value));
        }

        if (applicationResult.status === "fulfilled") {
          setApplications(
            asArray<ApiApplication>(applicationResult.value),
          );
        }

        if (domainResult.status === "fulfilled") {
          setDomains(asArray<Domain>(domainResult.value));
        }

        if (siteResult.status === "fulfilled") {
          setSites(asArray<Site>(siteResult.value));
        }

        const failures = [
          healthResult,
          applicationResult,
          domainResult,
          siteResult,
        ].filter((result) => result.status === "rejected");

        if (failures.length === 4) {
          throw new Error(
            "Unable to load Web Services. Check your connection and access permissions.",
          );
        }

        if (failures.length > 0) {
          notify(
            "warning",
            "Some Web Services information could not be loaded. Refresh to try again.",
          );
        }
      } catch (error) {
        notify("error", errorMessage(error));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadData();
  }, [loadData, institutionId]);

  /* -------------------------------------------------------
     SITE PAGE LOADING
  ------------------------------------------------------- */

  const loadPages = useCallback(
    async (site: Site) => {
      setSelectedSite(site);
      setPages([]);
      setPublication(null);

      try {
        const result = await apiRequest(
          `${BASE}/sites/${encodeURIComponent(site.id)}/pages`,
        );

        setPages(asArray<Page>(result));
      } catch (error) {
        notify(
          "error",
          `Unable to load website pages: ${errorMessage(error)}`,
        );
      }
    },
    [notify],
  );

  /* -------------------------------------------------------
     DOMAIN CREATION
  ------------------------------------------------------- */

  async function createDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!institutionId) {
      notify(
        "error",
        "Select an institution before creating its subdomain.",
      );
      return;
    }

    const subdomain = domainForm.subdomain
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .replace(/^-+|-+$/g, "");

    if (!subdomain) {
      notify("error", "Enter a valid subdomain name.");
      return;
    }

    if (
      subdomain.length > 50 ||
      subdomain.startsWith("-") ||
      subdomain.endsWith("-")
    ) {
      notify("error", "Enter a valid subdomain name.");
      return;
    }

    const domainName = `${subdomain}.arqlique.com`;

    setSaving(true);

    try {
      await apiRequest(`${BASE}/domains`, {
        method: "POST",
        body: JSON.stringify({
          domain_name: domainName,
          domain_type: "subdomain",
          owner_type: "institution",
          owner_resource_id: institutionId,
          institution_id: institutionId,
        }),
      });

      setModal(null);
      setDomainForm({ subdomain: "" });

      notify(
        "success",
        `${domainName} has been registered as a domain management record.`,
      );

      await loadData(false);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     WEBSITE CREATION
  ------------------------------------------------------- */

  async function createSite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!institutionId) {
      notify("error", "Select an institution first.");
      return;
    }

    const name = siteForm.name.trim();

    if (!name) {
      notify("error", "Enter a website name.");
      return;
    }

    const siteSlug = siteForm.site_slug.trim() || slugify(name);

    if (!siteSlug) {
      notify("error", "Enter a valid website slug.");
      return;
    }

    setSaving(true);

    try {
      await apiRequest(`${BASE}/sites`, {
        method: "POST",
        body: JSON.stringify({
          name,
          site_slug: siteSlug,
          description: siteForm.description.trim(),
          institution_id: institutionId,
          domain_id: siteForm.domain_id || null,
          theme: {},
          settings: {},
        }),
      });

      setModal(null);

      setSiteForm({
        name: "",
        site_slug: "",
        description: "",
        domain_id: "",
      });

      notify(
        "success",
        "Website created successfully. It is currently a draft.",
      );

      await loadData(false);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     PAGE CREATION AND INITIAL REVISION
  ------------------------------------------------------- */

  async function createPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedSite) return;

    const title = pageForm.title.trim();
    const slug = pageForm.slug.trim() || slugify(title);

    if (!title || !slug) {
      notify("error", "Enter a page title and valid slug.");
      return;
    }

    let content: Record<string, unknown>;

    try {
      const parsed: unknown = JSON.parse(pageForm.content);

      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error("Page content must be a JSON object.");
      }

      content = parsed as Record<string, unknown>;
    } catch (error) {
      notify(
        "error",
        error instanceof Error
          ? error.message
          : "Invalid page content JSON.",
      );
      return;
    }

    if (new Blob([JSON.stringify(content)]).size > 1024 * 1024) {
      notify("error", "Page content cannot exceed 1 MB.");
      return;
    }

    setSaving(true);

    try {
      const pageResult = await apiRequest(
        `${BASE}/sites/${encodeURIComponent(selectedSite.id)}/pages`,
        {
          method: "POST",
          body: JSON.stringify({
            title,
            slug,
            page_type: pageForm.page_type,
          }),
        },
      );

      const createdPage = unwrap<Page>(pageResult);

      if (!createdPage?.id) {
        throw new Error(
          "The page was created, but its identifier was not returned. Check the website pages before retrying.",
        );
      }

      try {
        await apiRequest(
          `${BASE}/pages/${encodeURIComponent(createdPage.id)}/revisions`,
          {
            method: "POST",
            body: JSON.stringify({ content }),
          },
        );
      } catch {
        await loadPages(selectedSite);

        setModal(null);

        notify(
          "warning",
          "The page was created, but its initial content revision could not be saved. Check the page before retrying.",
        );

        return;
      }

      setModal(null);

      setPageForm({
        title: "",
        slug: "",
        page_type: "page",
        content: '{\n  "blocks": []\n}',
      });

      notify(
        "success",
        "Page and initial content revision created successfully.",
      );

      await loadPages(selectedSite);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     WEBSITE PUBLICATION
  ------------------------------------------------------- */

  async function publishSite(site: Site) {
    const confirmed = window.confirm(
      `Submit "${site.name}" for publication?\n\nThe backend will create a publication snapshot. A deployment worker is still required to make the website publicly available.`,
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      const result = await apiRequest(
        `${BASE}/sites/${encodeURIComponent(site.id)}/publish`,
        {
          method: "POST",
        },
      );

      const data = unwrap<Publication>(result);

      setPublication(data);

      notify(
        "success",
        `Publication submitted. Current status: ${data.status ?? "queued"}.`,
      );

      await loadData(false);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------------
     FILTERING
  ------------------------------------------------------- */

  const filteredApplications = applications.filter((item) =>
    `${item.name} ${item.client_id} ${item.application_type}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const filteredDomains = domains.filter((item) =>
    item.domain_name.toLowerCase().includes(search.toLowerCase()),
  );

  const filteredSites = sites.filter((item) =>
    `${item.name} ${item.site_slug}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  /* -------------------------------------------------------
     NAVIGATION
  ------------------------------------------------------- */

  function navigate(tab: Tab) {
    setActiveTab(tab);
    setSearch("");

    if (tab !== "websites") {
      setSelectedSite(null);
      setPages([]);
    }
  }

  /* -------------------------------------------------------
     LOADING STATE
  ------------------------------------------------------- */

  if (loading) {
    return (
      <main className="web-services">
        <div className="ws-loading">
          <Loader2 size={32} className="ws-spin" />
          <strong>Loading Web Services</strong>
          <span>
            Connecting to the institutional API platform...
          </span>
        </div>
      </main>
    );
  }

  /* -------------------------------------------------------
     PAGE HEADER
  ------------------------------------------------------- */

  return (
    <main className="web-services">
      <header className="ws-header">
        <div className="ws-heading">
          <div className="ws-product-icon">
            <Globe2 size={28} />
          </div>

          <div>
            <div className="ws-eyebrow">ARQLIQUE PLATFORM</div>
            <h1>Web Services</h1>
            <p>
              Secure API access, developer services and
              institutional website infrastructure.
            </p>
          </div>
        </div>

        <div className="ws-header-actions">
          <div className="ws-live-indicator">
            <span
              className={
                health?.status === "healthy" ? "is-live" : ""
              }
            />
            {health?.status === "healthy"
              ? "API operational"
              : "API status unknown"}
          </div>

          <button
            className="ws-icon-button"
            type="button"
            onClick={() => void loadData(false)}
            disabled={refreshing}
            title="Refresh data"
            aria-label="Refresh Web Services"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "ws-spin" : ""}
            />
          </button>
        </div>
      </header>

      {!institutionId && (
        <div className="ws-alert ws-warning-alert">
          <AlertCircle size={19} />
          <div>
            <strong>No institution selected</strong>
            <p>
              Select an institution in the main application
              before creating institutional resources.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div className={`ws-alert ws-${notice.type}-alert`}>
          {notice.type === "success" ? (
            <CheckCircle2 size={19} />
          ) : (
            <AlertCircle size={19} />
          )}

          <span>{notice.message}</span>

          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* MAIN NAVIGATION */}

      <nav className="ws-tabs" aria-label="Web Services sections">
        <button
          type="button"
          className={activeTab === "overview" ? "active" : ""}
          onClick={() => navigate("overview")}
        >
          <Layers3 size={16} />
          Overview
        </button>

        <button
          type="button"
          className={
            activeTab === "api-access" ||
            activeTab === "applications" ||
            activeTab === "credentials" ||
            activeTab === "developer"
              ? "active"
              : ""
          }
          onClick={() => navigate("api-access")}
        >
          <Code2 size={16} />
          API Access & Developers
        </button>

        <button
          type="button"
          className={
            activeTab === "domains" || activeTab === "websites"
              ? "active"
              : ""
          }
          onClick={() => navigate("websites")}
        >
          <Globe size={16} />
          Institutional Websites
        </button>
      </nav>

      <div className="ws-content">
        {/* =================================================
            OVERVIEW
        ================================================= */}

        {activeTab === "overview" && (
          <>
            <section className="ws-welcome">
              <div>
                <div className="ws-eyebrow">
                  INSTITUTIONAL WEB INFRASTRUCTURE
                </div>

                <h2>
                  Connect your institution to the digital
                  ecosystem.
                </h2>

                <p>
                  Manage secure API access for external
                  applications and build your institution's
                  public web presence from one workspace.
                </p>

                <div className="ws-welcome-actions">
                  <button
                    className="ws-primary-button"
                    type="button"
                    onClick={() => navigate("api-access")}
                  >
                    Explore API services
                    <ArrowRight size={15} />
                  </button>

                  <button
                    className="ws-secondary-button"
                    type="button"
                    onClick={() => navigate("websites")}
                  >
                    Manage websites
                    <Globe size={15} />
                  </button>
                </div>
              </div>

              <div className="ws-welcome-icon">
                <Server size={65} />
              </div>
            </section>

            <section className="ws-stats-grid">
              <div className="ws-stat-card">
                <div className="ws-stat-icon">
                  <Code2 size={19} />
                </div>
                <span>API Applications</span>
                <strong>{applications.length}</strong>
                <small>Registered applications</small>
              </div>

              <div className="ws-stat-card">
                <div className="ws-stat-icon">
                  <Globe size={19} />
                </div>
                <span>Institutional Domains</span>
                <strong>{domains.length}</strong>
                <small>Domain management records</small>
              </div>

              <div className="ws-stat-card">
                <div className="ws-stat-icon">
                  <BookOpen size={19} />
                </div>
                <span>Websites</span>
                <strong>{sites.length}</strong>
                <small>Registered websites</small>
              </div>

              <div className="ws-stat-card">
                <div className="ws-stat-icon">
                  <Activity size={19} />
                </div>
                <span>API Health</span>
                <strong className="ws-stat-status">
                  {health?.status === "healthy"
                    ? "Healthy"
                    : "Unknown"}
                </strong>
                <small>Authenticated service check</small>
              </div>
            </section>

            <section className="ws-overview-section">
              <div className="ws-section-heading">
                <div>
                  <h2>Web Services workspace</h2>
                  <p>
                    Two connected service areas with distinct
                    responsibilities.
                  </p>
                </div>
              </div>

              <div className="ws-category-grid">
                <article className="ws-category-card ws-category-api">
                  <div className="ws-category-top">
                    <div className="ws-category-icon">
                      <Code2 size={25} />
                    </div>
                    <span className="ws-category-label">
                      CATEGORY 01
                    </span>
                  </div>

                  <h3>API Access & Developer Services</h3>

                  <p>
                    Allow authorised external websites,
                    applications and developers to securely
                    interact with permitted ARQLIQUE products
                    and services.
                  </p>

                  <div className="ws-category-features">
                    <span><KeyRound size={15} /> API credentials</span>
                    <span><ShieldCheck size={15} /> Access scopes</span>
                    <span><Webhook size={15} /> Webhooks</span>
                    <span><BookOpen size={15} /> Developer documentation</span>
                  </div>

                  <button
                    type="button"
                    className="ws-category-link"
                    onClick={() => navigate("api-access")}
                  >
                    Explore API services
                    <ArrowRight size={16} />
                  </button>
                </article>

                <article className="ws-category-card ws-category-web">
                  <div className="ws-category-top">
                    <div className="ws-category-icon">
                      <Globe2 size={25} />
                    </div>
                    <span className="ws-category-label">
                      CATEGORY 02
                    </span>
                  </div>

                  <h3>Institutional Website & Data Services</h3>

                  <p>
                    Give institutions a managed public web
                    presence with institutional subdomains,
                    published content and public data services.
                  </p>

                  <div className="ws-category-features">
                    <span><Globe size={15} /> Institutional subdomains</span>
                    <span><BookOpen size={15} /> Website management</span>
                    <span><Rocket size={15} /> Content publication</span>
                    <span><ShieldCheck size={15} /> Public/private separation</span>
                  </div>

                  <button
                    type="button"
                    className="ws-category-link"
                    onClick={() => navigate("websites")}
                  >
                    Manage institutional websites
                    <ArrowRight size={16} />
                  </button>
                </article>
              </div>
            </section>

            <section className="ws-overview-section">
              <div className="ws-section-heading">
                <div>
                  <h2>Service management</h2>
                  <p>
                    Quick access to the resources currently
                    available through the backend.
                  </p>
                </div>
              </div>

              <div className="ws-resource-grid">
                <button
                  className="ws-resource-card"
                  type="button"
                  onClick={() => navigate("applications")}
                >
                  <div className="ws-resource-icon">
                    <Code2 size={22} />
                  </div>

                  <span className="ws-resource-count">
                    {applications.length} applications
                  </span>

                  <h3>API Applications</h3>

                  <p>
                    View registered applications and their
                    application identifiers.
                  </p>

                  <span className="ws-resource-link">
                    View applications <ArrowRight size={14} />
                  </span>
                </button>

                <button
                  className="ws-resource-card"
                  type="button"
                  onClick={() => navigate("domains")}
                >
                  <div className="ws-resource-icon">
                    <Globe size={22} />
                  </div>

                  <span className="ws-resource-count">
                    {domains.length} domains
                  </span>

                  <h3>Institutional Domains</h3>

                  <p>
                    Register and associate institutional
                    ARQLIQUE subdomains.
                  </p>

                  <span className="ws-resource-link">
                    Manage domains <ArrowRight size={14} />
                  </span>
                </button>

                <button
                  className="ws-resource-card"
                  type="button"
                  onClick={() => navigate("websites")}
                >
                  <div className="ws-resource-icon">
                    <BookOpen size={22} />
                  </div>

                  <span className="ws-resource-count">
                    {sites.length} websites
                  </span>

                  <h3>Website Publishing</h3>

                  <p>
                    Create institutional websites, manage
                    pages and submit publications.
                  </p>

                  <span className="ws-resource-link">
                    Manage websites <ArrowRight size={14} />
                  </span>
                </button>
              </div>
            </section>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <ShieldCheck size={21} />
              </div>

              <div>
                <strong>Security boundary</strong>
                <p>
                  External API access must be authenticated,
                  permission-scoped and institution-scoped.
                  Public websites must expose published content
                  only. Private institutional dashboards remain
                  protected by the main application's
                  authentication and authorization.
                </p>
              </div>
            </div>
          </>
        )}

        {/* =================================================
            API ACCESS LANDING
        ================================================= */}

        {activeTab === "api-access" && (
          <>
            <section className="ws-section-hero">
              <div className="ws-section-hero-icon">
                <Code2 size={27} />
              </div>

              <div>
                <div className="ws-eyebrow">
                  CATEGORY 01 · DEVELOPER PLATFORM
                </div>
                <h2>API Access & Developer Services</h2>
                <p>
                  Securely connect approved external websites,
                  applications and services to authorised
                  ARQLIQUE products.
                </p>
              </div>
            </section>

            <div className="ws-subtabs">
              <button
                type="button"
                className={activeTab === "api-access" ? "active" : ""}
                onClick={() => navigate("api-access")}
              >
                Overview
              </button>

              <button
                type="button"
                onClick={() => navigate("applications")}
              >
                Applications
              </button>

              <button
                type="button"
                onClick={() => navigate("credentials")}
              >
                API Credentials
              </button>

              <button
                type="button"
                onClick={() => navigate("developer")}
              >
                Developer Resources
              </button>
            </div>

            <div className="ws-section-heading">
              <div>
                <h2>Developer platform capabilities</h2>
                <p>
                  The services required for controlled
                  third-party access to ARQLIQUE.
                </p>
              </div>
            </div>

            <div className="ws-feature-grid">
              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <Code2 size={21} />
                </div>
                <h3>API Applications</h3>
                <p>
                  Register and identify external applications
                  that need access to approved institutional
                  services.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("applications")}
                >
                  View applications <ChevronRight size={15} />
                </button>
              </article>

              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <KeyRound size={21} />
                </div>
                <h3>API Keys & Credentials</h3>
                <p>
                  Secure credential issuance, permission
                  assignment, rotation and revocation.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("credentials")}
                >
                  Credential status <ChevronRight size={15} />
                </button>
              </article>

              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <Webhook size={21} />
                </div>
                <h3>Webhooks</h3>
                <p>
                  Event notifications for approved external
                  systems, with secure delivery and retry
                  handling.
                </p>
                <span className="ws-feature-status">
                  Backend capability not yet connected here
                </span>
              </article>

              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <BookOpen size={21} />
                </div>
                <h3>Developer Documentation</h3>
                <p>
                  Integration guidance, API conventions,
                  authentication concepts and usage examples.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("developer")}
                >
                  View resources <ChevronRight size={15} />
                </button>
              </article>

              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <Activity size={21} />
                </div>
                <h3>Usage & Analytics</h3>
                <p>
                  API activity, request volumes, service
                  consumption and operational visibility.
                </p>
                <span className="ws-feature-status">
                  Analytics endpoint not yet connected here
                </span>
              </article>

              <article className="ws-feature-card">
                <div className="ws-feature-icon">
                  <ShieldCheck size={21} />
                </div>
                <h3>Security & Permissions</h3>
                <p>
                  Application scopes, institution-level access
                  and server-side authorization.
                </p>
                <span className="ws-feature-status">
                  Existing backend security remains authoritative
                </span>
              </article>
            </div>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <ShieldCheck size={21} />
              </div>
              <div>
                <strong>External access must remain controlled</strong>
                <p>
                  An external application should only receive
                  access to explicitly authorised API resources.
                  Credentials must be validated server-side.
                  Private dashboard sessions and unrestricted
                  database access must never be exposed to
                  third-party websites.
                </p>
              </div>
            </div>
          </>
        )}

        {/* =================================================
            API APPLICATIONS
        ================================================= */}

        {activeTab === "applications" && (
          <>
            <div className="ws-subtabs">
              <button
                type="button"
                onClick={() => navigate("api-access")}
              >
                Overview
              </button>
              <button type="button" className="active">
                Applications
              </button>
              <button
                type="button"
                onClick={() => navigate("credentials")}
              >
                API Credentials
              </button>
              <button
                type="button"
                onClick={() => navigate("developer")}
              >
                Developer Resources
              </button>
            </div>

            <div className="ws-section-heading">
              <div>
                <h2>API Applications</h2>
                <p>
                  View applications registered with the
                  institutional API platform.
                </p>
              </div>
            </div>

            <label className="ws-search">
              <Code2 size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search applications..."
              />

              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </label>

            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th>Client ID</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredApplications.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <div className="ws-table-primary">
                          <div className="ws-mini-icon">
                            <Code2 size={15} />
                          </div>
                          {application.name}
                        </div>
                      </td>

                      <td className="ws-mono">
                        {application.client_id || "—"}
                      </td>

                      <td>
                        {application.application_type || "—"}
                      </td>

                      <td>
                        <span
                          className={`ws-status ${statusClass(application.status)}`}
                        >
                          <span />
                          {application.status || "Unknown"}
                        </span>
                      </td>

                      <td>{formatDate(application.created_at)}</td>
                    </tr>
                  ))}

                  {filteredApplications.length === 0 && (
                    <tr>
                      <td colSpan={5} className="ws-empty-row">
                        No matching API applications found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <ShieldCheck size={21} />
              </div>

              <div>
                <strong>Application management status</strong>
                <p>
                  The currently connected backend route supports
                  application listing. Application creation,
                  scope assignment and application credential
                  issuance require additional backend operations.
                </p>
              </div>
            </div>
          </>
        )}

        {/* =================================================
            API CREDENTIALS
        ================================================= */}

        {activeTab === "credentials" && (
          <>
            <div className="ws-subtabs">
              <button
                type="button"
                onClick={() => navigate("api-access")}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => navigate("applications")}
              >
                Applications
              </button>
              <button type="button" className="active">
                API Credentials
              </button>
              <button
                type="button"
                onClick={() => navigate("developer")}
              >
                Developer Resources
              </button>
            </div>

            <section className="ws-credential-hero">
              <div className="ws-credential-icon">
                <KeyRound size={28} />
              </div>

              <div>
                <div className="ws-eyebrow">
                  SECURE APPLICATION AUTHENTICATION
                </div>
                <h2>API Keys & Credentials</h2>
                <p>
                  Credentials allow authorised external
                  applications to authenticate with approved
                  ARQLIQUE API services.
                </p>
              </div>
            </section>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <ShieldCheck size={21} />
              </div>

              <div>
                <strong>Credential issuance is not connected</strong>
                <p>
                  The current Web Services API handler does not
                  expose a verified credential-generation,
                  rotation or revocation endpoint. This section
                  therefore does not create keys or write to
                  the legacy API keys table.
                </p>
              </div>
            </div>

            <div className="ws-section-heading">
              <div>
                <h2>Required credential lifecycle</h2>
                <p>
                  The intended secure process for issuing and
                  managing external API credentials.
                </p>
              </div>
            </div>

            <div className="ws-lifecycle">
              <div className="ws-lifecycle-step">
                <span>01</span>
                <div>
                  <strong>Register an application</strong>
                  <p>
                    Create an identifiable application and
                    associate it with an institution.
                  </p>
                </div>
              </div>

              <div className="ws-lifecycle-step">
                <span>02</span>
                <div>
                  <strong>Assign authorised scopes</strong>
                  <p>
                    Grant only the API permissions required
                    by the application.
                  </p>
                </div>
              </div>

              <div className="ws-lifecycle-step">
                <span>03</span>
                <div>
                  <strong>Issue a secure credential</strong>
                  <p>
                    Generate the secret on the server, store
                    only its secure hash and reveal the secret
                    once to the authorised administrator.
                  </p>
                </div>
              </div>

              <div className="ws-lifecycle-step">
                <span>04</span>
                <div>
                  <strong>Validate every request</strong>
                  <p>
                    Verify the credential, scopes, institution
                    access, expiry and revocation status.
                  </p>
                </div>
              </div>

              <div className="ws-lifecycle-step">
                <span>05</span>
                <div>
                  <strong>Rotate or revoke</strong>
                  <p>
                    Support credential rotation and immediate
                    revocation without exposing secret values.
                  </p>
                </div>
              </div>
            </div>

            <div className="ws-warning-panel">
              <AlertCircle size={19} />
              <div>
                <strong>Never expose API secrets in browser code</strong>
                <p>
                  External applications should store credentials
                  on their own secure servers. API secrets must
                  never be embedded in public website JavaScript,
                  frontend environment variables or browser
                  local storage.
                </p>
              </div>
            </div>
          </>
        )}

        {/* =================================================
            DEVELOPER RESOURCES
        ================================================= */}

        {activeTab === "developer" && (
          <>
            <div className="ws-subtabs">
              <button
                type="button"
                onClick={() => navigate("api-access")}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => navigate("applications")}
              >
                Applications
              </button>
              <button
                type="button"
                onClick={() => navigate("credentials")}
              >
                API Credentials
              </button>
              <button type="button" className="active">
                Developer Resources
              </button>
            </div>

            <div className="ws-section-heading">
              <div>
                <h2>Developer Resources</h2>
                <p>
                  Guidance for developers building authorised
                  integrations with ARQLIQUE services.
                </p>
              </div>
            </div>

            <div className="ws-developer-grid">
              <article className="ws-developer-card">
                <div className="ws-resource-icon">
                  <BookOpen size={21} />
                </div>
                <h3>API Documentation</h3>
                <p>
                  Document API endpoints, request formats,
                  response structures, authentication and
                  supported versions.
                </p>
                <span className="ws-coming-soon">
                  Documentation portal not connected
                </span>
              </article>

              <article className="ws-developer-card">
                <div className="ws-resource-icon">
                  <Code2 size={21} />
                </div>
                <h3>SDKs & Code Examples</h3>
                <p>
                  Provide implementation examples and
                  supported software development kits for
                  external developers.
                </p>
                <span className="ws-coming-soon">
                  SDK distribution not connected
                </span>
              </article>

              <article className="ws-developer-card">
                <div className="ws-resource-icon">
                  <Webhook size={21} />
                </div>
                <h3>Webhook Integration</h3>
                <p>
                  Explain event subscriptions, delivery
                  verification, retries and webhook security.
                </p>
                <span className="ws-coming-soon">
                  Webhook management not connected
                </span>
              </article>
            </div>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <ShieldCheck size={21} />
              </div>
              <div>
                <strong>Developer access principles</strong>
                <p>
                  External developers should receive access
                  through approved applications and server-side
                  credentials. Integration permissions should
                  remain limited to the institution and resources
                  authorised for that application.
                </p>
              </div>
            </div>
          </>
        )}

        {/* =================================================
            INSTITUTIONAL WEBSITES LANDING
        ================================================= */}

        {activeTab === "websites" && (
          <>
            {!selectedSite ? (
              <>
                <section className="ws-section-hero">
                  <div className="ws-section-hero-icon">
                    <Globe2 size={27} />
                  </div>

                  <div>
                    <div className="ws-eyebrow">
                      CATEGORY 02 · INSTITUTIONAL WEB PRESENCE
                    </div>
                    <h2>Institutional Website & Data Services</h2>
                    <p>
                      Manage institutional subdomains, public
                      websites and published institutional
                      content.
                    </p>
                  </div>
                </section>

                <div className="ws-subtabs">
                  <button
                    type="button"
                    className="active"
                    onClick={() => navigate("websites")}
                  >
                    Websites
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate("domains")}
                  >
                    Domains & Subdomains
                  </button>
                </div>

                <div className="ws-section-heading">
                  <div>
                    <h2>Institutional Websites</h2>
                    <p>
                      Create websites, manage their pages and
                      submit content for publication.
                    </p>
                  </div>

                  <button
                    className="ws-primary-button"
                    type="button"
                    onClick={() => setModal("site")}
                    disabled={!institutionId}
                  >
                    <Plus size={16} />
                    Create website
                  </button>
                </div>

                <label className="ws-search">
                  <BookOpen size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search websites..."
                  />

                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </label>

                <div className="ws-site-grid">
                  {filteredSites.map((site) => {
                    const linkedDomain = domains.find(
                      (domain) => domain.id === site.domain_id,
                    );

                    return (
                      <article className="ws-site-card" key={site.id}>
                        <div className="ws-site-preview">
                          <Globe2 size={36} />
                          <span>ARQLIQUE WEBSITE</span>
                          <small>
                            {linkedDomain?.domain_name ||
                              `${site.site_slug}.arqlique.com`}
                          </small>
                        </div>

                        <div className="ws-site-body">
                          <div className="ws-card-top">
                            <span className="ws-site-date">
                              Created {formatDate(site.created_at)}
                            </span>

                            <span
                              className={`ws-status ${statusClass(site.status)}`}
                            >
                              <span />
                              {site.status}
                            </span>
                          </div>

                          <h3>{site.name}</h3>

                          <p>
                            {site.description ||
                              "Institutional public website."}
                          </p>

                          <div className="ws-site-slug">
                            {linkedDomain?.domain_name ??
                              site.site_slug}
                          </div>

                          <div className="ws-site-actions">
                            <button
                              className="ws-secondary-button"
                              type="button"
                              onClick={() => void loadPages(site)}
                            >
                              Manage pages
                              <ChevronRight size={14} />
                            </button>

                            <button
                              className="ws-primary-button"
                              type="button"
                              onClick={() => void publishSite(site)}
                              disabled={saving}
                              title="Submit a publication snapshot"
                            >
                              <Rocket size={14} />
                              Publish
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {filteredSites.length === 0 && (
                    <div className="ws-empty-state">
                      <div className="ws-empty-icon">
                        <BookOpen size={26} />
                      </div>

                      <h3>No websites created</h3>

                      <p>
                        Create your institution's first website
                        to begin managing public pages.
                      </p>

                      <button
                        className="ws-primary-button"
                        type="button"
                        onClick={() => setModal("site")}
                        disabled={!institutionId}
                      >
                        <Plus size={15} />
                        Create website
                      </button>
                    </div>
                  )}
                </div>

                {publication && (
                  <div className="ws-info-panel">
                    <div className="ws-info-icon">
                      <Rocket size={21} />
                    </div>

                    <div>
                      <strong>Publication submitted</strong>
                      <p>
                        Publication status: {publication.status}.
                        {publication.publication_number
                          ? ` Publication number: ${publication.publication_number}.`
                          : ""}
                      </p>
                    </div>
                  </div>
                )}

                <div className="ws-info-panel">
                  <div className="ws-info-icon">
                    <ShieldCheck size={21} />
                  </div>

                  <div>
                    <strong>Public website and private dashboard separation</strong>
                    <p>
                      Public websites and private institutional
                      dashboards are separate experiences.
                      Public pages must retrieve published
                      content only. Publishing a website must
                      never expose private dashboard information.
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <section className="ws-pages-panel">
                <button
                  className="ws-back-button"
                  type="button"
                  onClick={() => {
                    setSelectedSite(null);
                    setPages([]);
                  }}
                >
                  <ArrowLeft size={15} />
                  Back to websites
                </button>

                <div className="ws-pages-heading">
                  <div>
                    <div className="ws-eyebrow">
                      WEBSITE CONTENT MANAGEMENT
                    </div>

                    <h2>{selectedSite.name}</h2>

                    <p>
                      Manage the pages belonging to this
                      institutional website.
                    </p>
                  </div>

                  <button
                    className="ws-primary-button"
                    type="button"
                    onClick={() => setModal("page")}
                  >
                    <Plus size={15} />
                    Add page
                  </button>
                </div>

                <div className="ws-page-list">
                  {pages
                    .slice()
                    .sort(
                      (a, b) =>
                        (a.sort_order ?? 0) - (b.sort_order ?? 0),
                    )
                    .map((page) => (
                      <div className="ws-page-row" key={page.id}>
                        <div className="ws-page-icon">
                          <BookOpen size={18} />
                        </div>

                        <div className="ws-page-info">
                          <strong>{page.title}</strong>
                          <span>/{page.slug}</span>
                        </div>

                        <span className="ws-page-type">
                          {page.page_type}
                        </span>

                        <span
                          className={`ws-status ${statusClass(page.status)}`}
                        >
                          <span />
                          {page.status}
                        </span>
                      </div>
                    ))}

                  {pages.length === 0 && (
                    <div className="ws-empty-state">
                      <div className="ws-empty-icon">
                        <BookOpen size={26} />
                      </div>

                      <h3>No pages yet</h3>

                      <p>
                        Add your first page and provide its
                        initial content.
                      </p>

                      <button
                        className="ws-primary-button"
                        type="button"
                        onClick={() => setModal("page")}
                      >
                        <Plus size={15} />
                        Create first page
                      </button>
                    </div>
                  )}
                </div>

                <p className="ws-footnote">
                  Creating a page also attempts to save its
                  initial content revision. Pages and revisions
                  remain drafts until publication is submitted.
                </p>
              </section>
            )}
          </>
        )}

        {/* =================================================
            DOMAINS
        ================================================= */}

        {activeTab === "domains" && (
          <>
            <div className="ws-subtabs">
              <button
                type="button"
                onClick={() => navigate("websites")}
              >
                Websites
              </button>
              <button type="button" className="active">
                Domains & Subdomains
              </button>
            </div>

            <div className="ws-section-heading">
              <div>
                <h2>Institutional Domains & Subdomains</h2>
                <p>
                  Manage the ARQLIQUE domain records associated
                  with your institution.
                </p>
              </div>

              <button
                className="ws-primary-button"
                type="button"
                onClick={() => setModal("domain")}
                disabled={!institutionId}
              >
                <Plus size={16} />
                Add subdomain
              </button>
            </div>

            <label className="ws-search">
              <Globe size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search domains..."
              />

              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </label>

            <div className="ws-domain-grid">
              {filteredDomains.map((domain) => (
                <article className="ws-domain-card" key={domain.id}>
                  <div className="ws-card-top">
                    <div className="ws-resource-icon">
                      <Globe2 size={20} />
                    </div>

                    {domain.is_primary && (
                      <span className="ws-primary-tag">
                        Primary
                      </span>
                    )}
                  </div>

                  <h3>{domain.domain_name}</h3>

                  <div className="ws-domain-meta">
                    <span>{domain.domain_type}</span>
                    <span>•</span>
                    <span>
                      Added {formatDate(domain.created_at)}
                    </span>
                  </div>

                  <div className="ws-domain-checks">
                    <div className="ws-domain-check">
                      <span>Verification</span>
                      <span
                        className={`ws-status ${statusClass(domain.verification_status)}`}
                      >
                        <span />
                        {domain.verification_status || "Not reported"}
                      </span>
                    </div>

                    <div className="ws-domain-check">
                      <span>DNS</span>
                      <span
                        className={`ws-status ${statusClass(domain.dns_status)}`}
                      >
                        <span />
                        {domain.dns_status || "Not reported"}
                      </span>
                    </div>

                    <div className="ws-domain-check">
                      <span>TLS</span>
                      <span
                        className={`ws-status ${statusClass(domain.tls_status)}`}
                      >
                        <span />
                        {domain.tls_status || "Not reported"}
                      </span>
                    </div>
                  </div>

                  <div className="ws-card-footer">
                    <span>Institutional domain record</span>
                    <Globe size={15} />
                  </div>
                </article>
              ))}

              {filteredDomains.length === 0 && (
                <div className="ws-empty-state">
                  <div className="ws-empty-icon">
                    <Globe2 size={26} />
                  </div>

                  <h3>No domains registered</h3>

                  <p>
                    Register an institutional ARQLIQUE
                    subdomain to associate it with your
                    institution.
                  </p>

                  <button
                    className="ws-primary-button"
                    type="button"
                    onClick={() => setModal("domain")}
                    disabled={!institutionId}
                  >
                    <Plus size={15} />
                    Register subdomain
                  </button>
                </div>
              )}
            </div>

            <div className="ws-info-panel">
              <div className="ws-info-icon">
                <Globe2 size={21} />
              </div>

              <div>
                <strong>Managed ARQLIQUE subdomains</strong>
                <p>
                  Institutions receive subdomains under
                  arqlique.com. Wildcard DNS, host routing,
                  hosting and TLS are platform infrastructure
                  responsibilities. Institutions do not need
                  to manage DNS records themselves.
                </p>
              </div>
            </div>

            <p className="ws-footnote">
              Registering a domain creates a management record.
              It does not independently provision DNS, wildcard
              routing, hosting or TLS certificates.
            </p>
          </>
        )}
      </div>

      {/* ===================================================
          DOMAIN MODAL
      =================================================== */}

      {modal === "domain" && (
        <div
          className="ws-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setModal(null);
            }
          }}
        >
          <section
            className="ws-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-domain-title"
          >
            <div className="ws-modal-heading">
              <div>
                <h2 id="ws-domain-title">
                  Register institutional subdomain
                </h2>
                <p>
                  Create an ARQLIQUE domain management record.
                </p>
              </div>

              <button
                className="ws-icon-button"
                type="button"
                onClick={() => setModal(null)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={17} />
              </button>
            </div>

            <form className="ws-form" onSubmit={createDomain}>
              <label>
                Institution subdomain

                <div className="ws-domain-input">
                  <input
                    value={domainForm.subdomain}
                    onChange={(event) =>
                      setDomainForm({
                        subdomain: event.target.value,
                      })
                    }
                    placeholder="yourinstitution"
                    required
                    maxLength={50}
                    autoFocus
                  />

                  <span>.arqlique.com</span>
                </div>
              </label>

              <div className="ws-form-note">
                <ShieldCheck size={17} />
                <span>
                  The subdomain is associated with the
                  currently selected institution. DNS and
                  hosting provisioning are infrastructure
                  responsibilities.
                </span>
              </div>

              <div className="ws-form-actions">
                <button
                  className="ws-secondary-button"
                  type="button"
                  onClick={() => setModal(null)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  className="ws-primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving && (
                    <Loader2 size={15} className="ws-spin" />
                  )}
                  Register subdomain
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ===================================================
          WEBSITE MODAL
      =================================================== */}

      {modal === "site" && (
        <div
          className="ws-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setModal(null);
            }
          }}
        >
          <section
            className="ws-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-site-title"
          >
            <div className="ws-modal-heading">
              <div>
                <h2 id="ws-site-title">
                  Create institutional website
                </h2>
                <p>
                  Configure a new public website for your institution.
                </p>
              </div>

              <button
                className="ws-icon-button"
                type="button"
                onClick={() => setModal(null)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={17} />
              </button>
            </div>

            <form className="ws-form" onSubmit={createSite}>
              <label>
                Website name

                <input
                  value={siteForm.name}
                  onChange={(event) =>
                    setSiteForm({
                      ...siteForm,
                      name: event.target.value,
                      site_slug: siteForm.site_slug
                        ? siteForm.site_slug
                        : slugify(event.target.value),
                    })
                  }
                  placeholder="Institutional website"
                  required
                  maxLength={120}
                />
              </label>

              <label>
                Website slug

                <input
                  value={siteForm.site_slug}
                  onChange={(event) =>
                    setSiteForm({
                      ...siteForm,
                      site_slug: slugify(event.target.value),
                    })
                  }
                  placeholder="institutional-website"
                  required
                  maxLength={100}
                />
              </label>

              <label>
                Associated domain

                <select
                  value={siteForm.domain_id}
                  onChange={(event) =>
                    setSiteForm({
                      ...siteForm,
                      domain_id: event.target.value,
                    })
                  }
                >
                  <option value="">No domain selected</option>

                  {domains.map((domain) => (
                    <option key={domain.id} value={domain.id}>
                      {domain.domain_name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Website description

                <textarea
                  value={siteForm.description}
                  onChange={(event) =>
                    setSiteForm({
                      ...siteForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe this institutional website..."
                  rows={3}
                  maxLength={500}
                />
              </label>

              <div className="ws-form-actions">
                <button
                  className="ws-secondary-button"
                  type="button"
                  onClick={() => setModal(null)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  className="ws-primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving && (
                    <Loader2 size={15} className="ws-spin" />
                  )}
                  Create website
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ===================================================
          PAGE MODAL
      =================================================== */}

      {modal === "page" && (
        <div
          className="ws-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setModal(null);
            }
          }}
        >
          <section
            className="ws-modal ws-modal-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-page-title"
          >
            <div className="ws-modal-heading">
              <div>
                <h2 id="ws-page-title">Create website page</h2>
                <p>
                  Create a page and save its initial JSON content revision.
                </p>
              </div>

              <button
                className="ws-icon-button"
                type="button"
                onClick={() => setModal(null)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={17} />
              </button>
            </div>

            <form className="ws-form" onSubmit={createPage}>
              <label>
                Page title

                <input
                  value={pageForm.title}
                  onChange={(event) =>
                    setPageForm({
                      ...pageForm,
                      title: event.target.value,
                      slug: pageForm.slug
                        ? pageForm.slug
                        : slugify(event.target.value),
                    })
                  }
                  placeholder="About our institution"
                  required
                  maxLength={150}
                />
              </label>

              <label>
                Page slug

                <input
                  value={pageForm.slug}
                  onChange={(event) =>
                    setPageForm({
                      ...pageForm,
                      slug: slugify(event.target.value),
                    })
                  }
                  placeholder="about-our-institution"
                  required
                  maxLength={150}
                />
              </label>

              <label>
                Page type

                <select
                  value={pageForm.page_type}
                  onChange={(event) =>
                    setPageForm({
                      ...pageForm,
                      page_type: event.target.value,
                    })
                  }
                >
                  <option value="page">Standard page</option>
                  <option value="home">Homepage</option>
                  <option value="landing">Landing page</option>
                  <option value="article">Article</option>
                </select>
              </label>

              <label>
                Initial page content (JSON)

                <textarea
                  className="ws-code-input"
                  value={pageForm.content}
                  onChange={(event) =>
                    setPageForm({
                      ...pageForm,
                      content: event.target.value,
                    })
                  }
                  rows={9}
                  spellCheck={false}
                  required
                />
              </label>

              <div className="ws-form-note">
                <Code2 size={17} />
                <span>
                  Content must be a valid JSON object no larger
                  than 1 MB. The backend stores this as the
                  initial page revision.
                </span>
              </div>

              <div className="ws-form-actions">
                <button
                  className="ws-secondary-button"
                  type="button"
                  onClick={() => setModal(null)}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  className="ws-primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving && (
                    <Loader2 size={15} className="ws-spin" />
                  )}
                  Create page
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <footer className="ws-footer">
        <span>ARQLIQUE Web Services</span>
        <span>Powered by ACADENCE infrastructure</span>
      </footer>
    </main>
  );
}