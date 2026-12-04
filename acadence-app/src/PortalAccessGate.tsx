import { useEffect, useState, type FormEvent } from "react";

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  GraduationCap,
  LoaderCircle,
  ShieldCheck,
  
} from "lucide-react";

import {
  getPortalMemberships,
  type PortalMembership,
} from "./lib/portalAccess";

import { apiRequest } from "./lib/api/client";
import { supabase } from "./lib/supabase";
import { signOut } from "./lib/auth";

import { useWorkspace } from "./contexts/WorkspaceContext";
import PortalWorkspace from "./PortalWorkspace";

const ROLE_LABELS: Record<string, string> = {
  institution_admin: "Administrator",
  teacher: "Teacher",
  student: "Student",
  parent: "Parent",
};

type InstitutionType =
  | "university"
  | "polytechnic"
  | "college"
  | "secondary_school"
  | "primary_school"
  | "training_center";

interface RegistrationForm {
  name: string;
  institution_type: InstitutionType | "";
  country: string;
  state: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  timezone: string;
}

interface RegisteredInstitution {
  id: string;
  name: string;
  logo_url?: string | null;
}

interface RegistrationResponse {
  success: boolean;
  message?: string;
  error?: {
    message?: string;
  };
  data?: {
    institution_id?: string;
    role?: string;
    institution?: {
      id: string;
      name: string;
      logo_url?: string | null;
    };
  };
}

const INITIAL_FORM: RegistrationForm = {
  name: "",
  institution_type: "",
  country: "",
  state: "",
  city: "",
  address: "",
  email: "",
  phone: "",
  website: "",
  timezone: "Africa/Lagos",
};

const LOGO_BUCKET = "institution-logos";

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error
  ) {
    return String(error.message);
  }

  return "An unexpected error occurred.";
}

