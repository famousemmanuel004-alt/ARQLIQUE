import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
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
  Globe2,
  GraduationCap,
  LayoutDashboard,
  Network,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import { useWorkspace } from "../contexts/WorkspaceContext";
import "./nest.css";

type InstitutionType =
  | "university"
  | "polytechnic"
  | "college"
  | "secondary_school"
  | "primary_school"
  | "training_center";

type CapabilityStatus =
  | "available"
  | "integrated"
  | "integration_required"
  | "planned";

type NestSection =
  | "overview"
  | "campus"
  | "academic-life"
  | "international"
  | "success"
  | "operations";

type NestMode = "create" | "manage";

interface Institution {
  id: string;
  name: string;
  slug?: string;
  institution_type?: string;
  country?: string;
  logo_url?: string | null;
}

interface RegistrationResponse {
  success: boolean;
  message?: string;
  data?: {
    institution?: Institution;
    institution_id?: string;
    role?: string;
  };
  error?: {
    message?: string;
  };
}

interface Capability {
  key: string;
  name: string;
  description?: string;
  owner?: string;
  status: CapabilityStatus;
  experience?: string;
}

interface CapabilityResponse {
  success: boolean;
  data?: {
    product?: {
      name?: string;
      description?: string;
    };
    capabilities?: Capability[];
    summary?: Record<string, number>;
  };
  error?: {
    message?: string;
  };
}

interface InstitutionForm {
  name: string;
  institution_type: InstitutionType;
  country: string;
  state: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  timezone: string;
}

const EMPTY_FORM: InstitutionForm = {
  name: "",
  institution_type: "university",
  country: "",
  state: "",
  city: "",
  address: "",
  email: "",
  phone: "",
  website: "",
  timezone: "Africa/Lagos",
};

const EXPERIENCES = [
  {
    id: "campus",
    number: "01",
    icon: <Globe2 size={22} />,
    title: "Virtual Campus",
    description:
      "Build a digital campus with its own identity, departments, announcements, events and student communities.",
  },
  {
    id: "academic-life",
    number: "02",
    icon: <CalendarDays size={22} />,
    title: "Academic Life",
    description:
      "Give students one connected view of their academic calendar, timetable, deadlines and academic activities.",
  },
  {
    id: "international",
    number: "03",
    icon: <Users size={22} />,
    title: "International Student Hub",
    description:
      "Support international, remote and flexible students through onboarding, orientation and student services.",
  },
  {
    id: "success",
    number: "04",
    icon: <GraduationCap size={22} />,
    title: "Student Success Centre",
    description:
      "Coordinate academic progress, student support, adviser engagement and institutional intervention workflows.",
  },
  {
    id: "operations",
    number: "05",
    icon: <LayoutDashboard size={22} />,
    title: "Institutional Command Centre",
    description:
      "Manage your institution's virtual-school experience, policies, services and engagement.",
  },
] as const;

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : "Something went wrong. Please try again.";
}

function getInstitutionId(
  workspace: {
    kind?: string;
    id?: string | null;
    institutionId?: string | null;
  } | null,
): string | null {
  if (!workspace) return null;

  if (
    workspace.kind === "institution" &&
    workspace.id
  ) {
    return workspace.id;
  }

  return workspace.institutionId || null;
}

function statusLabel(status: CapabilityStatus): string {
  const labels: Record<CapabilityStatus, string> = {
    available: "Available",
    integrated: "Connected service",
    integration_required: "Integration required",
    planned: "Planned",
  };

  return labels[status] || status;
}

