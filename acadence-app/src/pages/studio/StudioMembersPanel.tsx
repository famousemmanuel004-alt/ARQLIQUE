import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Mail,  Copy,  Send,


  RefreshCw,
  ShieldCheck,
  Users,  UserPlus,

  XCircle,
} from "lucide-react";

import QRCode from "qrcode";






import { supabase } from "../../lib/supabase";
import { apiRequest } from "../../lib/api/client";

type MemberRole =
  | "owner"
  | "admin"
  | "manager"
  | "instructor"
  | "learner";

type MemberStatus =
  | "invited"
  | "active"
  | "suspended"
  | "removed";

type InvitationStatus =
  | "pending"
  | "accepted"
  | "revoked"
  | "expired";

interface StudioMember {
  id: string;
  studio_id: string;
  user_id: string;
  role: MemberRole;
  status: MemberStatus;
  invited_by: string | null;
  joined_at: string | null;
  created_at: string;
  updated_at: string;
}

interface StudioInvitation {
  id: string;
  studio_id: string;
  offering_id: string | null;
  invited_email: string;
  invited_role: Exclude<MemberRole, "owner">;
  invited_by: string;
  status: InvitationStatus;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

interface StudioMembersPanelProps {
  studioId: string;
  canManageMembers?: boolean;
}

type PanelTab = "members" | "invitations";

function formatDate(value: string | null | undefined): string {
  if (!value) return "â€”";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "â€”";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function normalizeInvitationStatus(
  invitation: StudioInvitation,
): InvitationStatus {
  if (
    invitation.status === "pending" &&
    new Date(invitation.expires_at).getTime() <= Date.now()
  ) {
    return "expired";
  }

  return invitation.status;
}

function formatRole(role: string): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function formatStatus(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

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



function StatusBadge({ status }: { status: string }) {
  const className = `studio-members-status studio-members-status-${status}`;

  return (
    <span className={className}>
      {status === "active" ||
      status === "accepted" ? (
        <CheckCircle2 size={13} aria-hidden="true" />
      ) : status === "pending" ||
        status === "invited" ? (
        <Clock3 size={13} aria-hidden="true" />
      ) : status === "expired" ||
        status === "revoked" ||
        status === "removed" ? (
        <XCircle size={13} aria-hidden="true" />
      ) : (
        <ShieldCheck size={13} aria-hidden="true" />
      )}

      {formatStatus(status)}
    </span>
  );
}

export default function StudioMembersPanel({
  studioId,
  canManageMembers = false,
}: StudioMembersPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>("members");

  const [members, setMembers] = useState<StudioMember[]>([]);
  const [invitations, setInvitations] = useState<StudioInvitation[]>([]);

  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
const [generatingQrCode, setGeneratingQrCode] = useState(false);


  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
const [inviteRole, setInviteRole] = useState<
  "learner" | "instructor" | "manager"
>("learner");
const [inviteExpiry, setInviteExpiry] = useState(7);
const [creatingInvitation, setCreatingInvitation] = useState(false);
const [invitationLink, setInvitationLink] = useState("");
const [copySuccess, setCopySuccess] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
let cancelled = false;


async function generateInvitationQrCode() {
  if (!invitationLink) {
    setQrCodeDataUrl("");
    setGeneratingQrCode(false);
    return;
  }

  setGeneratingQrCode(true);

  try {
    const dataUrl = await QRCode.toDataURL(invitationLink, {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 320,
      type: "image/png",
    });

    if (!cancelled) {
      setQrCodeDataUrl(dataUrl);
      setError("");
    }
  } catch (error) {
    console.error("Invitation QR generation failed:", error);

    if (!cancelled) {
      setQrCodeDataUrl("");
      setError("Could not generate the invitation QR code.");
    }
  } finally {
    if (!cancelled) {
      setGeneratingQrCode(false);
    }
  }
}

void generateInvitationQrCode();

return () => {
  cancelled = true;
};


}, [invitationLink]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (!studioId) {
      setMembers([]);
      setInvitations([]);
      setLoading(false);
      return;
    }

    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");
    setSuccess("");

    try {
      // Explicitly select safe fields.
      // Never retrieve or expose token_hash in this component.
      const [memberResult, invitationResult] = await Promise.all([
        supabase
          .from("studio_members")
          .select(
            [
              "id",
              "studio_id",
              "user_id",
              "role",
              "status",
              "invited_by",
              "joined_at",
              "created_at",
              "updated_at",
            ].join(","),
          )
          .eq("studio_id", studioId)
          .order("created_at", { ascending: false }),

        supabase
          .from("studio_invitations")
          .select(
            [
              "id",
              "studio_id",
              "offering_id",
              "invited_email",
              "invited_role",
              "invited_by",
              "status",
              "expires_at",
              "accepted_at",
              "created_at",
            ].join(","),
          )
          .eq("studio_id", studioId)
          .order("created_at", { ascending: false }),
      ]);

      if (memberResult.error) {
        throw memberResult.error;
      }

      if (invitationResult.error) {
        throw invitationResult.error;
      }

      setMembers(
        (memberResult.data ?? []) as unknown as StudioMember[],
      );

      setInvitations(
        (invitationResult.data ?? []) as unknown as StudioInvitation[],
      );
    } catch (loadError) {
      setError(
        `Unable to load Studio members and invitations: ${getErrorMessage(
          loadError,
        )}`,
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [studioId]);

  const handleCreateInvitation = async (
  event: React.FormEvent<HTMLFormElement>,
) => {
  event.preventDefault();

  if (!canManageMembers) {
    setError("You do not have permission to invite workspace members.");
    return;
  }

  const email = inviteEmail.trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setError("Enter a valid email address.");
    return;
  }

  setError("");
  setSuccess("");
  setInvitationLink("");
  setCopySuccess(false);
  setCreatingInvitation(true);

  try {
    const result = await apiRequest<{
      success: boolean;
      email_sent: boolean;
      invitation_id: string;
      invitation_token?: string;
      invitation_link?: string;
      message?: string;
      error?: string;
    }>("/v1/studio/invitations/email", {
      method: "POST",
      body: JSON.stringify({
        studio_id: studioId,
        email,
        role: inviteRole,
        expires_in_days: inviteExpiry,
      }),
    });

    const invitationLink =
      result.invitation_link ||
      (result.invitation_token
        ? new URL(
            `/?studio_invitation=${encodeURIComponent(result.invitation_token)}`,
            window.location.origin,
          ).toString()
        : "");

    if (!result.success || !invitationLink) {
      throw new Error(
        result.error ||
          "The invitation was created, but no invitation link was returned. Check the invitations list before retrying.",
      );
    }

    setInvitationLink(invitationLink);
    setInviteEmail("");
    setSuccess(
      result.email_sent
        ? `Invitation email sent to ${email}. You can also copy the invitation link.`
        : `Invitation created for ${email}, but the email was not sent. Copy the invitation link and share it manually.`,
    );
    await loadData(true);
    setActiveTab("invitations");
  } catch (invitationError) {
    setError(
      `Unable to create invitation: ${getErrorMessage(invitationError)}`,
    );
  } finally {
    setCreatingInvitation(false);
  }
};

  useEffect(() => {
    void loadData();

  }, [loadData]);

  const handleRevokeInvitation = async (
    invitation: StudioInvitation,
  ) => {
    if (!canManageMembers) {
      setError(
        "You do not have permission to manage workspace invitations.",
      );
      return;
    }

    if (normalizeInvitationStatus(invitation) !== "pending") {
      setError("Only pending invitations can be revoked.");
      return;
    }

    const confirmed = window.confirm(
      `Revoke the pending invitation for ${invitation.invited_email}?`,
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setRevokingId(invitation.id);

    try {
      // The row is scoped to the current workspace.
      // RLS remains the authoritative authorization check.
      const { data, error: updateError } = await supabase
        .from("studio_invitations")
        .update({ status: "revoked" })
        .eq("id", invitation.id)
        .eq("studio_id", studioId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (updateError) {
        throw updateError;
      }

      if (!data) {
        throw new Error(
          "The invitation was not updated. It may have changed, expired, or you may not have permission.",
        );
      }

      setSuccess(
        `The invitation for ${invitation.invited_email} was revoked.`,
      );

      await loadData(true);
    } catch (revokeError) {
      setError(
        `Unable to revoke invitation: ${getErrorMessage(revokeError)}`,
      );
    } finally {
      setRevokingId(null);
    }
  };

  const activeMembers = members.filter(
    (member) => member.status === "active",
  ).length;

  const pendingInvitations = invitations.filter(
    (invitation) =>
      normalizeInvitationStatus(invitation) === "pending",
  ).length;

  if (!studioId) {
    return (
      <section className="studio-members-panel">
        <div className="studio-members-empty">
          <Users size={30} aria-hidden="true" />

          <h3>Select a workspace</h3>

          <p>
            Select a Studio workspace to manage its members and invitations.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="studio-members-panel">
      <header className="studio-members-header">
        <div>
          <span className="studio-members-eyebrow">
            WORKSPACE MANAGEMENT
          </span>

          <h2>Members &amp; Invitations</h2>

          <p>
            View workspace access, membership roles, and invitation status.
          </p>
        </div>

        <button
          type="button"
          className="studio-members-refresh"
          onClick={() => void loadData(true)}
          disabled={loading || refreshing}
          aria-label="Refresh members and invitations"
        >
          <RefreshCw
            size={16}
            className={
              refreshing ? "studio-members-spin" : ""
            }
            aria-hidden="true"
          />

          <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
        </button>
      </header>

      {error && (
        <div
          className="studio-members-alert studio-members-alert-error"
          role="alert"
        >
          <AlertCircle size={17} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          className="studio-members-alert studio-members-alert-success"
          role="status"
        >
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}
        {canManageMembers && (
  <form
    className="studio-members-invite-form"
    onSubmit={(event) => void handleCreateInvitation(event)}
  >
    <div className="studio-members-invite-heading">
      <div className="studio-members-stat-icon">
        <UserPlus size={19} aria-hidden="true" />
      </div>

      <div>
        <h3>Invite a workspace member</h3>
        <p>
          Create a secure invitation for a person joining this workspace.
        </p>
      </div>
    </div>

    <div className="studio-members-invite-fields">
      <label>
        <span>Email address</span>
        <input
          type="email"
          value={inviteEmail}
          onChange={(event) => setInviteEmail(event.target.value)}
          placeholder="person@example.com"
          autoComplete="email"
          required
          disabled={creatingInvitation}
        />
      </label>

      <label>
        <span>Workspace role</span>
        <select
          value={inviteRole}
          onChange={(event) =>
            setInviteRole(
              event.target.value as
                | "learner"
                | "instructor"
                | "manager",
            )
          }
          disabled={creatingInvitation}
        >
          <option value="learner">Learner</option>
          <option value="instructor">Instructor</option>
          <option value="manager">Manager</option>
        </select>
      </label>

      <label>
        <span>Invitation expires</span>
        <select
          value={inviteExpiry}
          onChange={(event) =>
            setInviteExpiry(Number(event.target.value))
          }
          disabled={creatingInvitation}
        >
          <option value={1}>1 day</option>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
          <option value={30}>30 days</option>
        </select>
      </label>

      <button
        type="submit"
        className="studio-members-create-invite"
        disabled={creatingInvitation}
      >
        <Send size={16} aria-hidden="true" />
        {creatingInvitation ? "Creating invitation..." : "Create invitation"}
      </button>
    </div>

    {invitationLink && (
      <div className="studio-members-invite-link">
        <label htmlFor="studio-invitation-link">
          Secure invitation link
        </label>

        <div>
          <input
            id="studio-invitation-link"
            type="text"
            readOnly
            value={invitationLink}
            onFocus={(event) => event.currentTarget.select()}
          />

          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invitationLink);
                setCopySuccess(true);
              } catch {
                setCopySuccess(false);
                setError(
                  "Automatic copying failed. Select the invitation link and copy it manually.",
                );
              }
            }}
          >
            <Copy size={15} aria-hidden="true" />
            {copySuccess ? "Copied" : "Copy link"}
          </button>
        </div>

        <p>
          Share this link privately with the intended invitee. Anyone
          possessing the token may attempt to use it, subject to the
          server-side invitation checks.
        </p>
        <div className="studio-invitation-qr">
  <h3>Invitation QR Code</h3>

  <p>
    Scan this code to open the Studio invitation.
    Share it only with the intended recipient.
  </p>

  {generatingQrCode && <p>Generating secure QR code...</p>}

  {qrCodeDataUrl && (
    <>
      <img
        src={qrCodeDataUrl}
        alt="Studio invitation QR code"
        width={240}
        height={240}
        style={{
          display: "block",
          width: "240px",
          height: "240px",
          maxWidth: "100%",
          background: "#ffffff",
          padding: "12px",
          borderRadius: "12px",
        }}
      />

      <a
        href={qrCodeDataUrl}
        download="acadence-studio-invitation.png"
        className="studio-members-create-invite"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: "12px",
          textDecoration: "none",
        }}
      >
        Download QR Code
      </a>
    </>
  )}
</div>
      </div>
    )}
  </form>
)}
      <div className="studio-members-stats">
        <article className="studio-members-stat">
          <div className="studio-members-stat-icon">
            <Users size={19} aria-hidden="true" />
          </div>

          <div>
            <span>Total members</span>
            <strong>{loading ? "â€”" : members.length}</strong>
          </div>
        </article>

        <article className="studio-members-stat">
          <div className="studio-members-stat-icon">
            <ShieldCheck size={19} aria-hidden="true" />
          </div>

          <div>
            <span>Active members</span>
            <strong>{loading ? "â€”" : activeMembers}</strong>
          </div>
        </article>

        <article className="studio-members-stat">
          <div className="studio-members-stat-icon">
            <Mail size={19} aria-hidden="true" />
          </div>

          <div>
            <span>Pending invitations</span>
            <strong>
              {loading ? "â€”" : pendingInvitations}
            </strong>
          </div>
        </article>
      </div>

      <div
        className="studio-members-tabs"
        role="tablist"
        aria-label="Workspace membership"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "members"}
          className={
            activeTab === "members"
              ? "studio-members-tab studio-members-tab-active"
              : "studio-members-tab"
          }
          onClick={() => setActiveTab("members")}
        >
          <Users size={16} aria-hidden="true" />
          Members
          <span>{members.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "invitations"}
          className={
            activeTab === "invitations"
              ? "studio-members-tab studio-members-tab-active"
              : "studio-members-tab"
          }
          onClick={() => setActiveTab("invitations")}
        >
          <Mail size={16} aria-hidden="true" />
          Invitations
          <span>{invitations.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="studio-members-loading" role="status">
          <RefreshCw
            size={22}
            className="studio-members-spin"
            aria-hidden="true"
          />

          <span>Loading workspace access...</span>
        </div>
      ) : activeTab === "members" ? (
        <div className="studio-members-table-wrap">
          {members.length === 0 ? (
            <div className="studio-members-empty">
              <Users size={30} aria-hidden="true" />

              <h3>No members found</h3>

              <p>
                No membership records are visible for this workspace.
              </p>
            </div>
          ) : (
            <table className="studio-members-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Joined</th>
                </tr>
              </thead>

              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className="studio-members-person">
                        <div className="studio-members-avatar">
                          {member.role === "owner" ? (
                            <ShieldCheck
                              size={17}
                              aria-label="Workspace owner"
                            />
                          ) : (
                            <Users
                              size={17}
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        <div className="studio-members-person-copy">
                          <strong>
                            {member.role === "owner"
                              ? "Workspace owner"
                              : formatRole(member.role)}
                          </strong>

                          <span title={member.user_id}>
                            ID: {member.user_id.slice(0, 8)}â€¦
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`studio-members-role studio-members-role-${member.role}`}
                      >
                        {formatRole(member.role)}
                      </span>
                    </td>

                    <td>
                      <StatusBadge status={member.status} />
                    </td>

                    <td>{formatDate(member.joined_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <p className="studio-members-footnote">
            User IDs are shown because the membership table does not contain
            member email addresses or profile names.
          </p>
        </div>
      ) : (
        <div className="studio-members-table-wrap">
          {invitations.length === 0 ? (
            <div className="studio-members-empty">
              <Mail size={30} aria-hidden="true" />

              <h3>No invitations found</h3>

              <p>
                Invitations for this workspace will appear here when they
                have been created through the secure invitation flow.
              </p>
            </div>
          ) : (
            <table className="studio-members-table">
              <thead>
                <tr>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Expires</th>
                  {canManageMembers && (
                    <th scope="col">Action</th>
                  )}
                </tr>
              </thead>

              <tbody>
                {invitations.map((invitation) => {
                  const status =
                    normalizeInvitationStatus(invitation);

                  const isPending = status === "pending";

                  return (
                    <tr key={invitation.id}>
                      <td>
                        <div className="studio-members-person">
                          <div className="studio-members-avatar">
                            <Mail
                              size={17}
                              aria-hidden="true"
                            />
                          </div>

                          <div className="studio-members-person-copy">
                            <strong>{invitation.invited_email}</strong>

                            <span>
                              Created{" "}
                              {formatDate(invitation.created_at)}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`studio-members-role studio-members-role-${invitation.invited_role}`}
                        >
                          {formatRole(invitation.invited_role)}
                        </span>
                      </td>

                      <td>
                        <StatusBadge status={status} />
                      </td>

                      <td>{formatDate(invitation.expires_at)}</td>

                      {canManageMembers && (
                        <td>
                          {isPending ? (
                            <button
                              type="button"
                              className="studio-members-revoke"
                              onClick={() =>
                                void handleRevokeInvitation(invitation)
                              }
                              disabled={
                                revokingId === invitation.id
                              }
                            >
                              {revokingId === invitation.id
                                ? "Revoking..."
                                : "Revoke"}
                            </button>
                          ) : (
                            <span className="studio-members-no-action">
                              â€”
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="studio-members-security-note">
            <ShieldCheck size={17} aria-hidden="true" />

            <p>
              Invitation token hashes are never selected or displayed.
              Invitation creation and acceptance must be handled by a
              verified, secure backend flow.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}


