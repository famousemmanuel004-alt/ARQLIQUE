import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Globe2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Camera,
  KeyRound,
  AlertCircle,
  LoaderCircle,
  MapPin,
  Mail,
  Phone,
  Globe,
} from "lucide-react";
import { useWorkspace } from "../contexts/WorkspaceContext";
import { apiRequest } from "../lib/api/client";
import "./institution-gateway.css";

type GatewayMode = "create" | "join" | "scan" | null;

interface InstitutionGatewayPageProps {
  onCreateInstitution?: () => void;
  onJoinInstitution?: (code: string) => Promise<void> | void;
  onInstitutionSelected?: () => void;
}

interface InstitutionRegistrationForm {
  name: string;
  institution_type: string;
  country: string;
  state: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  timezone: string;
}

const INITIAL_INSTITUTION_FORM: InstitutionRegistrationForm = {
  name: "",
  institution_type: "secondary_school",
  country: "Nigeria",
  state: "",
  city: "",
  address: "",
  email: "",
  phone: "",
  website: "",
  timezone: "Africa/Lagos",
};

const INSTITUTION_TYPES = [
  { value: "university", label: "University" },
  { value: "polytechnic", label: "Polytechnic" },
  { value: "college", label: "College" },
  { value: "secondary_school", label: "Secondary School" },
  { value: "primary_school", label: "Primary School" },
  { value: "training_center", label: "Training Centre" },
];