function formatInstitutionType(value?: string): string {
  if (!value) return "Institution";

  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function NestPage() {
  const {
    workspace,
    selectWorkspace,
  } = useWorkspace();

  const institutionId = getInstitutionId(workspace);

  const [mode, setMode] = useState<NestMode>(
    institutionId ? "manage" : "create",
  );

  const [section, setSection] =
    useState<NestSection>("overview");

  const [institutionName, setInstitutionName] =
    useState("");

  const [institutionType, setInstitutionType] =
    useState("");

  const [capabilities, setCapabilities] =
    useState<Capability[]>([]);

  const [capabilitySummary, setCapabilitySummary] =
    useState<Record<string, number>>({});

  const [form, setForm] = useState<InstitutionForm>({
    ...EMPTY_FORM,
  });

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showCreateForm, setShowCreateForm] =
    useState(false);

  const loadCapabilities = useCallback(
    async (currentInstitutionId: string) => {
      setLoading(true);
      setError("");

      try {
        const response =
          await apiRequest<CapabilityResponse>(
            `/v1/nest/capabilities?institution_id=${encodeURIComponent(
              currentInstitutionId,
            )}`,
          );

        if (!response || response.success !== true) {
          throw new Error(
            response?.error?.message ||
              "Unable to load NEST capabilities.",
          );
        }

        const data = response.data;

        setCapabilities(
          Array.isArray(data?.capabilities)
            ? data.capabilities
            : [],
        );

        setCapabilitySummary(
          data?.summary || {},
        );
      } catch (err) {
        setCapabilities([]);
        setCapabilitySummary({});
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!institutionId) {
      setMode("create");
      setInstitutionName("");
      setInstitutionType("");
      setCapabilities([]);
      setCapabilitySummary({});
      return;
    }

    setMode("manage");

    setInstitutionName(
      workspace?.name || "Institution workspace",
    );

    void loadCapabilities(institutionId);
  }, [
    institutionId,
    workspace?.name,
    loadCapabilities,
  ]);

  const filteredCapabilities = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return capabilities;

    return capabilities.filter((capability) =>
      [
        capability.name,
        capability.description || "",
        capability.owner || "",
        capability.status,
        capability.experience || "",
      ].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [capabilities, search]);

  const availableCount =
    capabilitySummary.available ??
    capabilities.filter(
      (item) => item.status === "available",
    ).length;

  const integratedCount =
    capabilitySummary.integrated ??
    capabilities.filter(
      (item) => item.status === "integrated",
    ).length;

  const plannedCount =
    capabilitySummary.planned ??
    capabilities.filter(
      (item) => item.status === "planned",
    ).length;

  async function handleCreateInstitution(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!form.name.trim()) {
      setError("Please enter your institution name.");
      return;
    }

    if (!form.country.trim()) {
      setError("Please enter your institution's country.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response =
        await apiRequest<RegistrationResponse>(
          "/v1/institutions/register",
          {
            method: "POST",
            body: JSON.stringify({
              name: form.name.trim(),
              institution_type: form.institution_type,
              country: form.country.trim(),
              state: form.state.trim() || null,
              city: form.city.trim() || null,
              address: form.address.trim() || null,
              email: form.email.trim() || null,
              phone: form.phone.trim() || null,
              website: form.website.trim() || null,
              timezone: form.timezone.trim() || "Africa/Lagos",
            }),
          },
        );

      if (!response || response.success !== true) {
        throw new Error(
          response?.error?.message ||
            response?.message ||
            "Institution registration failed.",
        );
      }

      const institution =
        response.data?.institution;

      const newInstitutionId =
        response.data?.institution_id ||
        institution?.id;

      if (!newInstitutionId) {
        throw new Error(
          "The institution was registered, but the API did not return its institution ID.",
        );
      }

      const newInstitutionName =
        institution?.name || form.name.trim();

      const assignedRole =
        response.data?.role || "institution_admin";

      /*
       * Keep the existing application workspace aligned
       * with the canonical institution created by the API.
       */
      window.sessionStorage.setItem(
        "acadence-selected-institution",
        newInstitutionId,
      );

      window.sessionStorage.setItem(
        "acadence-selected-role",
        assignedRole,
      );

      window.sessionStorage.setItem(
        "acadence-selected-institution-name",
        newInstitutionName,
      );

      /*
       * NEST uses the same institution workspace identity
       * as Academics. It does not create a separate NEST ID.
       */
      selectWorkspace({
        kind: "institution",
        id: newInstitutionId,
        name: newInstitutionName,
        role: assignedRole,
        institutionId: newInstitutionId,
      });

      setInstitutionName(newInstitutionName);

      setInstitutionType(
        institution?.institution_type ||
          form.institution_type,
      );

      setForm({ ...EMPTY_FORM });
      setShowCreateForm(false);
      setMode("manage");
      setSection("overview");

      setNotice(
        "Your institution has been registered. Its shared institutional workspace is now ready for NEST configuration.",
      );

      await loadCapabilities(newInstitutionId);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function updateForm<K extends keyof InstitutionForm>(
    key: K,
    value: InstitutionForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  function openCreateForm() {
    setError("");
    setNotice("");
    setShowCreateForm(true);
  }

  function closeCreateForm() {
    if (saving) return;

    setShowCreateForm(false);
    setError("");
  }

  const sectionTitles: Record<NestSection, string> = {
    overview: "Virtual school overview",
    campus: "Virtual campus",
    "academic-life": "Academic life",
    international: "International student hub",
    success: "Student success centre",
    operations: "Institutional command centre",
  };

  const sectionExperience: Record<
    NestSection,
    string
  > = {
    overview: "",
    campus: "campus",
    "academic-life": "academic-life",
    international: "international",
    success: "success",
    operations: "operations",
  };

  const visibleExperiences =
    EXPERIENCES.filter(
      (experience) =>
        !sectionExperience[section] ||
        experience.id === sectionExperience[section],
    );

  return (
    <main className="nest-page">
      <header className="nest-header">
        <div className="nest-brand">
          <span className="nest-brand-mark">
            <GraduationCap size={23} />
          </span>

          <span className="nest-brand-copy">
            <strong>ARQLIQUE</strong>
            <small>NEST</small>
          </span>
        </div>

        <div className="nest-header-actions">
          {institutionId && (
            <span className="nest-workspace-indicator">
              <ShieldCheck size={15} />
              Institution workspace
            </span>
          )}

          <span className="nest-product-label">
            VIRTUAL SCHOOL EXPERIENCE
          </span>
        </div>
      </header>

      <div className="nest-layout">
        <aside className="nest-sidebar">
          <div className="nest-sidebar-heading">
            <span>YOUR VIRTUAL SCHOOL</span>
          </div>

          <nav
            className="nest-navigation"
            aria-label="NEST navigation"
          >
            <NestNavButton
              active={section === "overview"}
              icon={<LayoutDashboard size={18} />}
              label="Overview"
              onClick={() => setSection("overview")}
            />

            <NestNavButton
              active={section === "campus"}
              icon={<Globe2 size={18} />}
              label="Virtual Campus"
              onClick={() => setSection("campus")}
            />

            <NestNavButton
              active={section === "academic-life"}
              icon={<CalendarDays size={18} />}
              label="Academic Life"
              onClick={() =>
                setSection("academic-life")
              }
            />

            <NestNavButton
              active={section === "international"}
              icon={<Users size={18} />}
              label="International Hub"
              onClick={() =>
                setSection("international")
              }
            />

            <NestNavButton
              active={section === "success"}
              icon={<GraduationCap size={18} />}
              label="Student Success"
              onClick={() => setSection("success")}
            />

            <NestNavButton
              active={section === "operations"}
              icon={<Network size={18} />}
              label="Institutional Operations"
              onClick={() =>
                setSection("operations")
              }
            />
          </nav>

          <div className="nest-sidebar-spacer" />

          <div className="nest-security-card">
            <ShieldCheck size={18} />

            <span>
              <strong>Shared institutional identity</strong>
              <small>Institution-scoped access</small>
            </span>
          </div>
        </aside>

        <section className="nest-main">
          <div className="nest-topbar">
            <div>
              <span className="nest-breadcrumb">
                ARQLIQUE
                <ChevronRight size={13} />
                NEST
                <ChevronRight size={13} />
                <strong>{sectionTitles[section]}</strong>
              </span>

              <h1>
                {institutionId
                  ? institutionName
                  : "Create your virtual school"}
              </h1>
            </div>

            {institutionId && (
              <button
                type="button"
                className="nest-button nest-button-secondary"
                onClick={() =>
                  void loadCapabilities(institutionId)
                }
                disabled={loading}
              >
                <RefreshCw size={15} />
                Refresh
              </button>
            )}
          </div>

          <div className="nest-content">
            {error && (
              <div
                className="nest-alert nest-alert-error"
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
                className="nest-alert nest-alert-success"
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

            {!institutionId ? (
              <section className="nest-onboarding">
                <div className="nest-onboarding-hero">
                  <div>
                    <span className="nest-eyebrow">
                      <Globe2 size={14} />
                      A SCHOOL WITHOUT DISTANCE
                    </span>

                    <h2>
                      Bring your institution into a connected
                      virtual campus.
                    </h2>

                    <p>
                      Give international, remote and flexible
                      students a complete institutional
                      experience without requiring them to
                      attend your physical campus.
                    </p>

                    <button
                      type="button"
                      className="nest-button nest-button-primary"
                      onClick={openCreateForm}
                    >
                      <Plus size={17} />
                      Create your virtual school
                      <ArrowRight size={16} />
                    </button>
                  </div>

                  <div className="nest-onboarding-art">
                    <Building2 size={76} strokeWidth={1.1} />
                    <span>
                      <Globe2 size={24} />
                    </span>
                  </div>
                </div>

                <div className="nest-onboarding-options">
                  <article className="nest-onboarding-card">
                    <span className="nest-card-icon">
                      <Plus size={20} />
                    </span>

                    <div>
                      <h3>Create your virtual school</h3>
                      <p>
                        Register your institution directly
                        through NEST. You do not need to
                        configure Academics first.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={openCreateForm}
                    >
                      Get started
                      <ArrowRight size={15} />
                    </button>
                  </article>

                  <article className="nest-onboarding-card">
                    <span className="nest-card-icon">
                      <Building2 size={20} />
                    </span>

                    <div>
                      <h3>Already have an institution?</h3>
                      <p>
                        Use your existing institutional
                        workspace when it is available in
                        your ARQLIQUE workspace selector.
                      </p>
                    </div>

                    <span className="nest-card-footnote">
                      Existing workspace connection
                    </span>
                  </article>
                </div>

                <div className="nest-onboarding-note">
                  <ShieldCheck size={19} />

                  <div>
                    <strong>One institution. One identity.</strong>

                    <p>
                      NEST uses the shared institutional
                      registration service. Your institution
                      identity and administrator membership
                      are not duplicated between NEST and
                      Academics.
                    </p>
                  </div>
                </div>
              </section>
            ) : (
              <>
                {section === "overview" && (
                  <>
                    <section className="nest-welcome-banner">
                      <div>
                        <span className="nest-eyebrow">
                          <Globe2 size={14} />
                          YOUR CONNECTED VIRTUAL SCHOOL
                        </span>

                        <h2>
                          Your institution, beyond the physical
                          campus.
                        </h2>

                        <p>
                          Create a richer school experience
                          for international, remote and
                          flexible students through one
                          connected institutional workspace.
                        </p>
                      </div>

                      <div className="nest-welcome-art">
                        <GraduationCap
                          size={64}
                          strokeWidth={1.1}
                        />
                      </div>
                    </section>

                    <div className="nest-section-heading">
                      <div>
                        <span className="nest-eyebrow">
                          VIRTUAL SCHOOL AT A GLANCE
                        </span>

                        <h2>Institutional experience</h2>

                        <p>
                          Review NEST capabilities and
                          connected services for your school.
                        </p>
                      </div>
                    </div>

                    <section className="nest-stats-grid">
                      <NestStatCard
                        icon={<CheckCircle2 size={19} />}
                        label="Available capabilities"
                        value={String(availableCount)}
                        detail="Available in the current API registry"
                      />

                      <NestStatCard
                        icon={<Network size={19} />}
                        label="Connected services"
                        value={String(integratedCount)}
                        detail="Shared product capabilities"
                      />

                      <NestStatCard
                        icon={<Clock3 size={19} />}
                        label="Planned capabilities"
                        value={String(plannedCount)}
                        detail="Future NEST functionality"
                      />

                      <NestStatCard
                        icon={<Building2 size={19} />}
                        label="Institution"
                        value="Connected"
                        detail="Shared institutional workspace"
                      />
                    </section>

                    <div className="nest-section-heading">
                      <div>
                        <span className="nest-eyebrow">
                          FIVE CONNECTED EXPERIENCES
                        </span>

                        <h2>Explore your virtual school</h2>

                        <p>
                          NEST brings institutional
                          administration and virtual student
                          experiences together.
                        </p>
                      </div>
                    </div>

                    <section className="nest-experience-grid">
                      {EXPERIENCES.map((experience) => (
                        <ExperienceCard
                          key={experience.id}
                          experience={experience}
                          onClick={() =>
                            setSection(
                              experience.id as NestSection,
                            )
                          }
                        />
                      ))}
                    </section>
                  </>
                )}

                {section !== "overview" && (
                  <section className="nest-experience-section">
                    <div className="nest-section-heading">
                      <div>
                        <span className="nest-eyebrow">
                          NEST EXPERIENCE
                        </span>

                        <h2>{sectionTitles[section]}</h2>

                        <p>
                          Explore the capabilities and
                          connected services belonging to
                          this part of your virtual school.
                        </p>
                      </div>
                    </div>

                    {visibleExperiences.map((experience) => (
                      <ExperienceCard
                        key={experience.id}
                        experience={experience}
                        onClick={() =>
                          setSection("overview")
                        }
                      />
                    ))}
                  </section>
                )}

                <section className="nest-capabilities-panel">
                  <div className="nest-section-heading">
                    <div>
                      <span className="nest-eyebrow">
                        NEST API REGISTRY
                      </span>

                      <h2>Institution capabilities</h2>

                      <p>
                        Capability availability is reported
                        by the NEST API. Planned services are
                        not presented as implemented features.
                      </p>
                    </div>
                  </div>

                  <label className="nest-search">
                    <Search size={16} />

                    <input
                      type="search"
                      value={search}
                      onChange={(event) =>
                        setSearch(event.target.value)
                      }
                      placeholder="Search capabilities..."
                    />
                  </label>

                  {loading ? (
                    <div className="nest-loading">
                      <span className="nest-spinner" />
                      <p>Loading institution capabilities...</p>
                    </div>
                  ) : filteredCapabilities.length === 0 ? (
                    <div className="nest-empty">
                      <Network size={27} />

                      <strong>
                        {capabilities.length === 0
                          ? "No capability records returned"
                          : "No matching capabilities"}
                      </strong>

                      <p>
                        {capabilities.length === 0
                          ? "The NEST API did not return capability records for this institution. Check the API response and institution permissions."
                          : "Try a different search term."}
                      </p>
                    </div>
                  ) : (
                    <div className="nest-capability-list">
                      {filteredCapabilities.map(
                        (capability) => (
                          <article
                            className="nest-capability-row"
                            key={capability.key}
                          >
                            <span className="nest-capability-icon">
                              <Network size={18} />
                            </span>

                            <div className="nest-capability-copy">
                              <strong>
                                {capability.name}
                              </strong>

                              <p>
                                {capability.description ||
                                  "Institutional capability."}
                              </p>

                              <small>
                                Owner:{" "}
                                {capability.owner || "NEST"}
                              </small>
                            </div>

                            <span
                              className={`nest-capability-status status-${capability.status}`}
                            >
                              {statusLabel(capability.status)}
                            </span>
                          </article>
                        ),
                      )}
                    </div>
                  )}
                </section>

                <div className="nest-integration-note">
                  <Network size={20} />

                  <div>
                    <strong>
                      Powered by the ACADENCE Integration Platform
                    </strong>

                    <p>
                      NEST shares institutional identity and
                      academic configuration with Academics.
                      Learning, assessment, payments,
                      communications and credentials remain
                      owned by their respective ARQLIQUE
                      services.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {showCreateForm && (
        <div
          className="nest-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !saving
            ) {
              closeCreateForm();
            }
          }}
        >
          <section
            className="nest-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nest-create-title"
          >
            <header className="nest-modal-header">
              <div>
                <span className="nest-eyebrow">
                  CREATE YOUR VIRTUAL SCHOOL
                </span>

                <h2 id="nest-create-title">
                  Register your institution
                </h2>

                <p>
                  Start with your official institutional
                  identity. You can configure the virtual
                  campus experience after registration.
                </p>
              </div>

              <button
                type="button"
                onClick={closeCreateForm}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={19} />
              </button>
            </header>

            <form onSubmit={handleCreateInstitution}>
              <div className="nest-form-grid">
                <label className="nest-form-full">
                  Institution name

                  <input
                    required
                    maxLength={200}
                    value={form.name}
                    placeholder="Enter your official institution name"
                    onChange={(event) =>
                      updateForm("name", event.target.value)
                    }
                  />
                </label>

                <label>
                  Institution type

                  <select
                    required
                    value={form.institution_type}
                    onChange={(event) =>
                      updateForm(
                        "institution_type",
                        event.target.value as InstitutionType,
                      )
                    }
                  >
                    <option value="university">
                      University
                    </option>

                    <option value="polytechnic">
                      Polytechnic
                    </option>

                    <option value="college">
                      College
                    </option>

                    <option value="secondary_school">
                      Secondary school
                    </option>

                    <option value="primary_school">
                      Primary school
                    </option>

                    <option value="training_center">
                      Training centre
                    </option>
                  </select>
                </label>

                <label>
                  Country

                  <input
                    required
                    maxLength={100}
                    value={form.country}
                    placeholder="Country"
                    onChange={(event) =>
                      updateForm("country", event.target.value)
                    }
                  />
                </label>

                <label>
                  State / Province

                  <input
                    value={form.state}
                    placeholder="State or province"
                    onChange={(event) =>
                      updateForm("state", event.target.value)
                    }
                  />
                </label>

                <label>
                  City

                  <input
                    value={form.city}
                    placeholder="City"
                    onChange={(event) =>
                      updateForm("city", event.target.value)
                    }
                  />
                </label>

                <label className="nest-form-full">
                  Institution address

                  <input
                    value={form.address}
                    placeholder="Official address (optional)"
                    onChange={(event) =>
                      updateForm("address", event.target.value)
                    }
                  />
                </label>

                <label>
                  Official email

                  <input
                    type="email"
                    value={form.email}
                    placeholder="institution@example.com"
                    onChange={(event) =>
                      updateForm("email", event.target.value)
                    }
                  />
                </label>

                <label>
                  Phone number

                  <input
                    type="tel"
                    value={form.phone}
                    placeholder="Institution phone"
                    onChange={(event) =>
                      updateForm("phone", event.target.value)
                    }
                  />
                </label>

                <label className="nest-form-full">
                  Existing institution website

                  <input
                    type="url"
                    value={form.website}
                    placeholder="https://www.example.edu"
                    onChange={(event) =>
                      updateForm("website", event.target.value)
                    }
                  />

                  <small>
                    Your existing website can remain in place.
                    NEST provides the virtual-school experience.
                  </small>
                </label>

                <label className="nest-form-full">
                  Time zone

                  <input
                    value={form.timezone}
                    placeholder="Africa/Lagos"
                    onChange={(event) =>
                      updateForm("timezone", event.target.value)
                    }
                  />
                </label>
              </div>

              <div className="nest-registration-note">
                <ShieldCheck size={17} />

                <span>
                  Registration creates your shared ARQLIQUE
                  institutional identity and assigns the
                  registering account the institution
                  administrator role.
                </span>
              </div>

              <footer className="nest-modal-footer">
                <button
                  type="button"
                  className="nest-button nest-button-secondary"
                  onClick={closeCreateForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="nest-button nest-button-primary"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <RefreshCw
                        size={16}
                        className="nest-spinning"
                      />
                      Registering...
                    </>
                  ) : (
                    <>
                      Create virtual school
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

function NestNavButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`nest-nav-link ${active ? "active" : ""}`}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
    >
      {icon}
      <span>{label}</span>
      <ChevronRight size={14} />
    </button>
  );
}

function NestStatCard({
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
    <article className="nest-stat-card">
      <span className="nest-stat-icon">{icon}</span>
      <span className="nest-stat-label">{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function ExperienceCard({
  experience,
  onClick,
}: {
  experience: {
    id: string;
    number: string;
    icon: ReactNode;
    title: string;
    description: string;
  };
  onClick: () => void;
}) {
  return (
    <article className="nest-experience-card">
      <div className="nest-experience-card-top">
        <span className="nest-experience-icon">
          {experience.icon}
        </span>

        <span className="nest-experience-number">
          {experience.number}
        </span>
      </div>

      <h3>{experience.title}</h3>

      <p>{experience.description}</p>

      <button type="button" onClick={onClick}>
        Explore experience
        <ArrowRight size={15} />
      </button>
    </article>
  );
}