export default function PortalAccessGate() {
  const { selectWorkspace } = useWorkspace();

  const [memberships, setMemberships] =
    useState<PortalMembership[]>([]);

  const [selectedIndex, setSelectedIndex] = useState(0);

  const [activeMembership, setActiveMembership] =
    useState<PortalMembership | null>(null);

  const [createdInstitution, setCreatedInstitution] =
    useState<RegisteredInstitution | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const [logoWarning, setLogoWarning] = useState("");

  const [registering, setRegistering] = useState(false);

  const [screen, setScreen] = useState<
    "access" | "create-institution"
  >("access");

  const [form, setForm] =
    useState<RegistrationForm>(INITIAL_FORM);

  const [logoFile, setLogoFile] = useState<File | null>(null);

  const [verificationMessage, setVerificationMessage] =
    useState("");

  const [institutionIdentifier, setInstitutionIdentifier] =
    useState("");

  const [credential, setCredential] = useState("");

  const [verificationMethod, setVerificationMethod] =
    useState<
      | "student_staff_id"
      | "institution_identifier"
      | "verification_code"
    >("student_staff_id");

  useEffect(() => {
    let active = true;

    async function loadMemberships() {
      try {
        const result = await getPortalMemberships();

        if (!active) return;

        setMemberships(result);
        setSelectedIndex(0);
      } catch (err) {
        if (!active) return;

        setError(getErrorMessage(err));
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadMemberships();

    return () => {
      active = false;
    };
  }, []);

  async function handleSignOut() {
    try {
      await signOut();

      window.location.assign("/");
    } catch {
      setError("Unable to sign out. Please try again.");
    }
  }

  function updateField<K extends keyof RegistrationForm>(
    field: K,
    value: RegistrationForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function openMembership(membership: PortalMembership) {
    const institutionId = membership.institutionId;

    // A platform-level institution administrator can
    // establish a new institution.
    if (
      membership.role === "institution_admin" &&
      !institutionId
    ) {
      setScreen("create-institution");
      return;
    }

    if (!institutionId) {
      setError(
        "This membership does not have an assigned institution.",
      );
      return;
    }

    window.sessionStorage.setItem(
      "acadence-selected-institution",
      institutionId,
    );

    window.sessionStorage.setItem(
      "acadence-selected-role",
      membership.role,
    );

    selectWorkspace({
      kind: "institution",
      id: institutionId,
      name: "Institution workspace",
      role: membership.role,
    });

    setActiveMembership(membership);
    setError("");
  }

  async function uploadInstitutionLogo(
    institutionId: string,
    file: File,
  ) {
    const extensions: Record<string, string> = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    };

    const extension = extensions[file.type];

    if (!extension) {
      throw new Error(
        "Only PNG, JPEG and WebP logos are supported.",
      );
    }

    const filename =
      `${crypto.randomUUID()}.${extension}`;

    const path = `${institutionId}/${filename}`;

    const { error: uploadError } = await supabase
      .storage
      .from(LOGO_BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      throw uploadError;
    }

    await apiRequest(
      `/v1/institutions/${institutionId}/logo`,
      {
        method: "PATCH",
        body: JSON.stringify({
          logo_path: path,
        }),
      },
    );
  }

  async function handleCreateInstitution(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (registering) return;

    if (
      !form.name.trim() ||
      !form.country.trim() ||
      !form.institution_type
    ) {
      setError(
        "Institution name, country and institution type are required.",
      );
      return;
    }

    if (logoFile && logoFile.size > 5 * 1024 * 1024) {
      setError("The institution logo must not exceed 5 MB.");
      return;
    }

    setRegistering(true);
    setError("");
    setLogoWarning("");

    try {
      // Create the institution and assign its first administrator.
      const result =
        await apiRequest<RegistrationResponse>(
          "/v1/institutions/register",
          {
            method: "POST",
            body: JSON.stringify({
              ...form,
              name: form.name.trim(),
              country: form.country.trim(),
            }),
          },
        );

      if (!result.success || !result.data) {
        throw new Error(
          result.error?.message ??
            "Institution registration failed.",
        );
      }

      const institutionId =
        result.data.institution_id ??
        result.data.institution?.id;

      const institutionName =
        result.data.institution?.name ??
        form.name.trim();

      if (!institutionId) {
        throw new Error(
          "Registration succeeded but no institution ID was returned. Contact support before retrying.",
        );
      }

      // Save the newly created institution as the active workspace.
      selectWorkspace({
        kind: "institution",
        id: institutionId,
        name: institutionName,
        role: "institution_admin",
      });

      // Maintain compatibility with existing portal components.
      window.sessionStorage.setItem(
        "acadence-selected-institution",
        institutionId,
      );

      window.sessionStorage.setItem(
        "acadence-selected-role",
        "institution_admin",
      );

      // Immediately transition into the institution workspace.
      setCreatedInstitution({
        id: institutionId,
        name: institutionName,
      });

      // Logo upload is a separate operation. Failure must not
      // undo a successfully registered institution.
      if (logoFile) {
        try {
          await uploadInstitutionLogo(
            institutionId,
            logoFile,
          );
        } catch (logoError) {
          console.error(
            "Institution created, but logo upload failed:",
            logoError,
          );

          setLogoWarning(
            "Your institution was created successfully, but its logo could not be uploaded. You can configure branding later.",
          );
        }
      }
    } catch (registrationError) {
      console.error(
        "Institution registration failed:",
        registrationError,
      );

      setError(getErrorMessage(registrationError));
    } finally {
      setRegistering(false);
    }
  }

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setVerificationMessage(
      "Institutional joining must be completed through the verified invitation or onboarding service. No access has been granted.",
    );
  }

  // Loading state.
  if (loading) {
    return (
      <main className="portal-access-screen">
        <div className="portal-access-card">
          <LoaderCircle
            className="portal-access-spinner"
            size={34}
            aria-label="Loading"
          />

          <h1>Preparing your workspace</h1>

          <p>
            Checking your institutional memberships...
          </p>
        </div>
      </main>
    );
  }

  // Newly registered administrator.
  // This bypasses the old browser-only verification placeholder.
  if (createdInstitution) {
    return (
      <>
        {logoWarning && (
          <div
            className="portal-access-card"
            role="status"
          >
            <ShieldCheck size={22} />
            <p>{logoWarning}</p>
          </div>
        )}

        <PortalWorkspace
          role="institution_admin"
          institutionId={createdInstitution.id}
          institutionName={createdInstitution.name}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  // Existing membership selected.
  if (activeMembership && activeMembership.institutionId) {
    return (
      <PortalWorkspace
        role={activeMembership.role}
        institutionId={activeMembership.institutionId}
        institutionName="My Institution"
        onSignOut={handleSignOut}
      />
    );
  }

  // Error state.
  if (error && !screen) {
    return (
      <main className="portal-access-screen">
        <div className="portal-access-card">
          <ShieldCheck size={38} />

          <h1>Unable to load your workspace</h1>

          <p>{error}</p>

          <button
            type="button"
            className="portal-access-primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  // Institution registration.
  if (screen === "create-institution") {
    return (
      <main className="portal-access-screen">
        <div className="portal-access-card portal-access-wide">

          <div className="portal-access-brand">
            <Building2 size={32} />
            <span>ARQLIQUE ACADEMICS</span>
          </div>

          <span className="portal-access-eyebrow">
            INSTITUTION ONBOARDING
          </span>

          <h1>Register your institution</h1>

          <p>
            Establish your institution's ARQLIQUE workspace.
            You will automatically receive the initial
            institution administrator role.
          </p>

          {error && (
            <div
              className="portal-join-notice"
              role="alert"
            >
              <ShieldCheck size={18} />
              <span>{error}</span>
            </div>
          )}

          <form
            className="portal-join-form"
            onSubmit={(event) =>
              void handleCreateInstitution(event)
            }
          >

            <div className="portal-join-field">
              <label htmlFor="institution-name">
                Institution name *
              </label>

              <input
                id="institution-name"
                className="portal-verification-input"
                value={form.name}
                onChange={(event) =>
                  updateField("name", event.target.value)
                }
                placeholder="Enter institution name"
                required
                maxLength={200}
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-type">
                Institution type *
              </label>

              <select
                id="institution-type"
                className="portal-verification-input"
                value={form.institution_type}
                onChange={(event) =>
                  updateField(
                    "institution_type",
                    event.target.value as InstitutionType,
                  )
                }
                required
                disabled={registering}
              >
                <option value="">Select institution type</option>
                <option value="university">University</option>
                <option value="polytechnic">Polytechnic</option>
                <option value="college">College</option>
                <option value="secondary_school">
                  Secondary School
                </option>
                <option value="primary_school">
                  Primary School
                </option>
                <option value="training_center">
                  Training Centre
                </option>
              </select>
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-country">
                Country *
              </label>

              <input
                id="institution-country"
                className="portal-verification-input"
                value={form.country}
                onChange={(event) =>
                  updateField("country", event.target.value)
                }
                placeholder="Country"
                required
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-state">
                State or province
              </label>

              <input
                id="institution-state"
                className="portal-verification-input"
                value={form.state}
                onChange={(event) =>
                  updateField("state", event.target.value)
                }
                placeholder="State or province"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-city">
                City
              </label>

              <input
                id="institution-city"
                className="portal-verification-input"
                value={form.city}
                onChange={(event) =>
                  updateField("city", event.target.value)
                }
                placeholder="City"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-address">
                Address
              </label>

              <input
                id="institution-address"
                className="portal-verification-input"
                value={form.address}
                onChange={(event) =>
                  updateField("address", event.target.value)
                }
                placeholder="Institution address"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-email">
                Official email
              </label>

              <input
                id="institution-email"
                type="email"
                className="portal-verification-input"
                value={form.email}
                onChange={(event) =>
                  updateField("email", event.target.value)
                }
                placeholder="admin@example.com"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-phone">
                Phone number
              </label>

              <input
                id="institution-phone"
                type="tel"
                className="portal-verification-input"
                value={form.phone}
                onChange={(event) =>
                  updateField("phone", event.target.value)
                }
                placeholder="Institution phone"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-website">
                Website
              </label>

              <input
                id="institution-website"
                type="url"
                className="portal-verification-input"
                value={form.website}
                onChange={(event) =>
                  updateField("website", event.target.value)
                }
                placeholder="https://example.com"
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-timezone">
                Timezone
              </label>

              <input
                id="institution-timezone"
                className="portal-verification-input"
                value={form.timezone}
                onChange={(event) =>
                  updateField("timezone", event.target.value)
                }
                disabled={registering}
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="institution-logo">
                Institution logo
              </label>

              <input
                id="institution-logo"
                className="portal-verification-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={registering}
                onChange={(event) => {
                  const file =
                    event.target.files?.[0] ?? null;

                  if (file && file.size > 5 * 1024 * 1024) {
                    setError("Logo must not exceed 5 MB.");
                    event.target.value = "";
                    setLogoFile(null);
                    return;
                  }

                  setError("");
                  setLogoFile(file);
                }}
              />

              {logoFile && (
                <span>
                  Selected: {logoFile.name}
                </span>
              )}

              <small>
                PNG, JPEG or WebP. Maximum size: 5 MB.
              </small>
            </div>

            <button
              type="submit"
              className="portal-access-primary portal-join-submit"
              disabled={registering}
            >
              {registering ? (
                <>
                  <LoaderCircle
                    className="portal-access-spinner"
                    size={18}
                  />
                  Creating institution...
                </>
              ) : (
                <>
                  Create institution
                  <ArrowRight size={18} />
                </>
              )}
            </button>

          </form>

          <button
            type="button"
            className="portal-access-secondary"
            disabled={registering}
            onClick={() => {
              setError("");
              setScreen("access");
            }}
          >
            Back
          </button>

          <div className="portal-join-footer">
            <ShieldCheck size={17} />

            <span>
              Institution administrator access is assigned
              by the authenticated registration service.
            </span>
          </div>
        </div>
      </main>
    );
  }

  // No existing institutional memberships.
  if (memberships.length === 0) {
    return (
      <main className="portal-access-screen portal-join-screen">
        <div className="portal-access-card portal-access-wide portal-join-card">

          <div className="portal-access-brand">
            <GraduationCap size={32} />
            <span>ARQLIQUE</span>
          </div>

          <div className="portal-join-icon">
            <Building2 size={30} />
          </div>

          <span className="portal-access-eyebrow">
            INSTITUTIONAL ACCESS
          </span>

          <h1>Welcome to your portal</h1>

          <p className="portal-join-description">
            Create an institution workspace or join an
            institution that has invited you.
          </p>

          <button
            type="button"
            className="portal-access-primary"
            onClick={() => {
              setError("");
              setScreen("create-institution");
            }}
          >
            <Building2 size={18} />
            Create an institution
            <ArrowRight size={18} />
          </button>

          <div className="portal-join-divider">
            <span>OR JOIN AN EXISTING INSTITUTION</span>
          </div>

          <form
            className="portal-join-form"
            onSubmit={handleJoinSubmit}
          >
            <div className="portal-join-field">
              <label htmlFor="portal-institution">
                Institution name or ID
              </label>

              <input
                id="portal-institution"
                className="portal-verification-input"
                value={institutionIdentifier}
                onChange={(event) => {
                  setInstitutionIdentifier(event.target.value);
                  setVerificationMessage("");
                }}
                placeholder="Enter your institution"
                required
              />
            </div>

            <div className="portal-join-field">
              <label htmlFor="portal-credential">
                Institution-issued credential
              </label>

              <input
                id="portal-credential"
                className="portal-verification-input"
                value={credential}
                onChange={(event) => {
                  setCredential(event.target.value);
                  setVerificationMessage("");
                }}
                placeholder="Enter your invitation or ID"
                required
              />
            </div>

            {verificationMessage && (
              <div className="portal-join-notice" role="status">
                <ShieldCheck size={18} />
                <span>{verificationMessage}</span>
              </div>
            )}

            <button
              type="submit"
              className="portal-access-secondary"
              disabled={
                !institutionIdentifier.trim() ||
                !credential.trim()
              }
            >
              Verify and join
              <ArrowRight size={18} />
            </button>
          </form>

          <button
            type="button"
            className="portal-access-secondary"
            onClick={() => void handleSignOut()}
          >
            Sign out
          </button>
        </div>
      </main>
    );
  }

  // Existing memberships.
  const selectedMembership =
    memberships[selectedIndex] ?? null;

  return (
    <main className="portal-access-screen">
      <div className="portal-access-card portal-access-wide">

        <div className="portal-access-brand">
          <GraduationCap size={30} />
          <span>ARQLIQUE</span>
        </div>

        <span className="portal-access-eyebrow">
          PERSONALIZED WORKSPACE
        </span>

        <h1>Where would you like to work?</h1>

        <p>
          Select an institution to enter its authorised portal.
        </p>

        {error && (
          <div className="portal-join-notice" role="alert">
            <ShieldCheck size={18} />
            <span>{error}</span>
          </div>
        )}

        <div className="portal-membership-list">
          {memberships.map((membership, index) => (
            <button
              type="button"
              key={`${membership.institutionId ?? "platform"}-${membership.role}-${index}`}
              className={
                selectedIndex === index
                  ? "portal-membership-option portal-membership-selected"
                  : "portal-membership-option"
              }
              aria-pressed={selectedIndex === index}
              onClick={() => setSelectedIndex(index)}
            >
              <span className="portal-membership-icon">
                <Building2 size={22} />
              </span>

              <span className="portal-membership-text">
                <strong>
                  {membership.institutionId
                    ? "Institution workspace"
                    : "Institution setup"}
                </strong>

                <span>
                  {ROLE_LABELS[membership.role] ??
                    membership.role}
                </span>
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="portal-access-primary"
          disabled={!selectedMembership}
          onClick={() => {
            if (selectedMembership) {
              openMembership(selectedMembership);
            }
          }}
        >
          Continue
          <ArrowRight size={18} />
        </button>

        <button
          type="button"
          className="portal-access-secondary"
          onClick={() => {
            setError("");
            setScreen("create-institution");
          }}
        >
          Create another institution
        </button>

        <button
          type="button"
          className="portal-access-secondary"
          onClick={() => void handleSignOut()}
        >
          Sign out
        </button>
      </div>
    </main>
  );
}