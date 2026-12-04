import { supabase } from "./supabase";

import type {
  AuthChangeEvent,
  Session,
  User,
} from "@supabase/supabase-js";

/* =========================================================
   ARQLIQUE CENTRAL AUTHENTICATION SERVICE

   Authentication:
   - Email and password
   - Email OTP verification
   - Google OAuth

   Account recovery:
   - Password recovery
   - Password update

   Security:
   - Supabase session validation
   - Supabase TOTP MFA
   - AAL-based MFA verification
   - Backend-controlled MFA requirement

   Infrastructure:
   Supabase Auth
========================================================= */

/* =========================================================
   TYPES
========================================================= */

export type OAuthProvider = "google";

export interface SignUpMetadata {
  full_name: string;
}

export interface AuthResult {
  user: User;
  session: Session;
}

export interface SessionSecurityState {
  authenticated: boolean;
  mfaRequired: boolean;
  mfaVerified: boolean;
}

export interface AuthSecurityState {
  mfaRequired: boolean;
  mfaVerified: boolean;
}

type AuthServiceError = Error & {
  code?: string;
};

type JwtClaims = Record<string, unknown>;

/* =========================================================
   NORMALIZATION
========================================================= */

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/* =========================================================
   ERROR HANDLING
========================================================= */

function throwAuthError(error: {
  message?: string;
  code?: string;
}): never {
  const normalizedError = new Error(
    error.message || "An authentication error occurred.",
  ) as AuthServiceError;

  if (error.code) {
    normalizedError.code = error.code;
  }

  throw normalizedError;
}

export function isEmailNotConfirmedError(
  error: unknown,
): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const authError = error as {
    code?: string;
    message?: string;
  };

  return (
    authError.code === "email_not_confirmed" ||
    /email not confirmed|email_not_confirmed/i.test(
      authError.message ?? "",
    )
  );
}

/* =========================================================
   EMAIL SIGN IN
========================================================= */

export async function signInWithEmail(
  email: string,
  password: string,
) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !password) {
    throw new Error(
      "Please enter your email and password.",
    );
  }

  const { data, error } =
    await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

  if (error) {
    throwAuthError(error);
  }

  if (!data.user || !data.session) {
    throw new Error(
      "Sign-in failed. Please try again.",
    );
  }

  if (!data.user.email_confirmed_at) {
    await supabase.auth.signOut({
      scope: "local",
    });

    const verificationError = new Error(
      "Your email address has not been verified.",
    ) as AuthServiceError;

    verificationError.code = "email_not_confirmed";

    throw verificationError;
  }

  return data;
}

/* =========================================================
   EMAIL REGISTRATION
========================================================= */

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string,
) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedFullName = fullName.trim();

  if (!normalizedFullName) {
    throw new Error(
      "Please enter your full name.",
    );
  }

  if (!normalizedEmail) {
    throw new Error(
      "Please enter your email address.",
    );
  }

  if (password.length < 8) {
    throw new Error(
      "Your password must contain at least 8 characters.",
    );
  }

  const { data, error } =
    await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        emailRedirectTo:
          `${window.location.origin}/`,

        data: {
          full_name: normalizedFullName,
        } satisfies SignUpMetadata,
      },
    });

  if (error) {
    throwAuthError(error);
  }

  if (!data.user) {
    throw new Error(
      "Account creation failed. Please try again.",
    );
  }

  /*
   * Email confirmation must be enforced by Supabase.
   *
   * If a session is returned immediately, the project
   * may not have email confirmation enabled.
   */

  if (data.session) {
    await supabase.auth.signOut({
      scope: "local",
    });

    throw new Error(
      "Email confirmation is not enforced by Supabase. " +
        "Enable Confirm Email in your Supabase authentication settings.",
    );
  }

  return data;
}

/* =========================================================
   VERIFY SIGNUP EMAIL OTP
========================================================= */

export async function verifySignupEmailOtp(
  email: string,
  token: string,
) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedToken = token.trim();

  if (!normalizedEmail) {
    throw new Error(
      "Email address is required.",
    );
  }

  if (!/^\d{6,8}$/.test(normalizedToken)) {
    throw new Error(
      "Enter the verification code sent to your email.",
    );
  }

  const { data, error } =
    await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedToken,
      type: "email",
    });

  if (error) {
    throwAuthError(error);
  }

  if (
    !data.user ||
    !data.session ||
    !data.user.email_confirmed_at
  ) {
    throw new Error(
      "Email verification could not be completed. Request a new code.",
    );
  }

  return data;
}

/* =========================================================
   RESEND SIGNUP EMAIL OTP
========================================================= */

export async function resendSignupEmailOtp(
  email: string,
) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    throw new Error(
      "Please enter your email address.",
    );
  }

  const { data, error } =
    await supabase.auth.resend({
      type: "signup",
      email: normalizedEmail,
      options: {
        emailRedirectTo:
          `${window.location.origin}/`,
      },
    });

  if (error) {
    throwAuthError(error);
  }

  return data;
}

/* =========================================================
   GOOGLE OAUTH
========================================================= */

export async function signInWithOAuth(
  provider: OAuthProvider = "google",
) {
  const { data, error } =
    await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo:
          `${window.location.origin}/`,

        queryParams: {
          prompt: "select_account",
        },
      },
    });

  if (error) {
    throwAuthError(error);
  }

  return data;
}

/* =========================================================
   PASSWORD RECOVERY REQUEST
========================================================= */

export async function resetPassword(
  email: string,
) {
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    throw new Error(
      "Please enter your email address.",
    );
  }

  const { data, error } =
    await supabase.auth.resetPasswordForEmail(
      normalizedEmail,
      {
        redirectTo:
          `${window.location.origin}/reset-password`,
      },
    );

  if (error) {
    throwAuthError(error);
  }

  return data;
}

