import { useEffect, useState } from "react";
import { Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import {
  getPasswordRecoverySession,
  updatePassword,
  signOut,
} from "../lib/auth";

type PageStatus = "checking" | "ready" | "invalid" | "success";

export default function ResetPasswordPage() {
  const [status, setStatus] = useState<PageStatus>("checking");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;

    async function verifyRecoverySession() {
      try {
        const session = await getPasswordRecoverySession();

        if (!mounted) return;

        setStatus(session ? "ready" : "invalid");
      } catch {
        if (mounted) {
          setStatus("invalid");
        }
      }
    }

    void verifyRecoverySession();

    return () => {
      mounted = false;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      await updatePassword(password);
      setStatus("success");

      try {
        await signOut();
      } catch (signOutError) {
        console.error("Post-recovery sign-out failed:", signOutError);
      }
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update your password. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  function returnToSignIn() {
    window.location.assign("/");
  }

  return (
    <main className="reset-password-page">
      <style>{`
        .reset-password-page {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 28px 18px;
          background:
            radial-gradient(circle at 15% 15%, rgba(66,99,235,.10), transparent 35%),
            radial-gradient(circle at 85% 85%, rgba(8,145,178,.10), transparent 35%),
            #f7f8fc;
          font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          color: #172033;
        }

        .reset-password-card {
          width: 100%;
          max-width: 440px;
          padding: 42px 38px;
          background: #fff;
          border: 1px solid #e9edf5;
          border-radius: 22px;
          box-shadow: 0 22px 65px rgba(23,32,51,.09);
        }

        .reset-password-brand {
          display: block;
          width: 175px;
          max-width: 100%;
          height: 48px;
          object-fit: contain;
          object-position: left center;
          margin-bottom: 34px;
        }

        .reset-password-icon {
          width: 54px;
          height: 54px;
          display: grid;
          place-items: center;
          border-radius: 16px;
          color: #4263eb;
          background: #edf1ff;
          margin-bottom: 22px;
        }

        .reset-password-card h1 {
          margin: 0 0 10px;
          font-size: 27px;
          letter-spacing: -.8px;
          line-height: 1.2;
        }

        .reset-password-description {
          margin: 0 0 27px;
          color: #697386;
          font-size: 14px;
          line-height: 1.7;
        }

        .reset-password-field {
          display: block;
          margin-bottom: 18px;
        }

        .reset-password-field > span {
          display: block;
          margin-bottom: 8px;
          font-size: 13px;
          font-weight: 650;
          color: #344054;
        }

        .reset-password-input-wrap {
          position: relative;
        }

        .reset-password-input {
          box-sizing: border-box;
          width: 100%;
          height: 51px;
          padding: 0 48px 0 14px;
          border: 1px solid #dce2ec;
          border-radius: 11px;
          outline: none;
          font: inherit;
          font-size: 14px;
          color: #172033;
          background: #fff;
        }

        .reset-password-input:focus {
          border-color: #4263eb;
          box-shadow: 0 0 0 3px rgba(66,99,235,.11);
        }

        .reset-password-visibility {
          position: absolute;
          top: 50%;
          right: 13px;
          transform: translateY(-50%);
          display: grid;
          place-items: center;
          border: 0;
          background: transparent;
          color: #778196;
          cursor: pointer;
        }

        .reset-password-error {
          padding: 12px 14px;
          margin-bottom: 18px;
          border: 1px solid #fecaca;
          border-radius: 10px;
          color: #b42318;
          background: #fff1f0;
          font-size: 13px;
          line-height: 1.5;
        }

        .reset-password-button {
          width: 100%;
          min-height: 51px;
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 9px;
          margin-top: 7px;
          border: 0;
          border-radius: 11px;
          background: #4263eb;
          color: #fff;
          font: inherit;
          font-size: 14px;
          font-weight: 650;
          cursor: pointer;
          transition: background .2s ease, transform .2s ease;
        }

        .reset-password-button:hover:not(:disabled) {
          background: #3452d5;
          transform: translateY(-1px);
        }

        .reset-password-button:disabled {
          opacity: .65;
          cursor: not-allowed;
        }

        .reset-password-footer {
          margin-top: 23px;
          text-align: center;
          color: #8992a3;
          font-size: 12px;
        }

        .reset-password-message {
          text-align: center;
          color: #697386;
          font-size: 14px;
          line-height: 1.7;
        }

        @media (max-width: 480px) {
          .reset-password-card {
            padding: 32px 23px;
          }

          .reset-password-card h1 {
            font-size: 24px;
          }
        }
      `}</style>

      <section className="reset-password-card">
        <img
          src="/arqlique-logo.png"
          alt="ARQLIQUE"
          className="reset-password-brand"
        />

        <div className="reset-password-icon">
          <ShieldCheck size={27} />
        </div>

        {status === "checking" && (
          <>
            <h1>Verifying your link</h1>
            <p className="reset-password-description">
              Please wait while we verify your password recovery session.
            </p>
          </>
        )}

        {status === "invalid" && (
          <>
            <h1>Recovery link unavailable</h1>

            <p className="reset-password-description">
              This password recovery session is invalid, expired, or
              unavailable. Please request a new password recovery email.
            </p>

            <button
              type="button"
              className="reset-password-button"
              onClick={returnToSignIn}
            >
              Return to sign in
            </button>
          </>
        )}

        {status === "success" && (
          <>
            <div className="reset-password-icon">
              <ShieldCheck size={27} />
            </div>

            <h1>Password updated</h1>

            <p className="reset-password-description">
              Your ARQLIQUE password has been updated successfully.
              You can now sign in using your new password.
            </p>

            <button
              type="button"
              className="reset-password-button"
              onClick={returnToSignIn}
            >
              Continue to sign in
            </button>
          </>
        )}

        {status === "ready" && (
          <>
            <h1>Create a new password</h1>

            <p className="reset-password-description">
              Choose a new password for your ARQLIQUE account.
              Use at least eight characters.
            </p>

            <form onSubmit={handleSubmit}>
              <label className="reset-password-field">
                <span>New password</span>

                <div className="reset-password-input-wrap">
                  <input
                    className="reset-password-input"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) =>
                      setPassword(event.target.value)
                    }
                    placeholder="Enter your new password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    disabled={loading}
                  />

                  <button
                    type="button"
                    className="reset-password-visibility"
                    onClick={() =>
                      setShowPassword((visible) => !visible)
                    }
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </div>
              </label>

              <label className="reset-password-field">
                <span>Confirm new password</span>

                <div className="reset-password-input-wrap">
                  <input
                    className="reset-password-input"
                    type={showConfirmation ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    placeholder="Enter your new password again"
                    autoComplete="new-password"
                    required
                    disabled={loading}
                  />

                  <button
                    type="button"
                    className="reset-password-visibility"
                    onClick={() =>
                      setShowConfirmation((visible) => !visible)
                    }
                    aria-label={
                      showConfirmation
                        ? "Hide confirmation"
                        : "Show confirmation"
                    }
                  >
                    {showConfirmation ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </div>
              </label>

              {error && (
                <div className="reset-password-error" role="alert">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="reset-password-button"
                disabled={loading}
              >
                <LockKeyhole size={17} />
                {loading ? "Updating password..." : "Update password"}
              </button>
            </form>
          </>
        )}

        <div className="reset-password-footer">
          ARQLIQUE · Account security
        </div>
      </section>
    </main>
  );
}