export default function InstitutionGatewayPage({
  onJoinInstitution,
  onInstitutionSelected,
}: InstitutionGatewayPageProps) {
  const { workspace, selectWorkspace } = useWorkspace();

  const [mode, setMode] = useState<GatewayMode>(null);
  const [institutionCode, setInstitutionCode] = useState("");
  const [registrationForm, setRegistrationForm] =
    useState<InstitutionRegistrationForm>(
      INITIAL_INSTITUTION_FORM,
    );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isInstitutionSelected =
    workspace.kind === "institution" &&
    Boolean(workspace.institutionId || workspace.id);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function updateRegistrationField(
    field: keyof InstitutionRegistrationForm,
    value: string,
  ) {
    setRegistrationForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function findInstitutionId(value: unknown): string | null {
    if (!value || typeof value !== "object") {
      return null;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        const result = findInstitutionId(item);
        if (result) return result;
      }

      return null;
    }

    const record = value as Record<string, unknown>;

    const possibleKeys = [
      "institution_id",
      "institutionId",
      "id",
    ];

    for (const key of possibleKeys) {
      const candidate = record[key];

      if (
        typeof candidate === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          candidate,
        )
      ) {
        return candidate;
      }
    }

    const nestedKeys = [
      "institution",
      "data",
      "result",
      "institution_data",
    ];

    for (const key of nestedKeys) {
      const result = findInstitutionId(record[key]);
      if (result) return result;
    }

    return null;
  }

  function handleCreate() {
    setError("");
    setNotice("");
    setMode("create");
  }

  async function handleInstitutionRegistration(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setError("");
    setNotice("");

    const name = registrationForm.name.trim();
    const country = registrationForm.country.trim();

    if (!name) {
      setError("Enter the institution's official name.");
      return;
    }

    if (!country) {
      setError("Enter the institution's country.");
      return;
    }

    if (!registrationForm.institution_type) {
      setError("Select an institution type.");
      return;
    }

    try {
      setLoading(true);

      const response = await apiRequest<{
        success: boolean;
        message?: string;
        error?: { message?: string } | string;
        data?: unknown;
      }>("/v1/institutions/register", {
        method: "POST",
        body: JSON.stringify({
          ...registrationForm,
          name,
          country,
          state: registrationForm.state.trim(),
          city: registrationForm.city.trim(),
          address: registrationForm.address.trim(),
          email: registrationForm.email.trim(),
          phone: registrationForm.phone.trim(),
          website: registrationForm.website.trim(),
        }),
      });

      if (!response?.success) {
        const errorMessage =
          typeof response?.error === "string"
            ? response.error
            : response?.error?.message;

        throw new Error(
          errorMessage ||
            response?.message ||
            "Institution registration could not be completed.",
        );
      }

      const institutionId = findInstitutionId(response.data);

      if (institutionId) {
        selectWorkspace({
          kind: "institution",
          id: institutionId,
          institutionId,
          name,
          role: "institution_admin",
        });

        setNotice(
          "Your institution has been registered successfully. Your institution workspace is now selected.",
        );

        setRegistrationForm(INITIAL_INSTITUTION_FORM);
        setMode(null);

        onInstitutionSelected?.();
      } else {
        setNotice(
          "Your institution was registered successfully. The server did not return an institution ID, so automatic workspace selection could not be completed.",
        );

        setRegistrationForm(INITIAL_INSTITUTION_FORM);
        setMode(null);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't register your institution. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!institutionCode.trim()) {
      setError("Enter an institution invitation code.");
      return;
    }

    if (!onJoinInstitution) {
      setError(
        "Institution joining has not yet been connected to the backend.",
      );
      return;
    }

    try {
      setLoading(true);

      await onJoinInstitution(institutionCode.trim());

      setNotice("Your institution invitation has been submitted.");
      setInstitutionCode("");
      setMode(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't process your institution invitation.",
      );
    } finally {
      setLoading(false);
    }
  }

  function enterSelectedInstitution() {
    const institutionId =
      workspace.institutionId || workspace.id;

    if (!institutionId || workspace.kind !== "institution") {
      setError("Select a valid institution first.");
      return;
    }

    onInstitutionSelected?.();
  }

  async function startScanner() {
    setError("");
    setNotice("");
    setMode("scan");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera access is not supported by this browser.",
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to access your camera.",
      );
    }
  }

  function closeModal() {
    stopCamera();
    setMode(null);
    setError("");
  }

  return (
    <main className="institution-gateway">
      <div className="gateway-background-orb gateway-orb-one" />
      <div className="gateway-background-orb gateway-orb-two" />

      <header className="gateway-header">
        <a
          className="gateway-brand"
          href="/"
          aria-label="ARQLIQUE home"
        >
          <span className="gateway-brand-icon">
            <GraduationCap size={25} />
          </span>

          <span>
            <strong>ARQLIQUE</strong>
            <small>BUILT FOR WHAT'S NEXT</small>
          </span>
        </a>

        <div className="gateway-header-status">
          <span className="gateway-status-dot" />
          Secure institutional access
          <ShieldCheck size={17} />
        </div>
      </header>

      <section className="gateway-hero">
        <div className="gateway-eyebrow">
          <Sparkles size={15} />
          YOUR INSTITUTIONAL EXPERIENCE STARTS HERE
        </div>

        <h1>
          Every institution.
          <br />
          <span>One connected ecosystem.</span>
        </h1>

        <p>
          Create your institution, join an existing community, or
          securely access your institution's ARQLIQUE workspace.
        </p>
      </section>

      {error && (
        <div
          className="gateway-alert gateway-alert-error"
          role="alert"
        >
          <AlertCircle size={19} />
          <span>{error}</span>
          <button
            onClick={() => setError("")}
            aria-label="Dismiss"
            type="button"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {notice && (
        <div
          className="gateway-alert gateway-alert-success"
          role="status"
        >
          <CheckCircle2 size={19} />
          <span>{notice}</span>
          <button
            onClick={() => setNotice("")}
            aria-label="Dismiss"
            type="button"
          >
            <X size={17} />
          </button>
        </div>
      )}

      <section className="gateway-actions">
        <article className="gateway-card gateway-card-primary">
          <div className="gateway-card-top">
            <div className="gateway-card-icon">
              <Building2 size={25} />
            </div>
            <span className="gateway-card-label">
              FOR INSTITUTION CREATORS
            </span>
          </div>

          <h2>Create an institution</h2>

          <p>
            Establish your school's digital headquarters. Set up your
            institution, manage its identity, and become its initial
            administrator.
          </p>

          <button
            className="gateway-button gateway-button-primary"
            onClick={handleCreate}
            type="button"
          >
            Create institution
            <ArrowRight size={18} />
          </button>

          <div className="gateway-card-decoration">
            <Building2 size={115} />
          </div>
        </article>

        <article className="gateway-card">
          <div className="gateway-card-top">
            <div className="gateway-card-icon gateway-icon-purple">
              <Users size={25} />
            </div>
            <span className="gateway-card-label">
              FOR STUDENTS & STAFF
            </span>
          </div>

          <h2>Join an institution</h2>

          <p>
            Already belong to a school or organisation? Join its
            ARQLIQUE workspace using an official invitation or
            institution access code.
          </p>

          <button
            className="gateway-button gateway-button-secondary"
            onClick={() => {
              setError("");
              setNotice("");
              setMode("join");
            }}
            type="button"
          >
            Join institution
            <ArrowRight size={18} />
          </button>
        </article>

        <article className="gateway-card">
          <div className="gateway-card-top">
            <div className="gateway-card-icon gateway-icon-green">
              <QrCode size={25} />
            </div>
            <span className="gateway-card-label">QUICK ACCESS</span>
          </div>

          <h2>Scan a QR code</h2>

          <p>
            Have an institution invitation QR code? Scan it with your
            camera to begin secure institution access.
          </p>

          <button
            className="gateway-button gateway-button-secondary"
            onClick={startScanner}
            type="button"
          >
            Open QR scanner
            <Camera size={18} />
          </button>
        </article>
      </section>

      {mode === "create" && (
        <div
          className="gateway-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >
          <section
            className="gateway-modal gateway-registration-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gateway-registration-title"
          >
            <button
              className="gateway-modal-close"
              onClick={closeModal}
              aria-label="Close registration"
              type="button"
            >
              <X size={20} />
            </button>

            <div className="gateway-modal-icon">
              <Building2 size={26} />
            </div>

            <h2 id="gateway-registration-title">
              Register your institution
            </h2>

            <p>
              Create your institution's ARQLIQUE identity. You will
              become its initial institution administrator.
            </p>

            <form
              className="gateway-registration-form"
              onSubmit={handleInstitutionRegistration}
            >
              <div className="gateway-form-field gateway-form-field-full">
                <label htmlFor="institution-name">
                  Institution name <span>*</span>
                </label>
                <input
                  id="institution-name"
                  value={registrationForm.name}
                  onChange={(event) =>
                    updateRegistrationField("name", event.target.value)
                  }
                  placeholder="Enter official institution name"
                  maxLength={200}
                  required
                />
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-type">
                  Institution type <span>*</span>
                </label>
                <select
                  id="institution-type"
                  value={registrationForm.institution_type}
                  onChange={(event) =>
                    updateRegistrationField(
                      "institution_type",
                      event.target.value,
                    )
                  }
                  required
                >
                  {INSTITUTION_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-country">
                  Country <span>*</span>
                </label>
                <input
                  id="institution-country"
                  value={registrationForm.country}
                  onChange={(event) =>
                    updateRegistrationField("country", event.target.value)
                  }
                  placeholder="Country"
                  maxLength={100}
                  required
                />
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-state">
                  State / Province
                </label>
                <input
                  id="institution-state"
                  value={registrationForm.state}
                  onChange={(event) =>
                    updateRegistrationField("state", event.target.value)
                  }
                  placeholder="State or province"
                />
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-city">
                  City
                </label>
                <input
                  id="institution-city"
                  value={registrationForm.city}
                  onChange={(event) =>
                    updateRegistrationField("city", event.target.value)
                  }
                  placeholder="City"
                />
              </div>

              <div className="gateway-form-field gateway-form-field-full">
                <label htmlFor="institution-address">
                  <MapPin size={14} />
                  Street address
                </label>
                <input
                  id="institution-address"
                  value={registrationForm.address}
                  onChange={(event) =>
                    updateRegistrationField("address", event.target.value)
                  }
                  placeholder="Institution address"
                />
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-email">
                  <Mail size={14} />
                  Official email
                </label>
                <input
                  id="institution-email"
                  type="email"
                  value={registrationForm.email}
                  onChange={(event) =>
                    updateRegistrationField("email", event.target.value)
                  }
                  placeholder="admin@institution.edu"
                />
              </div>

              <div className="gateway-form-field">
                <label htmlFor="institution-phone">
                  <Phone size={14} />
                  Phone number
                </label>
                <input
                  id="institution-phone"
                  type="tel"
                  value={registrationForm.phone}
                  onChange={(event) =>
                    updateRegistrationField("phone", event.target.value)
                  }
                  placeholder="Institution phone"
                />
              </div>

              <div className="gateway-form-field gateway-form-field-full">
                <label htmlFor="institution-website">
                  <Globe size={14} />
                  Website
                </label>
                <input
                  id="institution-website"
                  type="url"
                  value={registrationForm.website}
                  onChange={(event) =>
                    updateRegistrationField("website", event.target.value)
                  }
                  placeholder="https://www.example.edu"
                />
              </div>

              <button
                className="gateway-button gateway-button-primary gateway-full-button gateway-registration-submit"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle
                      className="gateway-spinner"
                      size={18}
                    />
                    Registering institution...
                  </>
                ) : (
                  <>
                    Register institution
                    <ArrowRight size={18} />
                  </>
                )}
              </button>

              <small className="gateway-form-footnote">
                Your registration will be processed securely. Required
                fields are marked with an asterisk.
              </small>
            </form>
          </section>
        </div>
      )}

      {mode === "join" && (
        <div
          className="gateway-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >
          <section
            className="gateway-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gateway-join-title"
          >
            <button
              className="gateway-modal-close"
              onClick={closeModal}
              aria-label="Close"
              type="button"
            >
              <X size={20} />
            </button>

            <div className="gateway-modal-icon">
              <KeyRound size={26} />
            </div>

            <h2 id="gateway-join-title">Join an institution</h2>
            <p>
              Enter the official invitation or access code provided
              by your institution.
            </p>

            <form onSubmit={handleJoin}>
              <label htmlFor="institution-code">
                Institution invitation code
              </label>

              <input
                id="institution-code"
                value={institutionCode}
                onChange={(event) =>
                  setInstitutionCode(event.target.value)
                }
                placeholder="Enter your invitation code"
                autoComplete="off"
              />

              <button
                className="gateway-button gateway-button-primary gateway-full-button"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle
                      className="gateway-spinner"
                      size={18}
                    />
                    Processing...
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
          </section>
        </div>
      )}

      {mode === "scan" && (
        <div
          className="gateway-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >
          <section
            className="gateway-modal gateway-scanner-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gateway-scanner-title"
          >
            <button
              className="gateway-modal-close"
              onClick={closeModal}
              aria-label="Close scanner"
              type="button"
            >
              <X size={20} />
            </button>

            <div className="gateway-modal-icon">
              <QrCode size={26} />
            </div>

            <h2 id="gateway-scanner-title">
              Institution QR scanner
            </h2>
            <p>
              Position your institution's official QR code in front
              of your camera.
            </p>

            <div className="gateway-camera-frame">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
              />

              <div className="gateway-camera-overlay">
                <span />
              </div>
            </div>

            <div className="gateway-scanner-note">
              <ShieldCheck size={17} />
              QR invitations must be verified before access is granted.
            </div>

            <button
              className="gateway-button gateway-button-secondary gateway-full-button"
              onClick={closeModal}
              type="button"
            >
              Close scanner
            </button>
          </section>
        </div>
      )}

      <section className="gateway-current-workspace">
        <div className="gateway-section-heading">
          <div>
            <span className="gateway-section-eyebrow">
              YOUR ARQLIQUE ACCESS
            </span>
            <h2>Current workspace</h2>
          </div>

          <span className="gateway-workspace-badge">
            <ShieldCheck size={15} />
            Workspace status
          </span>
        </div>

        {isInstitutionSelected ? (
          <div className="gateway-selected-institution">
            <div className="gateway-institution-avatar">
              <Building2 size={25} />
            </div>

            <div className="gateway-institution-details">
              <strong>{workspace.name}</strong>
              <span>
                Institution workspace · {workspace.role || "Member"}
              </span>
            </div>

            <button
              className="gateway-button gateway-button-primary"
              onClick={enterSelectedInstitution}
              type="button"
            >
              Enter institution
              <ChevronRight size={18} />
            </button>
          </div>
        ) : (
          <div className="gateway-empty-state">
            <div className="gateway-empty-icon">
              <Globe2 size={27} />
            </div>

            <div>
              <strong>No institution workspace selected</strong>
              <p>
                Create or join an institution to access its
                administrative and academic services.
              </p>
            </div>
          </div>
        )}
      </section>

      <footer className="gateway-footer">
        <span>© {new Date().getFullYear()} ARQLIQUE</span>
        <span>One ecosystem. Connected possibilities.</span>
        <span>
          <ShieldCheck size={15} />
          Secure access
        </span>
      </footer>
    </main>
  );
}