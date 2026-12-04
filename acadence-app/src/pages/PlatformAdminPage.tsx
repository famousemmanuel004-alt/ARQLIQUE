import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { apiRequest } from "../lib/api/client";
import "./platform-admin.css";

type JsonObject = Record<string, unknown>;

type PlatformPermission = {
  name: string;
  description?: string | null;
  category?: string | null;
};

type PlatformAdminProfile = {
  id?: string;
  user_id?: string;
  display_name?: string | null;
  status?: string;
  permissions?: PlatformPermission[];
};

type Institution = {
  id: string;
  name?: string;
  slug?: string;
  code?: string;
  institution_type?: string;
  email?: string;
  country?: string;
  city?: string;
  is_active?: boolean;
  created_at?: string;
};

type PlatformUser = {
  id: string;
  email?: string;
  phone?: string;
  created_at?: string;
  last_sign_in_at?: string;
  email_confirmed_at?: string;
};

type AuditLog = {
  id: string;
  actor_user_id?: string;
  target_user_id?: string;
  action?: string;
  resource_type?: string;
  resource_id?: string;
  status?: string;
  created_at?: string;
};

type NavigationItem = {
  id: string;
  label: string;
  icon: string;
  permission?: string;
  description: string;
  implemented?: boolean;
};

const NAVIGATION: NavigationItem[] = [
  {
    id: "overview",
    label: "Overview",
    icon: "◫",
    permission: "platform.dashboard.read",
    description: "Global platform overview",
    implemented: true,
  },
  {
    id: "institutions",
    label: "Institutions",
    icon: "▦",
    permission: "platform.institutions.read",
    description: "Manage registered institutions",
    implemented: true,
  },
  {
    id: "users",
    label: "Users",
    icon: "♙",
    permission: "platform.users.read",
    description: "Platform-wide user directory",
    implemented: true,
  },
  {
    id: "products",
    label: "Products",
    icon: "◇",
    permission: "platform.products.read",
    description: "Manage ARQLIQUE products",
  },
  {
    id: "billing",
    label: "Billing",
    icon: "₦",
    permission: "platform.billing.read",
    description: "Plans, subscriptions and revenue",
  },
  {
    id: "transactions",
    label: "Transactions",
    icon: "⇄",
    permission: "platform.transactions.read",
    description: "Financial transaction records",
  },
  {
    id: "integrations",
    label: "Integrations",
    icon: "⌘",
    permission: "platform.integrations.read",
    description: "Platform integrations and APIs",
  },
  {
    id: "security",
    label: "Security",
    icon: "⬡",
    permission: "platform.security.read",
    description: "Platform security controls",
  },
  {
    id: "audit",
    label: "Audit Logs",
    icon: "≡",
    permission: "platform.audit.read",
    description: "Administrative activity records",
    implemented: true,
  },
  {
    id: "support",
    label: "Support",
    icon: "✉",
    permission: "platform.support.read",
    description: "Support and incident management",
  },
  {
    id: "announcements",
    label: "Announcements",
    icon: "◉",
    permission: "platform.announcements.manage",
    description: "Platform-wide announcements",
  },
  {
    id: "settings",
    label: "Settings",
    icon: "⚙",
    permission: "platform.configuration.read",
    description: "Platform configuration",
  },
];

function unwrap<T>(result: unknown): T {
  if (
    result &&
    typeof result === "object" &&
    "data" in result
  ) {
    return (result as { data: T }).data;
  }

  return result as T;
}

function extractArray<T>(result: unknown): T[] {
  const value = unwrap<unknown>(result);

  if (Array.isArray(value)) {
    return value as T[];
  }

  if (
    value &&
    typeof value === "object"
  ) {
    const object = value as JsonObject;

    if (Array.isArray(object.items)) {
      return object.items as T[];
    }

    if (Array.isArray(object.results)) {
      return object.results as T[];
    }

    if (Array.isArray(object.data)) {
      return object.data as T[];
    }
  }

  return [];
}

