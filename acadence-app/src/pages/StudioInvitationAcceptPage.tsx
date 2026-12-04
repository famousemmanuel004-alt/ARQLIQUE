
import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import "./studio-invitation.css";

interface StudioInvitationAcceptPageProps {
  token: string;
}

export default function StudioInvitationAcceptPage({
  token,
}: StudioInvitationAcceptPageProps) {
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");

  async function handleAcceptInvitation() {
    if (accepting || accepted) return;

    if (!token || token.length < 32 || token.length > 200) {
      setError(
        "This invitation link is invalid. Request a new invitation.",
      );
      return;
    }

    setAccepting(true);
    setError("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (!session) {
        setError(
          "Please sign in with the email address that received this invitation, then open the invitation link again.",
        );
        return;
      }

      const { error: acceptError } = await supabase.rpc(
        "studio_accept_invitation",
        { p_token: token },
      );

      if (acceptError) throw acceptError;

      setAccepted(true);
    } catch (acceptError) {
      const message =
        acceptError instanceof Error
          ? acceptError.message
          : "An unexpected error occurred.";

      setError(
        `We couldn't accept this invitation. It may have expired, been revoked, already been used, or belong to a different email address. ${message}`,
      );
    } finally {
      setAccepting(false);
    }
  }

  function continueToAcadence() {
    window.history.replaceState(
      {},
      document.title,
      window.location.pathname,
    );
    window.location.reload();
  }

  return (
    <main className="studio-invitation-page">
      <section className="studio-invitation-card">
        <div className="studio-invitation-brand">
          <div className="studio-invitation-logo">
            <ShieldCheck size={27} aria-hidden="true" />
          </div>
          <span>ARQLIQUE</span>
        </div>

        {accepted ? (
          <div className="studio-invitation-content">
            <div className="studio-invitation-success-icon">
              <CheckCircle2 size={30} aria-hidden="true" />
            </div>

            <h1>Invitation accepted</h1>

            <p>
              You have joined the Studio workspace. Continue to
              ARQLIQUE to access your available workspace features.
            </p>

            <button
              type="button"
              className="studio-invitation-primary"
              onClick={continueToAcadence}
            >
              Continue to ARQLIQUE
            </button>
          </div>
        ) : (
          <div className="studio-invitation-content">
            <div className="studio-invitation-icon">
              <ShieldCheck size={30} aria-hidden="true" />
            </div>

            <span className="studio-invitation-eyebrow">
              STUDIO WORKSPACE
            </span>

            <h1>You're invited</h1>

            <p>
              You've received an invitation to join an ARQLIQUE
              Studio workspace. Accept it using the account
              associated with the invited email address.
            </p>

            {error && (
              <div
                className="studio-invitation-error"
                role="alert"
              >
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              className="studio-invitation-primary"
              onClick={() => void handleAcceptInvitation()}
              disabled={accepting}
            >
              {accepting ? (
                <>
                  <LoaderCircle
                    size={17}
                    className="studio-invitation-spinner"
                    aria-hidden="true"
                  />
                  Accepting invitation...
                </>
              ) : (
                "Accept invitation"
              )}
            </button>

            <p className="studio-invitation-security">
              <ShieldCheck size={15} aria-hidden="true" />
              The server validates the invitation token, expiration,
              status, and invited email address.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

