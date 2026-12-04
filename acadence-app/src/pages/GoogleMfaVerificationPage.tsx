import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  ArrowRight,
  GraduationCap,
  ShieldCheck,
  LogOut,
  QrCode,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import { signOut } from "../lib/auth";

import "./authpage.css";

type MfaMode = "loading" | "enroll" | "challenge";

export default function GoogleMfaVerificationPage() {
  const [mode, setMode] = useState<MfaMode>("loading");

  const [factorId, setFactorId] = useState("");

  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");

  const [code, setCode] = useState("");

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  /* =======================================================
     INITIALISE TOTP AUTHENTICATION
  ======================================================= */

  useEffect(() => {
    let active = true;

    async function initialise() {
      try {
        setError("");
        setFeedback("");

        const {
          data: factors,
          error: factorsError,
        } = await supabase.auth.mfa.listFactors();

        if (factorsError) {
          throw factorsError;
        }

        /*
         * Returning user:
         * use an existing verified TOTP factor.
         */

        const verifiedFactor = factors.totp.find(
          (factor) => factor.status === "verified",
        );

        if (verifiedFactor) {
          if (!active) return;

          setFactorId(verifiedFactor.id);
          setMode("challenge");

          return;
        }

        /*
         * No verified factor exists.
         *
         * Remove incomplete enrollment attempts before
         * creating a new TOTP enrollment.
         *
         * This avoids duplicate friendly-name errors.
         */

        const pendingFactors = factors.totp.filter(
          (factor) => factor.status === "unverified",
        );

        for (const factor of pendingFactors) {
          const {
            error: unenrollError,
          } = await supabase.auth.mfa.unenroll({
            factorId: factor.id,
          });

          if (unenrollError) {
            throw new Error(
              "An incomplete authenticator setup could not be cleared. Please try again.",
            );
          }
        }

        if (!active) return;

        /*
         * First-time enrollment.
         *
         * This is provider-independent.
         * It works for eligible Google OAuth and
         * email/password accounts.
         */

        const {
          data,
          error: enrollmentError,
        } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: "ARQLIQUE Authenticator",
        });

        if (enrollmentError) {
          throw enrollmentError;
        }

        if (!active) return;

        setFactorId(data.id);
        setQrCode(data.totp.qr_code);
        setSecret(data.totp.secret);

        setMode("enroll");
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to initialise authenticator verification.",
        );

        setMode("loading");
      }
    }

    void initialise();

    return () => {
      active = false;
    };
  }, []);

  /* =======================================================
     VERIFY AUTHENTICATOR CODE
  ======================================================= */

  async function handleVerify(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!factorId) {
      setError("Authentication factor is unavailable.");
      return;
    }

    if (!/^\d{6}$/.test(code)) {
      setError("Enter the six-digit authenticator code.");
      return;
    }

    setLoading(true);
    setError("");
    setFeedback("");

    try {
      /*
       * Create a Supabase MFA challenge.
       */

      const {
        data: challenge,
        error: challengeError,
      } = await supabase.auth.mfa.challenge({
        factorId,
      });

      if (challengeError) {
        throw challengeError;
      }

      /*
       * Verify the submitted TOTP code.
       */

      const {
        error: verifyError,
      } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });

      if (verifyError) {
        throw verifyError;
      }

      /*
       * Confirm that Supabase has upgraded the
       * authenticated session to AAL2.
       */

      const {
        data: assurance,
        error: assuranceError,
      } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

      if (assuranceError) {
        throw assuranceError;
      }

      if (assurance.currentLevel !== "aal2") {
        throw new Error(
          "Additional authentication has not been completed.",
        );
      }

      /*
       * Refresh the session so the application
       * receives the updated authentication claims.
       */

      const {
        error: refreshError,
      } = await supabase.auth.refreshSession();

      if (refreshError) {
        throw refreshError;
      }

      /*
       * Authentication completed.
       */

      window.location.replace("/");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The authenticator code could not be verified.",
      );

      setCode("");
    } finally {
      setLoading(false);
    }
  }

  /* =======================================================
     SIGN OUT
  ======================================================= */

  async function handleSignOut() {
    setLoading(true);

    try {
      await signOut();
    } finally {
      window.location.assign("/");
    }
  }

  /* =======================================================
     PAGE
  ======================================================= */

  return (
    <div className="acadence-auth-page">

      <header className="acadence-auth-header">

        <a className="acadence-auth-brand" href="/">
          <span className="acadence-auth-brand-icon">
            <GraduationCap size={25} />
          </span>

          <span>ARQLIQUE.</span>
        </a>

        <span className="acadence-auth-header-action">
          SECURE ACCOUNT ACCESS
        </span>

      </header>

      <main className="acadence-auth-main">

        <section className="acadence-mfa-card">

          <span className="acadence-mfa-icon">
            <ShieldCheck size={32} />
          </span>

          <span className="acadence-auth-kicker">
            ACCOUNT SECURITY
          </span>

          <h1>
            {mode === "enroll"
              ? "Set up your authenticator"
              : mode === "challenge"
                ? "Verify your identity"
                : "Preparing verification"}
          </h1>

          <p>
            {mode === "enroll"
              ? "Set up an authenticator to add another layer of protection to your ARQLIQUE account."
              : mode === "challenge"
                ? "Enter the current six-digit code from your authenticator to continue."
                : "Your authentication security is being prepared."}
          </p>

          {/* LOADING */}

          {mode === "loading" && (
            <div className="acadence-spinner" />
          )}

          {/* ERROR */}

          {error && (
            <div
              className="acadence-auth-notice acadence-notice-error"
              role="alert"
            >
              <AlertCircle size={17} />

              <span>{error}</span>
            </div>
          )}

          {/* FEEDBACK */}

          {feedback && (
            <div
              className="acadence-auth-notice"
              role="status"
            >
              <CheckCircle2 size={17} />

              <span>{feedback}</span>
            </div>
          )}

          {/* TOTP ENROLLMENT */}

          {mode === "enroll" && qrCode && (

            <div className="acadence-mfa-enrollment">

              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  padding: "20px",
                  borderRadius: "16px",
                  background: "#ffffff",
                  margin: "20px auto",
                  width: "fit-content",
                  border: "1px solid #e5e7eb",
                }}
              >

                <img
                  src={qrCode}
                  alt="ARQLIQUE authenticator setup QR code"
                  style={{
                    display: "block",
                    width: "220px",
                    height: "220px",
                    objectFit: "contain",
                  }}
                />

              </div>

              <p>
                Scan this QR code using your authenticator
                application, then enter the generated code below.
              </p>

              {/* MANUAL SETUP KEY */}

              <div className="acadence-mfa-secret">

                <span>Manual setup key</span>

                <strong
                  style={{
                    display: "block",
                    overflowWrap: "anywhere",
                  }}
                >
                  {secret}
                </strong>

              </div>

              <p className="acadence-mfa-warning">
                Keep this setup key private. Anyone who obtains
                it may be able to generate your authenticator codes.
              </p>

            </div>
          )}

          {/* TOTP VERIFICATION FORM */}

          {(mode === "enroll" || mode === "challenge") && (

            <form
              className="acadence-auth-fields"
              onSubmit={handleVerify}
            >

              <label className="acadence-auth-field">

                Six-digit authenticator code

                <div className="acadence-auth-input-wrap">

                  <ShieldCheck size={18} />

                  <input
                    className="acadence-auth-input acadence-auth-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    maxLength={6}
                    value={code}
                    onChange={(event) =>
                      setCode(
                        event.target.value
                          .replace(/\D/g, "")
                          .slice(0, 6),
                      )
                    }
                    disabled={loading}
                  />

                </div>

              </label>

              <button
                type="submit"
                className="acadence-auth-submit"
                disabled={
                  loading ||
                  code.length !== 6
                }
              >

                {loading
                  ? "Verifying..."
                  : mode === "enroll"
                    ? "Enable authenticator"
                    : "Verify and continue"}

                {loading ? (
                  <span className="acadence-spinner" />
                ) : (
                  <ArrowRight size={19} />
                )}

              </button>

            </form>
          )}

          {/* SIGN OUT */}

          <div className="acadence-auth-otp-actions">

            <button
              type="button"
              className="acadence-auth-back"
              onClick={() => void handleSignOut()}
              disabled={loading}
            >

              <LogOut size={15} />

              Sign out

            </button>

          </div>

          {/* SECURITY FOOTER */}

          <div className="acadence-auth-security">

            <ShieldCheck size={16} />

            Secured by Supabase authentication.

          </div>

        </section>

      </main>

    </div>
  );
}