function extractObject<T extends JsonObject>(
  result: unknown,
): T {
  const value = unwrap<unknown>(result);

  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    return value as T;
  }

  return {} as T;
}

function formatDate(value?: string): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatNumber(value: unknown): string {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return new Intl.NumberFormat().format(number);
}

function getCount(
  source: JsonObject,
  keys: string[],
): number | null {
  for (const key of keys) {
    const value = source[key];

    if (
      typeof value === "number" &&
      Number.isFinite(value)
    ) {
      return value;
    }
  }

  return null;
}

function StatusBadge({
  status,
}: {
  status?: string | boolean;
}) {
  let label = "Unknown";

  if (typeof status === "boolean") {
    label = status ? "Active" : "Inactive";
  } else if (status) {
    label = status.replace(/_/g, " ");
  }

  const normalized = label.toLowerCase();

  const className =
    normalized.includes("active") ||
    normalized.includes("success") ||
    normalized.includes("approved")
      ? "positive"
      : normalized.includes("suspend") ||
          normalized.includes("revok") ||
          normalized.includes("fail") ||
          normalized.includes("denied")
        ? "negative"
        : "neutral";

  return (
    <span className={`platform-status ${className}`}>
      <span className="platform-status-dot" />
      {label}
    </span>
  );
}

export default function PlatformAdminPage() {
  const [activeSection, setActiveSection] =
    useState("overview");

  const [profile, setProfile] =
    useState<PlatformAdminProfile | null>(null);

  const [overview, setOverview] =
    useState<JsonObject>({});

  const [institutions, setInstitutions] =
    useState<Institution[]>([]);

  const [users, setUsers] =
    useState<PlatformUser[]>([]);

  const [auditLogs, setAuditLogs] =
    useState<AuditLog[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [search, setSearch] = useState("");

  const [mobileMenuOpen, setMobileMenuOpen] =
    useState(false);

  const [refreshing, setRefreshing] =
    useState(false);

  const [pagination, setPagination] = useState({
    page: 1,
    perPage: 20,
  });

  const permissions = useMemo(
    () =>
      new Set(
        profile?.permissions?.map(
          (permission) => permission.name,
        ) ?? [],
      ),
    [profile],
  );

  const canAccess = useCallback(
    (permission?: string) => {
      if (!permission) return true;
      return permissions.has(permission);
    },
    [permissions],
  );

  const availableNavigation = useMemo(
    () =>
      NAVIGATION.filter((item) =>
        canAccess(item.permission),
      ),
    [canAccess],
  );

  const activeItem = availableNavigation.find(
    (item) => item.id === activeSection,
  );

  const loadSection = useCallback(
    async (section: string) => {
      setError("");

      try {
        if (section === "overview") {
          const result = await apiRequest(
            "/platform-admin/overview",
          );

          setOverview(extractObject<JsonObject>(result));
        }

        if (section === "institutions") {
          const result = await apiRequest(
            `/platform-admin/institutions?page=${pagination.page}&perPage=${pagination.perPage}&search=${encodeURIComponent(search)}`,
          );

          setInstitutions(
            extractArray<Institution>(result),
          );
        }

        if (section === "users") {
          const result = await apiRequest(
            `/platform-admin/users?page=${pagination.page}&perPage=${pagination.perPage}`,
          );

          setUsers(extractArray<PlatformUser>(result));
        }

        if (section === "audit") {
          const result = await apiRequest(
            `/platform-admin/audit-logs?page=${pagination.page}&perPage=${pagination.perPage}`,
          );

          setAuditLogs(extractArray<AuditLog>(result));
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load platform information.",
        );
      }
    },
    [pagination, search],
  );

  const initialize = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await apiRequest(
        "/platform-admin/me",
      );

      const data = extractObject<
        PlatformAdminProfile
      >(result);

      setProfile(data);

      const firstAvailable =
        NAVIGATION.find((item) =>
          data.permissions?.some(
            (permission) =>
              permission.name === item.permission,
          ),
        );

      if (firstAvailable) {
        setActiveSection(firstAvailable.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify platform administrator access.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (!profile) return;

    if (!canAccess(activeSection === "overview"
      ? "platform.dashboard.read"
      : activeItem?.permission)) {
      return;
    }

    void loadSection(activeSection);
  }, [
    profile,
    activeSection,
    activeItem,
    canAccess,
    loadSection,
  ]);

  const refresh = async () => {
    setRefreshing(true);
    await loadSection(activeSection);
    setRefreshing(false);
  };

  const changeSection = (section: string) => {
    setActiveSection(section);
    setSearch("");
    setPagination({
      page: 1,
      perPage: 20,
    });
    setMobileMenuOpen(false);
  };

  const filteredInstitutions = institutions.filter(
    (institution) => {
      const query = search.toLowerCase();

      return (
        institution.name?.toLowerCase().includes(query) ||
        institution.email?.toLowerCase().includes(query) ||
        institution.slug?.toLowerCase().includes(query)
      );
    },
  );

  if (loading) {
    return (
      <div className="platform-loading">
        <div className="platform-spinner" />
        <p>Verifying platform administrator access...</p>
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className="platform-access-error">
        <div className="platform-error-icon">!</div>
        <h2>Platform access unavailable</h2>
        <p>{error}</p>
        <button onClick={initialize}>
          Try again
        </button>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <section className="platform-admin">
      <div className="platform-admin-layout">
        <aside
          className={`platform-sidebar ${
            mobileMenuOpen ? "mobile-open" : ""
          }`}
        >
          <div className="platform-brand">
            <div className="platform-brand-icon">
              A
            </div>

            <div>
              <strong>ARQLIQUE</strong>
              <span>PLATFORM CONTROL</span>
            </div>

            <button
              className="platform-close-menu"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
            >
              ×
            </button>
          </div>

          <div className="platform-sidebar-label">
            PLATFORM MANAGEMENT
          </div>

          <nav className="platform-navigation">
            {availableNavigation.map((item) => (
              <button
                key={item.id}
                className={
                  activeSection === item.id
                    ? "platform-nav-item active"
                    : "platform-nav-item"
                }
                onClick={() => changeSection(item.id)}
              >
                <span className="platform-nav-icon">
                  {item.icon}
                </span>

                <span>{item.label}</span>

                {!item.implemented && (
                  <span className="platform-nav-soon">
                    Soon
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="platform-sidebar-footer">
            <div className="platform-admin-avatar">
              {(profile.display_name || "A")
                .charAt(0)
                .toUpperCase()}
            </div>

            <div className="platform-admin-identity">
              <strong>
                {profile.display_name ||
                  "Platform Administrator"}
              </strong>
              <span>Global administrator</span>
            </div>
          </div>
        </aside>

        {mobileMenuOpen && (
          <button
            className="platform-mobile-overlay"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          />
        )}

        <main className="platform-main">
          <header className="platform-topbar">
            <button
              className="platform-menu-toggle"
              onClick={() =>
                setMobileMenuOpen(true)
              }
              aria-label="Open navigation"
            >
              ☰
            </button>

            <div className="platform-breadcrumb">
              <span>ARQLIQUE</span>
              <span>/</span>
              <strong>
                {activeItem?.label || "Overview"}
              </strong>
            </div>

            <div className="platform-topbar-actions">
              <span className="platform-global-label">
                GLOBAL ADMINISTRATION
              </span>

              <button
                className="platform-refresh-button"
                onClick={refresh}
                disabled={refreshing}
              >
                {refreshing ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>
          </header>

          <div className="platform-content">
            <div className="platform-page-heading">
              <div>
                <div className="platform-eyebrow">
                  ARQLIQUE CONTROL CENTRE
                </div>

                <h1>
                  {activeItem?.label || "Overview"}
                </h1>

                <p>
                  {activeItem?.description}
                </p>
              </div>

              <StatusBadge status={profile.status} />
            </div>

            {error && (
              <div className="platform-inline-error">
                {error}
              </div>
            )}

            {activeSection === "overview" && (
              <OverviewSection overview={overview} />
            )}

            {activeSection === "institutions" && (
              <section className="platform-panel">
                <div className="platform-panel-heading">
                  <div>
                    <h2>Institution directory</h2>
                    <p>
                      Registered institutions across ARQLIQUE.
                    </p>
                  </div>

                  <input
                    className="platform-search"
                    placeholder="Search institutions..."
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                  />
                </div>

                <div className="platform-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Institution</th>
                        <th>Type</th>
                        <th>Location</th>
                        <th>Email</th>
                        <th>Status</th>
                        <th>Registered</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredInstitutions.map(
                        (institution) => (
                          <tr key={institution.id}>
                            <td>
                              <strong>
                                {institution.name || "Unnamed"}
                              </strong>
                              <small>
                                {institution.code ||
                                  institution.slug ||
                                  institution.id}
                              </small>
                            </td>

                            <td>
                              {institution.institution_type || "—"}
                            </td>

                            <td>
                              {[institution.city, institution.country]
                                .filter(Boolean)
                                .join(", ") || "—"}
                            </td>

                            <td>
                              {institution.email || "—"}
                            </td>

                            <td>
                              <StatusBadge
                                status={institution.is_active}
                              />
                            </td>

                            <td>
                              {formatDate(institution.created_at)}
                            </td>
                          </tr>
                        ),
                      )}

                      {filteredInstitutions.length === 0 && (
                        <tr>
                          <td colSpan={6}>
                            <div className="platform-empty">
                              No institutions found.
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeSection === "users" && (
              <section className="platform-panel">
                <div className="platform-panel-heading">
                  <div>
                    <h2>Platform users</h2>
                    <p>
                      User accounts registered on ARQLIQUE.
                    </p>
                  </div>
                </div>

                <div className="platform-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Phone</th>
                        <th>Email verification</th>
                        <th>Last sign-in</th>
                        <th>Registered</th>
                      </tr>
                    </thead>

                    <tbody>
                      {users.map((user) => (
                        <tr key={user.id}>
                          <td>
                            <strong>
                              {user.email || "No email"}
                            </strong>
                            <small>{user.id}</small>
                          </td>

                          <td>{user.phone || "—"}</td>

                          <td>
                            <StatusBadge
                              status={Boolean(
                                user.email_confirmed_at,
                              )}
                            />
                          </td>

                          <td>
                            {formatDate(user.last_sign_in_at)}
                          </td>

                          <td>
                            {formatDate(user.created_at)}
                          </td>
                        </tr>
                      ))}

                      {users.length === 0 && (
                        <tr>
                          <td colSpan={5}>
                            <div className="platform-empty">
                              No users returned.
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeSection === "audit" && (
              <section className="platform-panel">
                <div className="platform-panel-heading">
                  <div>
                    <h2>Platform audit trail</h2>
                    <p>
                      Administrative activity recorded by the platform.
                    </p>
                  </div>
                </div>

                <div className="platform-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Resource</th>
                        <th>Actor</th>
                        <th>Target</th>
                        <th>Result</th>
                        <th>Date</th>
                      </tr>
                    </thead>

                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td>
                            <strong>
                              {log.action || "—"}
                            </strong>
                          </td>

                          <td>
                            {log.resource_type || "—"}
                          </td>

                          <td>
                            {log.actor_user_id || "—"}
                          </td>

                          <td>
                            {log.target_user_id || "—"}
                          </td>

                          <td>
                            <StatusBadge
                              status={log.status}
                            />
                          </td>

                          <td>
                            {formatDate(log.created_at)}
                          </td>
                        </tr>
                      ))}

                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan={6}>
                            <div className="platform-empty">
                              No audit records returned.
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeSection !== "overview" &&
              activeSection !== "institutions" &&
              activeSection !== "users" &&
              activeSection !== "audit" && (
                <section className="platform-coming-soon">
                  <div className="platform-coming-icon">
                    {activeItem?.icon}
                  </div>

                  <span>PLATFORM DEVELOPMENT</span>

                  <h2>
                    {activeItem?.label} management
                  </h2>

                  <p>
                    This module is reserved for the next
                    implementation phase. Its database,
                    backend permissions and API operations
                    will be connected before management
                    actions are enabled.
                  </p>

                  <StatusBadge status="Coming soon" />
                </section>
              )}

            <footer className="platform-footer">
              <span>
                ARQLIQUE · BUILT FOR WHAT’S NEXT
              </span>
              <span>
                Global platform administration
              </span>
            </footer>
          </div>
        </main>
      </div>
    </section>
  );
}

function OverviewSection({
  overview,
}: {
  overview: JsonObject;
}) {
  const metrics = [
    {
      label: "Institutions",
      value: getCount(overview, [
        "institutions",
        "total_institutions",
        "institution_count",
      ]),
      icon: "▦",
    },
    {
      label: "Active institutions",
      value: getCount(overview, [
        "active_institutions",
        "activeInstitutionCount",
      ]),
      icon: "◉",
    },
    {
      label: "Platform administrators",
      value: getCount(overview, [
        "platform_admins",
        "total_platform_admins",
        "admin_count",
      ]),
      icon: "♙",
    },
    {
      label: "Suspended administrators",
      value: getCount(overview, [
        "suspended_platform_admins",
        "suspended_admins",
      ]),
      icon: "⬡",
    },
  ];

  return (
    <>
      <div className="platform-welcome">
        <div>
          <span>GLOBAL PLATFORM STATUS</span>
          <h2>
            Welcome to ARQLIQUE Control Centre
          </h2>
          <p>
            Monitor and administer the ARQLIQUE ecosystem
            from one central workspace.
          </p>
        </div>

        <div className="platform-welcome-mark">
          A
        </div>
      </div>

      <div className="platform-metrics">
        {metrics.map((metric) => (
          <article
            className="platform-metric-card"
            key={metric.label}
          >
            <div className="platform-metric-top">
              <span>{metric.label}</span>
              <span className="platform-metric-icon">
                {metric.icon}
              </span>
            </div>

            <strong>
              {metric.value === null
                ? "—"
                : formatNumber(metric.value)}
            </strong>

            <small>
              {metric.value === null
                ? "Not provided by the API"
                : "Current platform record"}
            </small>
          </article>
        ))}
      </div>

      <div className="platform-overview-grid">
        <section className="platform-panel">
          <div className="platform-panel-heading">
            <div>
              <h2>Platform operations</h2>
              <p>
                Central administrative capabilities.
              </p>
            </div>
          </div>

          <div className="platform-operation-list">
            {[
              "Institution administration",
              "Platform user administration",
              "Product ecosystem management",
              "Billing and revenue operations",
              "Security and audit oversight",
            ].map((item, index) => (
              <div key={item}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <strong>{item}</strong>
                <span>›</span>
              </div>
            ))}
          </div>
        </section>

        <section className="platform-panel platform-principles">
          <div className="platform-panel-heading">
            <div>
              <h2>Platform governance</h2>
              <p>
                Core operating principles.
              </p>
            </div>
          </div>

          <div>
            <strong>Global authority</strong>
            <p>
              Platform administration is separate from
              institution-level roles.
            </p>
          </div>

          <div>
            <strong>Permission-based access</strong>
            <p>
              Administrative capabilities are controlled
              by platform permissions.
            </p>
          </div>

          <div>
            <strong>Auditable operations</strong>
            <p>
              Privileged operations must be recorded and
              attributable to an administrator.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}