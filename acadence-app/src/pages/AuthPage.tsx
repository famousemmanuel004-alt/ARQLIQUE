import { useEffect, useState, type FormEvent } from "react";

import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordResetEmail,
  signInWithOAuth,
  verifySignupEmailOtp,
  resendSignupEmailOtp,
  isEmailNotConfirmedError,
} from "../lib/auth";

import "./authpage.css";

/* =========================================================
   VALIDATION
========================================================= */

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const signUpSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(100),
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(8, "Use at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const recoverySchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

type SignInValues = z.infer<typeof signInSchema>;
type SignUpValues = z.infer<typeof signUpSchema>;
type RecoveryValues = z.infer<typeof recoverySchema>;

type AuthMode =
  | "signin"
  | "signup"
  | "recovery"
  | "verify";

/* =========================================================
   AUTHENTICATION PAGE
========================================================= */

export default function AuthPage() {
  const [mode, setMode] = useState<AuthMode>("signin");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState(false);

  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");

  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  /* =========================================================
     FORM INITIALIZATION
  ========================================================= */

  const signInForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const signUpForm = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const recoveryForm = useForm<RecoveryValues>({
    resolver: zodResolver(recoverySchema),
    defaultValues: {
      email: "",
    },
  });

  /* =========================================================
     OTP RESEND COUNTDOWN
  ========================================================= */

  useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setResendCooldown((current) =>
        Math.max(0, current - 1),
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendCooldown > 0]);

  /* =========================================================
     CHANGE AUTHENTICATION MODE
  ========================================================= */

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setNotice(null);

    setShowPassword(false);
    setShowConfirmPassword(false);

    if (nextMode !== "verify") {
      setVerificationCode("");
    }
  }

  /* =========================================================
     EMAIL SIGN IN
  ========================================================= */

  async function handleSignIn(values: SignInValues) {
    setLoading(true);
    setNotice(null);

    try {
      const result = await signInWithEmail(
        values.email,
        values.password,
      );

      if (!result.session) {
        throw new Error(
          "Sign-in did not create a session. Please try again.",
        );
      }

      window.location.assign("/");
    } catch (error) {
      if (isEmailNotConfirmedError(error)) {
        setVerificationEmail(
          values.email.trim().toLowerCase(),
        );

        setVerificationCode("");
        setResendCooldown(0);

        setMode("verify");

        setNotice({
          type: "info",
          message:
            "Your email address has not been verified. Enter your verification code or request a new one.",
        });

        return;
      }

      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to sign in. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }

  /* =========================================================
     EMAIL SIGN UP
  ========================================================= */

  async function handleSignUp(values: SignUpValues) {
    setLoading(true);
    setNotice(null);

    try {
      await signUpWithEmail(
        values.email,
        values.password,
        values.fullName,
      );

      setVerificationEmail(
        values.email.trim().toLowerCase(),
      );

      setVerificationCode("");
      setResendCooldown(60);

      setMode("verify");

      setNotice({
        type: "success",
        message:
          "Your account has been created. Enter the verification code sent to your email address.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Registration failed. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }

  /* =========================================================
     VERIFY EMAIL OTP
  ========================================================= */

  async function handleVerifyEmail(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!verificationEmail) {
      setNotice({
        type: "error",
        message: "The verification email address is missing.",
      });

      return;
    }

    if (!/^\d{6,8}$/.test(verificationCode)) {
      setNotice({
        type: "error",
        message: "Enter the verification code sent to your email.",
      });

      return;
    }

    setLoading(true);
    setNotice(null);

    try {
      const result = await verifySignupEmailOtp(
        verificationEmail,
        verificationCode,
      );

      if (
        !result.session ||
        !result.user.email_confirmed_at
      ) {
        throw new Error(
          "Email verification could not be completed.",
        );
      }

      window.location.assign("/");
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to verify your email address.",
      });
    } finally {
      setLoading(false);
    }
  }

  /* =========================================================
     RESEND EMAIL OTP
  ========================================================= */

  async function handleResendOtp() {
    if (
      !verificationEmail ||
      resendCooldown > 0 ||
      resending
    ) {
      return;
    }

    setResending(true);
    setNotice(null);

    try {
      await resendSignupEmailOtp(verificationEmail);

      setResendCooldown(60);

      setNotice({
        type: "success",
        message:
          "A new verification code has been sent to your email address.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to resend the verification code.",
      });
    } finally {
      setResending(false);
    }
  }

  /* =========================================================
     PASSWORD RECOVERY
  ========================================================= */

  async function handleRecovery(values: RecoveryValues) {
    setLoading(true);
    setNotice(null);

    try {
      await sendPasswordResetEmail(values.email);

      setNotice({
        type: "success",
        message:
          "If the account can receive password recovery emails, instructions will be sent to that address.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to request password recovery.",
      });
    } finally {
      setLoading(false);
    }
  }

  /* =========================================================
     GOOGLE AUTHENTICATION
  ========================================================= */

  async function handleGoogleLogin() {
    setSocialLoading(true);
    setNotice(null);

    try {
      await signInWithOAuth("google");
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to continue with Google.",
      });

      setSocialLoading(false);
    }
  }

  /* =========================================================
     FIELD ERROR
  ========================================================= */

  function fieldError(message?: string) {
    return message ? (
      <span className="acadence-field-error">
        {message}
      </span>
    ) : null;
  }

  /* =========================================================
     USER INTERFACE
  ========================================================= */

  return (
    <div className="acadence-auth-page">

      {/* HEADER */}

      <header className="acadence-auth-header">
        <a
          className="acadence-auth-brand"
          href="/"
          aria-label="ARQLIQUE home"
        >
          <span className="acadence-auth-brand-icon">
            <GraduationCap size={25} />
          </span>

          <span>
            ARQLIQUE<span className="acadence-brand-dot">.</span>
          </span>
        </a>

        {mode !== "verify" && (
          <div className="acadence-auth-header-action">
            <span>
              {mode === "signup"
                ? "Already have an account?"
                : "New to ARQLIQUE?"}
            </span>

            <button
              type="button"
              className="acadence-text-button"
              onClick={() =>
                changeMode(
                  mode === "signup" ? "signin" : "signup",
                )
              }
            >
              {mode === "signup"
                ? "Sign in"
                : "Create account"}
            </button>
          </div>
        )}
      </header>

      {/* MAIN */}

      <main className="acadence-auth-main">
        <section className="acadence-auth-card">

          {/* BRAND PANEL */}

          <aside className="acadence-auth-brand-panel">
            <div className="acadence-auth-orb acadence-auth-orb-one" />
            <div className="acadence-auth-orb acadence-auth-orb-two" />

            <div className="acadence-auth-brand-content">

              <div className="acadence-auth-eyebrow">
                <span className="acadence-status-dot" />
                BUILT FOR WHAT'S NEXT
              </div>

              <h1>
                One connected
                <span>world of learning.</span>
              </h1>

              <p className="acadence-auth-intro">
                Connect your institution, educators, learners,
                and digital services in one intelligent ecosystem.
              </p>

              <div className="acadence-auth-benefits">

                <div className="acadence-auth-benefit">
                  <span className="acadence-benefit-icon">
                    <CheckCircle2 size={20} />
                  </span>

                  <div>
                    <strong>One connected ecosystem</strong>

                    <p>
                      Academics, learning, assessment, and collaboration.
                    </p>
                  </div>
                </div>

                <div className="acadence-auth-benefit">
                  <span className="acadence-benefit-icon">
                    <BookOpen size={20} />
                  </span>

                  <div>
                    <strong>Designed for every learner</strong>

                    <p>
                      Experiences for institutions, educators,
                      families, and students.
                    </p>
                  </div>
                </div>

                <div className="acadence-auth-benefit">
                  <span className="acadence-benefit-icon">
                    <ShieldCheck size={20} />
                  </span>

                  <div>
                    <strong>Security built in</strong>

                    <p>
                      Secure account access powered by your identity.
                    </p>
                  </div>
                </div>

              </div>

              <div className="acadence-auth-panel-footer">
                EDUCATION WITHOUT BOUNDARIES.
              </div>

            </div>
          </aside>

          {/* FORM PANEL */}

          <section className="acadence-auth-form-panel">
            <div className="acadence-auth-form">

              {/* HEADING */}

              <div className="acadence-auth-form-heading">
                <span className="acadence-auth-kicker">

                  {mode === "signin"
                    ? "WELCOME BACK"
                    : mode === "signup"
                      ? "JOIN ARQLIQUE"
                      : mode === "verify"
                        ? "EMAIL VERIFICATION"
                        : "ACCOUNT RECOVERY"}

                </span>

                <h2>
                  {mode === "signin"
                    ? "Sign in to continue"
                    : mode === "signup"
                      ? "Create your account"
                      : mode === "verify"
                        ? "Verify your email"
                        : "Reset your password"}
                </h2>

                <p>
                  {mode === "signin"
                    ? "Enter your details to access your ARQLIQUE workspace."
                    : mode === "signup"
                      ? "Start your journey with one connected ecosystem."
                      : mode === "verify"
                        ? "Confirm your email address to activate your ARQLIQUE account."
                        : "Enter your email to request password recovery instructions."}
                </p>
              </div>

              {/* NOTIFICATIONS */}

              {notice && (
                <div
                  className={`acadence-auth-notice acadence-notice-${notice.type}`}
                  role="status"
                  aria-live="polite"
                >
                  <span>{notice.message}</span>

                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => setNotice(null)}
                  >
                    ×
                  </button>
                </div>
              )}

              {/* =================================================
                  SIGN IN
              ================================================= */}

              {mode === "signin" && (
                <form
                  onSubmit={signInForm.handleSubmit(handleSignIn)}
                  noValidate
                >
                  <div className="acadence-auth-fields">

                    <label className="acadence-auth-field">
                      <span>Email address</span>

                      <div className="acadence-auth-input-wrap">
                        <Mail size={18} />

                        <input
                          className="acadence-auth-input"
                          type="email"
                          placeholder="you@example.com"
                          autoComplete="email"
                          {...signInForm.register("email")}
                        />
                      </div>

                      {fieldError(
                        signInForm.formState.errors.email?.message,
                      )}
                    </label>

                    <label className="acadence-auth-field">
                      <span>Password</span>

                      <div className="acadence-auth-input-wrap">
                        <LockKeyhole size={18} />

                        <input
                          className="acadence-auth-input"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          {...signInForm.register("password")}
                        />

                        <button
                          className="acadence-password-toggle"
                          type="button"
                          aria-label={
                            showPassword
                              ? "Hide password"
                              : "Show password"
                          }
                          onClick={() =>
                            setShowPassword((value) => !value)
                          }
                        >
                          {showPassword ? (
                            <EyeOff size={18} />
                          ) : (
                            <Eye size={18} />
                          )}
                        </button>
                      </div>

                      {fieldError(
                        signInForm.formState.errors.password?.message,
                      )}
                    </label>

                    <div className="acadence-auth-forgot">
                      <button
                        type="button"
                        className="acadence-text-button"
                        onClick={() => changeMode("recovery")}
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      className="acadence-auth-submit"
                      type="submit"
                      disabled={loading || socialLoading}
                    >
                      {loading
                        ? "Signing in..."
                        : "Sign in securely"}

                      {loading ? (
                        <span className="acadence-spinner" />
                      ) : (
                        <ArrowRight size={19} />
                      )}
                    </button>

                  </div>
                </form>
              )}

              {/* =================================================
                  SIGN UP
              ================================================= */}

              {mode === "signup" && (
                <form
                  onSubmit={signUpForm.handleSubmit(handleSignUp)}
                  noValidate
                >
                  <div className="acadence-auth-fields">

                    <label className="acadence-auth-field">
                      <span>Full name</span>

                      <div className="acadence-auth-input-wrap">
                        <UserRound size={18} />

                        <input
                          className="acadence-auth-input"
                          placeholder="Your full name"
                          autoComplete="name"
                          {...signUpForm.register("fullName")}
                        />
                      </div>

                      {fieldError(
                        signUpForm.formState.errors.fullName?.message,
                      )}
                    </label>

                    <label className="acadence-auth-field">
                      <span>Email address</span>

                      <div className="acadence-auth-input-wrap">
                        <Mail size={18} />

                        <input
                          className="acadence-auth-input"
                          type="email"
                          placeholder="you@example.com"
                          autoComplete="email"
                          {...signUpForm.register("email")}
                        />
                      </div>

                      {fieldError(
                        signUpForm.formState.errors.email?.message,
                      )}
                    </label>

                    <label className="acadence-auth-field">
                      <span>Password</span>

                      <div className="acadence-auth-input-wrap">
                        <LockKeyhole size={18} />

                        <input
                          className="acadence-auth-input"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="At least 8 characters"
                          {...signUpForm.register("password")}
                        />

                        <button
                          className="acadence-password-toggle"
                          type="button"
                          aria-label={
                            showPassword
                              ? "Hide password"
                              : "Show password"
                          }
                          onClick={() =>
                            setShowPassword((value) => !value)
                          }
                        >
                          {showPassword ? (
                            <EyeOff size={18} />
                          ) : (
                            <Eye size={18} />
                          )}
                        </button>
                      </div>

                      {fieldError(
                        signUpForm.formState.errors.password?.message,
                      )}
                    </label>

                    <label className="acadence-auth-field">
                      <span>Confirm password</span>

                      <div className="acadence-auth-input-wrap">
                        <LockKeyhole size={18} />

                        <input
                          className="acadence-auth-input"
                          type={
                            showConfirmPassword
                              ? "text"
                              : "password"
                          }
                          autoComplete="new-password"
                          placeholder="Enter your password again"
                          {...signUpForm.register("confirmPassword")}
                        />

                        <button
                          className="acadence-password-toggle"
                          type="button"
                          aria-label={
                            showConfirmPassword
                              ? "Hide confirmation"
                              : "Show confirmation"
                          }
                          onClick={() =>
                            setShowConfirmPassword((value) => !value)
                          }
                        >
                          {showConfirmPassword ? (
                            <EyeOff size={18} />
                          ) : (
                            <Eye size={18} />
                          )}
                        </button>
                      </div>

                      {fieldError(
                        signUpForm.formState.errors.confirmPassword?.message,
                      )}
                    </label>

                    <p className="acadence-auth-policy">
                      By creating an account, you agree to our
                      applicable account and access policies.
                    </p>

                    <button
                      className="acadence-auth-submit"
                      type="submit"
                      disabled={loading || socialLoading}
                    >
                      {loading
                        ? "Creating account..."
                        : "Create account"}

                      {loading ? (
                        <span className="acadence-spinner" />
                      ) : (
                        <ArrowRight size={19} />
                      )}
                    </button>

                  </div>
                </form>
              )}

              {/* =================================================
                  EMAIL OTP VERIFICATION
              ================================================= */}

              {mode === "verify" && (
                <form
                  onSubmit={handleVerifyEmail}
                  noValidate
                >
                  <div className="acadence-auth-fields">

                    <div className="acadence-auth-otp-description">
                      <p>
                        We sent a verification code to:
                      </p>

                      <strong>{verificationEmail}</strong>
                    </div>

                    <label className="acadence-auth-field">
                      <span>Email verification code</span>

                      <div className="acadence-auth-input-wrap">
                        <ShieldCheck size={18} />

                        <input
                          className="acadence-auth-input acadence-auth-otp-input"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          placeholder="Enter verification code"
                          value={verificationCode}
                          maxLength={8}
                          onChange={(event) => {
                            setVerificationCode(
                              event.target.value
                                .replace(/\D/g, "")
                                .slice(0, 8),
                            );
                          }}
                        />
                      </div>
                    </label>

                    <button
                      className="acadence-auth-submit"
                      type="submit"
                      disabled={
                        loading ||
                        !/^\d{6,8}$/.test(verificationCode)
                      }
                    >
                      {loading
                        ? "Verifying email..."
                        : "Verify email address"}

                      {loading ? (
                        <span className="acadence-spinner" />
                      ) : (
                        <ArrowRight size={19} />
                      )}
                    </button>

                    <div className="acadence-auth-otp-actions">

                      <button
                        className="acadence-text-button"
                        type="button"
                        disabled={
                          resending ||
                          resendCooldown > 0
                        }
                        onClick={() => void handleResendOtp()}
                      >
                        {resending
                          ? "Sending code..."
                          : resendCooldown > 0
                            ? `Resend code in ${resendCooldown}s`
                            : "Resend verification code"}
                      </button>

                      <button
                        className="acadence-auth-back"
                        type="button"
                        onClick={() => changeMode("signin")}
                      >
                        Back to sign in
                      </button>

                    </div>

                  </div>
                </form>
              )}

              {/* =================================================
                  PASSWORD RECOVERY
              ================================================= */}

              {mode === "recovery" && (
                <form
                  onSubmit={recoveryForm.handleSubmit(handleRecovery)}
                  noValidate
                >
                  <div className="acadence-auth-fields">

                    <label className="acadence-auth-field">
                      <span>Email address</span>

                      <div className="acadence-auth-input-wrap">
                        <Mail size={18} />

                        <input
                          className="acadence-auth-input"
                          type="email"
                          placeholder="you@example.com"
                          autoComplete="email"
                          {...recoveryForm.register("email")}
                        />
                      </div>

                      {fieldError(
                        recoveryForm.formState.errors.email?.message,
                      )}
                    </label>

                    <button
                      className="acadence-auth-submit"
                      type="submit"
                      disabled={loading}
                    >
                      {loading
                        ? "Sending instructions..."
                        : "Request password reset"}

                      {loading ? (
                        <span className="acadence-spinner" />
                      ) : (
                        <ArrowRight size={19} />
                      )}
                    </button>

                    <button
                      className="acadence-auth-back"
                      type="button"
                      onClick={() => changeMode("signin")}
                    >
                      Back to sign in
                    </button>

                  </div>
                </form>
              )}

              {/* =================================================
                  GOOGLE AUTHENTICATION
              ================================================= */}

              {mode !== "recovery" && mode !== "verify" && (
                <>
                  <div className="acadence-auth-divider">
                    <span />
                    <p>OR CONTINUE WITH</p>
                    <span />
                  </div>

                  <div className="acadence-auth-socials">
                    <button
                      className="acadence-social-button acadence-google-button"
                      type="button"
                      disabled={socialLoading || loading}
                      onClick={() => void handleGoogleLogin()}
                    >
                      {socialLoading ? (
                        <span className="acadence-spinner" />
                      ) : (
                        <>
                          <svg
                            width="19"
                            height="19"
                            viewBox="0 0 48 48"
                            aria-hidden="true"
                          >
                            <path
                              fill="#EA4335"
                              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                              transform="translate(0 5)"
                            />

                            <path
                              fill="#4285F4"
                              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.47-4.72 7.16l7.62 5.91c4.45-4.11 7.14-10.16 7.14-17.54z"
                            />

                            <path
                              fill="#FBBC05"
                              d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19z"
                              transform="translate(0 5)"
                            />

                            <path
                              fill="#34A853"
                              d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.62-5.91c-2.11 1.41-4.81 2.25-8.28 2.25-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 43.62 14.62 48 24 48z"
                              transform="translate(0 -5)"
                            />
                          </svg>

                          Continue with Google
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}

              {/* ACCOUNT SWITCH */}

              {mode === "signin" && (
                <p className="acadence-auth-switch">
                  Don't have an account?{" "}

                  <button
                    type="button"
                    className="acadence-text-button"
                    onClick={() => changeMode("signup")}
                  >
                    Create one
                  </button>
                </p>
              )}

              {/* SECURITY */}

              <div className="acadence-auth-security">
                <ShieldCheck size={16} />

                <span>
                  Authentication secured by Supabase
                </span>
              </div>

            </div>
          </section>
        </section>
      </main>

      {/* FOOTER */}

      <footer className="acadence-auth-footer">
        © {new Date().getFullYear()} ARQLIQUE. Built for what's next.
      </footer>

    </div>
  );
}