/* =========================================================
   PASSWORD RECOVERY ALIAS
========================================================= */

export async function sendPasswordResetEmail(
  email: string,
) {
  return resetPassword(email);
}

/* =========================================================
   PASSWORD UPDATE
========================================================= */

export async function updatePassword(
  password: string,
) {
  if (!password || password.length < 8) {
    throw new Error(
      "Your password must contain at least 8 characters.",
    );
  }

  const { data, error } =
    await supabase.auth.updateUser({
      password,
    });

  if (error) {
    throwAuthError(error);
  }

  return data;
}

/* =========================================================
   PASSWORD RECOVERY SESSION
========================================================= */

export async function getPasswordRecoverySession() {
  const { data, error } =
    await supabase.auth.getSession();

  if (error) {
    throwAuthError(error);
  }

  return data.session;
}

/* =========================================================
   CURRENT SESSION
========================================================= */

export async function getCurrentSession() {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throwAuthError(error);
  }

  return session;
}

/* =========================================================
   CURRENT USER
========================================================= */

export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    throwAuthError(error);
  }

  return user;
}

/* =========================================================
   AUTHENTICATION STATE LISTENER
========================================================= */

export function onAuthStateChange(
  callback: (
    event: AuthChangeEvent,
    session: Session | null,
  ) => void,
) {
  return supabase.auth.onAuthStateChange(
    callback,
  );
}

/* =========================================================
   SIGN OUT
========================================================= */

export async function signOut() {
  const { error } =
    await supabase.auth.signOut();

  if (error) {
    throwAuthError(error);
  }
}

/* =========================================================
   JWT CLAIM VALIDATION
========================================================= */

async function getValidatedSessionClaims(
  session: Session,
): Promise<JwtClaims> {
  if (!session.access_token) {
    throw new Error(
      "Your authentication session is invalid.",
    );
  }

  const { data, error } =
    await supabase.auth.getClaims(
      session.access_token,
    );

  if (error || !data.claims) {
    throw new Error(
      "Unable to validate your authentication session.",
    );
  }

  const claims = data.claims as JwtClaims;

  /*
   * Prevent processing claims belonging to a
   * different authenticated user.
   */

  if (
    typeof claims.sub !== "string" ||
    claims.sub !== session.user.id
  ) {
    throw new Error(
      "Your authentication session could not be verified.",
    );
  }

  return claims;
}

/* =========================================================
   CENTRAL MFA SECURITY EVALUATION
========================================================= */

function evaluateMfaSecurity(
  claims: JwtClaims,
): AuthSecurityState {
  /*
   * The Custom Access Token Hook is responsible for
   * establishing whether ARQLIQUE requires MFA.
   *
   * OAuth authentication alone must NOT trigger MFA.
   */

  const mfaRequired =
    claims.arqlique_mfa_required === true;

  /*
   * Supabase AAL2 indicates that the current session
   * has completed an MFA challenge.
   *
   * AAL1 alone does not establish TOTP verification.
   */

  const mfaVerified =
    !mfaRequired ||
    claims.aal === "aal2";

  return {
    mfaRequired,
    mfaVerified,
  };
}

/* =========================================================
   ARQLIQUE AUTHENTICATION SECURITY STATE
========================================================= */

export async function getAuthSecurityState(
  session: Session,
): Promise<AuthSecurityState> {
  const claims =
    await getValidatedSessionClaims(session);

  return evaluateMfaSecurity(claims);
}

/* =========================================================
   SESSION SECURITY STATE
========================================================= */

export async function getSessionSecurityState(
  session: Session | null,
): Promise<SessionSecurityState> {
  if (!session) {
    return {
      authenticated: false,
      mfaRequired: false,
      mfaVerified: false,
    };
  }

  const security =
    await getAuthSecurityState(session);

  return {
    authenticated: true,
    mfaRequired: security.mfaRequired,
    mfaVerified: security.mfaVerified,
  };
}

/* =========================================================
   FORCE SESSION REFRESH
========================================================= */

export async function refreshAuthSession() {
  const { data, error } =
    await supabase.auth.refreshSession();

  if (error) {
    throwAuthError(error);
  }

  if (!data.session) {
    throw new Error(
      "Your authentication session could not be refreshed.",
    );
  }

  return data.session;
}

/* =========================================================
   CURRENT MFA ASSURANCE LEVEL
========================================================= */

export async function getCurrentAssuranceLevel():
  Promise<string> {
  const session =
    await getCurrentSession();

  if (!session) {
    throw new Error(
      "You are not authenticated.",
    );
  }

  const claims =
    await getValidatedSessionClaims(session);

  return typeof claims.aal === "string"
    ? claims.aal
    : "aal1";
}

/* =========================================================
   CHECK WHETHER MFA IS REQUIRED
========================================================= */

export async function isMfaRequired(
  session?: Session | null,
): Promise<boolean> {
  const activeSession =
    session === undefined
      ? await getCurrentSession()
      : session;

  if (!activeSession) {
    return false;
  }

  const security =
    await getAuthSecurityState(activeSession);

  return security.mfaRequired;
}

/* =========================================================
   CHECK WHETHER MFA IS VERIFIED
========================================================= */

export async function isMfaVerified(
  session?: Session | null,
): Promise<boolean> {
  const activeSession =
    session === undefined
      ? await getCurrentSession()
      : session;

  if (!activeSession) {
    return false;
  }

  const security =
    await getAuthSecurityState(activeSession);

  return security.mfaVerified;
}

/* =========================================================
   END OF ARQLIQUE CENTRAL AUTHENTICATION SERVICE
========================================================= */