import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { apiRequest } from "../lib/api/client";
import { useWorkspace } from "../contexts/WorkspaceContext";
import "./trailer.css";

type Tab =
  | "overview"
  | "notifications"
  | "email"
  | "connections"
  | "templates"
  | "preferences"
  | "analytics";

type Channel = "in_app" | "email" | "sms" | "whatsapp";

type NotificationStatus =
  | "draft"
  | "queued"
  | "processing"
  | "prepared"
  | "composer_opened"
  | "submitted"
  | "sent"
  | "delivered"
  | "failed"
  | "cancelled";

type TrailerNotification = {
  id: string;
  workspace_id: string;
  institution_id?: string | null;
  source_product?: string;
  recipient_user_id?: string | null;
  recipient_name?: string | null;
  recipient_email?: string | null;
  recipient_phone?: string | null;
  channel: Channel;
  subject?: string | null;
  message: string;
  priority?: string;
  status: NotificationStatus;
  scheduled_for?: string | null;
  created_at?: string;
};

type TrailerTemplate = {
  id: string;
  workspace_id?: string | null;
  product?: string;
  template_key: string;
  name: string;
  description?: string | null;
  channel: Channel;
  subject?: string | null;
  content: string;
  is_system?: boolean;
  is_active?: boolean;
  created_at?: string;
};

type EmailConnection = {
  id: string;
  workspace_id: string;
  provider_id?: string | null;
  connection_name: string;
  provider_type: "smtp" | "api";
  sender_name?: string | null;
  sender_email?: string | null;
  host?: string | null;
  port?: number | null;
  encryption?: string | null;
  status: string;
  verified_at?: string | null;
  created_at?: string;
};

type ChannelPreference = {
  id: string;
  workspace_id: string;
  recipient_email?: string | null;
  recipient_phone?: string | null;
  recipient_user_id?: string | null;
  channel: Channel;
  is_enabled: boolean;
  consent_status: "unknown" | "granted" | "withdrawn";
  created_at?: string;
};

type UsageEvent = {
  id?: string;
  product?: string;
  channel?: Channel;
  event_type?: string;
  quantity?: number;
  created_at?: string;
};

type TrailerResponse<T> = {
  data?: T;
  items?: T;
  notifications?: T;
  templates?: T;
  connections?: T;
  preferences?: T;
  usage?: T;
  events?: T;
  count?: number;
  message?: string;
  error?: string;
};

type DeliveryAttempt = {
  id?: string;
  composer_url?: string;
};

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "◫" },
  { id: "notifications", label: "Notifications", icon: "◉" },
  { id: "email", label: "Email Delivery", icon: "✉" },
  { id: "connections", label: "Email Connections", icon: "↗" },
  { id: "templates", label: "Templates", icon: "▤" },
  { id: "preferences", label: "Preferences", icon: "◎" },
  { id: "analytics", label: "Usage & Analytics", icon: "▥" },
];

const channels: Channel[] = [
  "in_app",
  "email",
  "sms",
  "whatsapp",
];

const products = [
  "academics",
  "learn",
  "assess",
  "verify",
  "nest",
  "studio",
  "trivia",
  "arqliquepay",
  "tehra",
  "arcade",
  "external",
];

function extractArray<T>(
  response: unknown,
  possibleKeys: string[] = []
): T[] {
  if (Array.isArray(response)) return response as T[];

  if (!response || typeof response !== "object") return [];

  const record = response as Record<string, unknown>;

  for (const key of possibleKeys) {
    if (Array.isArray(record[key])) {
      return record[key] as T[];
    }
  }

  if (Array.isArray(record.data)) {
    return record.data as T[];
  }

  if (record.data && typeof record.data === "object") {
    return extractArray<T>(record.data, possibleKeys);
  }

  return [];
}

function extractObject(
  response: unknown
): Record<string, unknown> {
  if (!response || typeof response !== "object") return {};

  const record = response as Record<string, unknown>;

  if (
    record.data &&
    typeof record.data === "object" &&
    !Array.isArray(record.data)
  ) {
    return record.data as Record<string, unknown>;
  }

  return record;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;

  if (typeof error === "string") return error;

  return "Something went wrong. Please try again.";
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatNumber(value: number | string | undefined): string {
  return Number(value || 0).toLocaleString();
}

function channelLabel(channel: string): string {
  const labels: Record<string, string> = {
    in_app: "In-app",
    email: "Email",
    sms: "SMS",
    whatsapp: "WhatsApp",
  };

  return labels[channel] || channel;
}

function StatusBadge({ status }: { status?: string }) {
  const normalized = (status || "unknown").toLowerCase();

  return (
    <span className={`trailer-status trailer-status-${normalized}`}>
      <span className="trailer-status-dot" />
      {normalized.replaceAll("_", " ")}
    </span>
  );
}

function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="trailer-empty">
      <div className="trailer-empty-icon">◫</div>
      <h3>{title}</h3>
      <p>{description}</p>

      {action && onAction && (
        <button
          className="trailer-button trailer-button-primary"
          onClick={onAction}
        >
          {action}
        </button>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: string;
}) {
  return (
    <div className="trailer-metric">
      <div className="trailer-metric-top">
        <span>{label}</span>
        <div className="trailer-metric-icon">{icon}</div>
      </div>

      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

export default function TrailerPage() {
  const { workspace } = useWorkspace();

  const workspaceRecord = workspace as unknown as
    | Record<string, unknown>
    | null;

  const workspaceId = String(
    workspaceRecord?.id ||
    workspaceRecord?.workspaceId ||
    workspaceRecord?.workspace_id ||
    ""
  );

  const institutionId = workspace?.institutionId || null;

  const query = workspaceId
    ? `?workspace_id=${encodeURIComponent(workspaceId)}`
    : "";

  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [notifications, setNotifications] =
    useState<TrailerNotification[]>([]);

  const [templates, setTemplates] =
    useState<TrailerTemplate[]>([]);

  const [connections, setConnections] =
    useState<EmailConnection[]>([]);

  const [preferences, setPreferences] =
    useState<ChannelPreference[]>([]);

  const [usage, setUsage] = useState<UsageEvent[]>([]);

  /*
   * Keeps the actual delivery-attempt ID returned by the backend.
   * It is required when recording manual SMS/WhatsApp submission.
   */
  const [activeAttempts, setActiveAttempts] =
    useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showNotificationForm, setShowNotificationForm] =
    useState(false);

  const [showTemplateForm, setShowTemplateForm] =
    useState(false);

  const [showConnectionForm, setShowConnectionForm] =
    useState(false);

  const [showPreferenceForm, setShowPreferenceForm] =
    useState(false);

  const [selectedNotification, setSelectedNotification] =
    useState("");

  const [notificationFilter, setNotificationFilter] =
    useState("all");

  const [notificationSearch, setNotificationSearch] =
    useState("");

  const [notificationForm, setNotificationForm] = useState({
    source_product: "academics",
    recipient_name: "",
    recipient_email: "",
    recipient_phone: "",
    channel: "email" as Channel,
    subject: "",
    message: "",
    priority: "normal",
  });

  const [templateForm, setTemplateForm] = useState({
    product: "academics",
    template_key: "",
    name: "",
    description: "",
    channel: "email" as Channel,
    subject: "",
    content: "",
  });

  const [connectionForm, setConnectionForm] = useState({
    connection_name: "",
    provider_type: "api" as "smtp" | "api",
    provider_id: "",
    sender_name: "",
    sender_email: "",
    host: "",
    port: "587",
    encryption: "starttls",
  });

  const [preferenceForm, setPreferenceForm] = useState({
    recipient_email: "",
    recipient_phone: "",
    channel: "email" as Channel,
    is_enabled: true,
    consent_status: "unknown" as
      | "unknown"
      | "granted"
      | "withdrawn",
  });

  const totalNotifications = notifications.length;

  const deliveredNotifications = notifications.filter(
    (item) => item.status === "delivered"
  ).length;

  const failedNotifications = notifications.filter(
    (item) => item.status === "failed"
  ).length;

  const pendingNotifications = notifications.filter(
    (item) =>
      [
        "draft",
        "queued",
        "processing",
        "prepared",
        "composer_opened",
      ].includes(item.status)
  ).length;

  const emailNotifications = notifications.filter(
    (item) => item.channel === "email"
  ).length;

  const smsNotifications = notifications.filter(
    (item) => item.channel === "sms"
  ).length;

  const whatsappNotifications = notifications.filter(
    (item) => item.channel === "whatsapp"
  ).length;

  const selectedNotificationRecord = useMemo(
    () =>
      notifications.find(
        (item) => item.id === selectedNotification
      ),
    [notifications, selectedNotification]
  );

  const visibleNotifications = useMemo(() => {
    let result = [...notifications];

    if (notificationFilter !== "all") {
      result = result.filter(
        (item) => item.status === notificationFilter
      );
    }

    const search = notificationSearch.toLowerCase().trim();

    if (search) {
      result = result.filter((item) =>
        [
          item.recipient_name,
          item.recipient_email,
          item.recipient_phone,
          item.subject,
          item.message,
          item.source_product,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(search)
      );
    }

    return result;
  }, [notifications, notificationFilter, notificationSearch]);

  const loadData = useCallback(
    async (quiet = false) => {
      if (!workspaceId) {
        setLoading(false);
        setError(
          "No active product workspace was found. Select a workspace before using TRAILER."
        );
        return;
      }

      if (quiet) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const [
          notificationResponse,
          templateResponse,
          connectionResponse,
          preferenceResponse,
        ] = await Promise.all([
          apiRequest<TrailerResponse<TrailerNotification[]>>(
            `/api/v1/trailer/notifications${query}`
          ),
          apiRequest<TrailerResponse<TrailerTemplate[]>>(
            `/api/v1/trailer/templates${query}`
          ),
          apiRequest<TrailerResponse<EmailConnection[]>>(
            `/api/v1/trailer/email-connections${query}`
          ),
          apiRequest<TrailerResponse<ChannelPreference[]>>(
            `/api/v1/trailer/preferences${query}`
          ),
        ]);

        setNotifications(
          extractArray<TrailerNotification>(
            notificationResponse,
            ["notifications", "items"]
          )
        );

        setTemplates(
          extractArray<TrailerTemplate>(
            templateResponse,
            ["templates", "items"]
          )
        );

        setConnections(
          extractArray<EmailConnection>(
            connectionResponse,
            ["connections", "items"]
          )
        );

        setPreferences(
          extractArray<ChannelPreference>(
            preferenceResponse,
            ["preferences", "items"]
          )
        );
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [workspaceId, query]
  );

  const loadUsage = useCallback(async () => {
    if (!workspaceId) return;

    try {
      const response = await apiRequest<
        TrailerResponse<UsageEvent[]>
      >(`/api/v1/trailer/usage${query}`);

      setUsage(
        extractArray<UsageEvent>(
          response,
          ["usage", "events", "items"]
        )
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setUsage([]);
    }
  }, [workspaceId, query]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === "analytics") {
      void loadUsage();
    }
  }, [activeTab, loadUsage]);

  function notify(message: string) {
    setSuccess(message);

    window.setTimeout(() => {
      setSuccess("");
    }, 4500);
  }

  async function createNotification(event: FormEvent) {
    event.preventDefault();

    if (!workspaceId) {
      setError("Select a workspace first.");
      return;
    }

    if (!notificationForm.recipient_name.trim()) {
      setError("Enter the recipient's name.");
      return;
    }

    if (!notificationForm.message.trim()) {
      setError("Enter a notification message.");
      return;
    }

    if (
      notificationForm.channel === "email" &&
      !notificationForm.recipient_email.trim()
    ) {
      setError("Enter the recipient's email address.");
      return;
    }

    if (
      ["sms", "whatsapp"].includes(notificationForm.channel) &&
      !notificationForm.recipient_phone.trim()
    ) {
      setError("Enter the recipient's phone number.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/notifications${query}`,
        {
          method: "POST",
          body: JSON.stringify({
            workspace_id: workspaceId,
            institution_id: institutionId,
            source_product: notificationForm.source_product,
            recipient_name: notificationForm.recipient_name.trim(),
            recipient_email:
              notificationForm.recipient_email.trim() || undefined,
            recipient_phone:
              notificationForm.recipient_phone.trim() || undefined,
            channel: notificationForm.channel,
            subject: notificationForm.subject.trim() || undefined,
            message: notificationForm.message.trim(),
            priority: notificationForm.priority,
            status: "draft",
          }),
        }
      );

      setShowNotificationForm(false);

      setNotificationForm({
        source_product: "academics",
        recipient_name: "",
        recipient_email: "",
        recipient_phone: "",
        channel: "email",
        subject: "",
        message: "",
        priority: "normal",
      });

      await loadData(true);
      notify("Notification draft created successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createTemplate(event: FormEvent) {
    event.preventDefault();

    if (
      templateForm.name.trim().length < 2 ||
      templateForm.template_key.trim().length < 2
    ) {
      setError("Enter a valid template name and template key.");
      return;
    }

    if (!templateForm.content.trim()) {
      setError("Template content is required.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/templates${query}`,
        {
          method: "POST",
          body: JSON.stringify({
            workspace_id: workspaceId,
            product: templateForm.product,
            template_key: templateForm.template_key
              .trim()
              .toLowerCase()
              .replaceAll(" ", "_"),
            name: templateForm.name.trim(),
            description: templateForm.description.trim() || undefined,
            channel: templateForm.channel,
            subject: templateForm.subject.trim() || undefined,
            content: templateForm.content.trim(),
            is_active: true,
          }),
        }
      );

      setShowTemplateForm(false);

      setTemplateForm({
        product: "academics",
        template_key: "",
        name: "",
        description: "",
        channel: "email",
        subject: "",
        content: "",
      });

      await loadData(true);
      notify("Communication template created.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createEmailConnection(event: FormEvent) {
    event.preventDefault();

    if (
      !connectionForm.connection_name.trim() ||
      !connectionForm.sender_email.trim()
    ) {
      setError("Connection name and sender email are required.");
      return;
    }

    if (
      connectionForm.provider_type === "smtp" &&
      !connectionForm.host.trim()
    ) {
      setError("Enter the SMTP host.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/email-connections${query}`,
        {
          method: "POST",
          body: JSON.stringify({
            workspace_id: workspaceId,
            connection_name: connectionForm.connection_name.trim(),
            provider_type: connectionForm.provider_type,
            provider_id: connectionForm.provider_id.trim() || undefined,
            sender_name: connectionForm.sender_name.trim() || undefined,
            sender_email: connectionForm.sender_email.trim(),
            host:
              connectionForm.provider_type === "smtp"
                ? connectionForm.host.trim()
                : undefined,
            port:
              connectionForm.provider_type === "smtp"
                ? Number(connectionForm.port)
                : undefined,
            encryption:
              connectionForm.provider_type === "smtp"
                ? connectionForm.encryption
                : undefined,
            status: "pending",
          }),
        }
      );

      setShowConnectionForm(false);

      setConnectionForm({
        connection_name: "",
        provider_type: "api",
        provider_id: "",
        sender_name: "",
        sender_email: "",
        host: "",
        port: "587",
        encryption: "starttls",
      });

      await loadData(true);
      notify("Email connection configuration saved as pending.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createPreference(event: FormEvent) {
    event.preventDefault();

    if (
      !preferenceForm.recipient_email.trim() &&
      !preferenceForm.recipient_phone.trim()
    ) {
      setError("Enter an email address or phone number.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/preferences${query}`,
        {
          method: "POST",
          body: JSON.stringify({
            workspace_id: workspaceId,
            recipient_email:
              preferenceForm.recipient_email.trim() || undefined,
            recipient_phone:
              preferenceForm.recipient_phone.trim() || undefined,
            channel: preferenceForm.channel,
            is_enabled: preferenceForm.is_enabled,
            consent_status: preferenceForm.consent_status,
          }),
        }
      );

      setShowPreferenceForm(false);

      setPreferenceForm({
        recipient_email: "",
        recipient_phone: "",
        channel: "email",
        is_enabled: true,
        consent_status: "unknown",
      });

      await loadData(true);
      notify("Channel preference saved.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function sendManagedEmail(
    notification: TrailerNotification
  ) {
    if (notification.channel !== "email") {
      setError("Only email notifications can use managed email delivery.");
      return;
    }

    if (!notification.recipient_email) {
      setError("This notification has no recipient email address.");
      return;
    }

    if (
      !window.confirm(
        `Send this email to ${notification.recipient_email}?`
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const response = await apiRequest<unknown>(
        `/api/v1/trailer/notifications/${notification.id}/send-email${query}`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );

      const result = extractObject(response);

      await loadData(true);

      notify(
        typeof result.message === "string"
          ? result.message
          : "Email provider submission completed. Check the delivery status."
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function prepareDeviceMessage(
    notification: TrailerNotification
  ) {
    if (!["sms", "whatsapp"].includes(notification.channel)) {
      setError("This notification does not use a device composer.");
      return;
    }

    if (!notification.recipient_phone) {
      setError("The notification has no recipient phone number.");
      return;
    }

    /*
     * Open a blank tab synchronously during the click event.
     * This avoids the usual popup-blocker problem caused by
     * opening a window after an asynchronous API request.
     */
    const composerWindow = window.open("about:blank", "_blank");

    if (!composerWindow) {
      setError(
        "The composer window was blocked. Allow pop-ups and try again."
      );
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const response = await apiRequest<unknown>(
        `/api/v1/trailer/notifications/${notification.id}/prepare${query}`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );

      const result = extractObject(response);

      const attempt =
        result.attempt &&
        typeof result.attempt === "object"
          ? (result.attempt as Record<string, unknown>)
          : result;

      const composerUrl =
        typeof result.composer_url === "string"
          ? result.composer_url
          : typeof attempt.composer_url === "string"
            ? attempt.composer_url
            : typeof result.url === "string"
              ? result.url
              : "";

      const attemptId = String(
        attempt.id ||
        result.attempt_id ||
        result.id ||
        ""
      );

      if (!composerUrl) {
        throw new Error(
          "The server did not return a device composer URL."
        );
      }

      if (!attemptId) {
        throw new Error(
          "The server did not return a delivery-attempt ID. The composer was not opened."
        );
      }

      const parsedUrl = new URL(composerUrl);

      const allowedProtocols = ["sms:", "https:"];

      if (!allowedProtocols.includes(parsedUrl.protocol)) {
        throw new Error("The server returned an unsupported composer URL.");
      }

      if (
        notification.channel === "whatsapp" &&
        parsedUrl.hostname !== "wa.me"
      ) {
        throw new Error("The server returned an unexpected WhatsApp URL.");
      }

      composerWindow.location.href = composerUrl;

      setActiveAttempts((previous) => ({
        ...previous,
        [notification.id]: attemptId,
      }));

      try {
        await apiRequest(
          `/api/v1/trailer/attempts/${attemptId}/opened${query}`,
          {
            method: "POST",
            body: JSON.stringify({}),
          }
        );
      } catch {
        /*
         * The composer may already be open.
         * Do not represent this as successful delivery.
         */
      }

      await loadData(true);

      notify(
        "Composer opened. Review the recipient and message, then send it manually."
      );
    } catch (err) {
      composerWindow.close();
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDeviceMessageSubmitted(
    notification: TrailerNotification
  ) {
    const attemptId = activeAttempts[notification.id];

    if (!attemptId) {
      setError(
        "No active delivery attempt is available in this session. Open the composer again before confirming submission."
      );
      return;
    }

    if (
      !window.confirm(
        "Confirm that you manually pressed Send in your messaging application? TRAILER will record submission, not confirmed delivery."
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/attempts/${attemptId}/submitted${query}`,
        {
          method: "POST",
          body: JSON.stringify({
            confirm_sent: true,
          }),
        }
      );

      setActiveAttempts((previous) => {
        const updated = { ...previous };
        delete updated[notification.id];
        return updated;
      });

      await loadData(true);

      notify(
        "Manual submission recorded. Delivery has not been independently confirmed."
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelNotification(
    notification: TrailerNotification
  ) {
    if (!window.confirm("Cancel this notification?")) return;

    setSubmitting(true);
    setError("");

    try {
      await apiRequest(
        `/api/v1/trailer/notifications${query}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            id: notification.id,
            status: "cancelled",
          }),
        }
      );

      await loadData(true);
      notify("Notification cancellation requested.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function renderHeader() {
    return (
      <div className="trailer-header">
        <div>
          <div className="trailer-eyebrow">
            ARQLIQUE COMMUNICATION PLATFORM
          </div>

          <h1>TRAILER</h1>

          <p>
            Centralised notification orchestration, managed email,
            client-owned email connections and communication
            management across the ARQLIQUE ecosystem.
          </p>
        </div>

        <div className="trailer-header-actions">
          <button
            className="trailer-button trailer-button-secondary"
            onClick={() => loadData(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing..." : "↻ Refresh"}
          </button>

          <button
            className="trailer-button trailer-button-primary"
            onClick={() => setShowNotificationForm(true)}
          >
            + New notification
          </button>
        </div>
      </div>
    );
  }

  function renderNavigation() {
    return (
      <div className="trailer-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`trailer-tab ${
              activeTab === tab.id ? "active" : ""
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.icon}</span>
            {tab.label}

            {tab.id === "notifications" &&
              pendingNotifications > 0 && (
                <span className="trailer-tab-count">
                  {pendingNotifications}
                </span>
              )}
          </button>
        ))}
      </div>
    );
  }

  function renderOverview() {
    return (
      <>
        <div className="trailer-welcome-card">
          <div>
            <span className="trailer-welcome-label">
              COMMUNICATION ORCHESTRATION
            </span>

            <h2>Every important message, coordinated.</h2>

            <p>
              Manage notifications and email delivery across
              ARQLIQUE products from one central communication
              workspace.
            </p>

            <button
              className="trailer-button trailer-button-light"
              onClick={() => setShowNotificationForm(true)}
            >
              Create notification <span>→</span>
            </button>
          </div>

          <div className="trailer-welcome-symbol">T</div>
        </div>

        <div className="trailer-metrics-grid">
          <Metric
            label="Notifications"
            value={formatNumber(totalNotifications)}
            detail="Total workspace records"
            icon="◉"
          />

          <Metric
            label="Delivered"
            value={formatNumber(deliveredNotifications)}
            detail="Confirmed delivery records"
            icon="✓"
          />

          <Metric
            label="Pending"
            value={formatNumber(pendingNotifications)}
            detail="Awaiting further processing"
            icon="◷"
          />

          <Metric
            label="Failed"
            value={formatNumber(failedNotifications)}
            detail="Failed notification records"
            icon="!"
          />
        </div>

        <div className="trailer-dashboard-grid">
          <section className="trailer-panel">
            <div className="trailer-panel-heading">
              <div>
                <h3>Recent notifications</h3>
                <p>Latest communication records</p>
              </div>

              <button
                className="trailer-text-button"
                onClick={() => setActiveTab("notifications")}
              >
                View all →
              </button>
            </div>

            {notifications.length === 0 ? (
              <EmptyState
                title="No notifications yet"
                description="Create your first notification to begin using TRAILER."
                action="Create notification"
                onAction={() => setShowNotificationForm(true)}
              />
            ) : (
              <div className="trailer-list">
                {notifications.slice(0, 6).map((item) => (
                  <div className="trailer-list-row" key={item.id}>
                    <div className="trailer-list-avatar">
                      {item.channel === "email"
                        ? "✉"
                        : item.channel === "sms"
                          ? "▣"
                          : item.channel === "whatsapp"
                            ? "◉"
                            : "●"}
                    </div>

                    <div className="trailer-list-main">
                      <strong>
                        {item.subject ||
                          item.recipient_name ||
                          "Notification"}
                      </strong>

                      <small>
                        {channelLabel(item.channel)} ·{" "}
                        {formatDate(item.created_at)}
                      </small>
                    </div>

                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="trailer-panel">
            <div className="trailer-panel-heading">
              <div>
                <h3>Channel activity</h3>
                <p>Notification records by channel</p>
              </div>
            </div>

            <div className="trailer-activity-list">
              {[
                {
                  name: "Email",
                  description: "Managed email records",
                  count: emailNotifications,
                  icon: "✉",
                },
                {
                  name: "SMS",
                  description: "Device-assisted messaging",
                  count: smsNotifications,
                  icon: "▣",
                },
                {
                  name: "WhatsApp",
                  description: "Device-assisted messaging",
                  count: whatsappNotifications,
                  icon: "◉",
                },
                {
                  name: "Templates",
                  description: "Reusable communication content",
                  count: templates.length,
                  icon: "▤",
                },
              ].map((item) => (
                <div className="trailer-activity-item" key={item.name}>
                  <div className="trailer-activity-icon">
                    {item.icon}
                  </div>

                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.description}</small>
                  </div>

                  <b>{formatNumber(item.count)}</b>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="trailer-panel">
          <div className="trailer-panel-heading">
            <div>
              <h3>Communication infrastructure</h3>
              <p>Current workspace configuration</p>
            </div>
          </div>

          <div className="trailer-metrics-grid">
            <Metric
              label="Email connections"
              value={connections.length}
              detail="Configured sender connections"
              icon="↗"
            />

            <Metric
              label="Active connections"
              value={
                connections.filter((item) => item.status === "active")
                  .length
              }
              detail="Connections marked active"
              icon="✓"
            />

            <Metric
              label="Channel preferences"
              value={preferences.length}
              detail="Recipient preference records"
              icon="◎"
            />
          </div>
        </section>
      </>
    );
  }

  function renderNotifications() {
    return (
      <section className="trailer-panel">
        <div className="trailer-panel-heading">
          <div>
            <h2>Notification management</h2>
            <p>
              Create, inspect and manage communication requests
              across supported channels.
            </p>
          </div>

          <button
            className="trailer-button trailer-button-primary"
            onClick={() => setShowNotificationForm(true)}
          >
            + New notification
          </button>
        </div>

        <div className="trailer-toolbar">
          <label className="trailer-filter">
            <span>Status</span>

            <select
              value={notificationFilter}
              onChange={(event) =>
                setNotificationFilter(event.target.value)
              }
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="queued">Queued</option>
              <option value="prepared">Prepared</option>
              <option value="composer_opened">Composer opened</option>
              <option value="submitted">Submitted</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>

          <input
            className="trailer-search"
            placeholder="Search recipient, subject or message..."
            value={notificationSearch}
            onChange={(event) =>
              setNotificationSearch(event.target.value)
            }
          />
        </div>

        {visibleNotifications.length === 0 ? (
          <EmptyState
            title="No matching notifications"
            description="There are no notification records matching the current filters."
            action="Create notification"
            onAction={() => setShowNotificationForm(true)}
          />
        ) : (
          <div className="trailer-table-wrap">
            <table className="trailer-table">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Channel</th>
                  <th>Product</th>
                  <th>Created</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {visibleNotifications.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        {item.recipient_name || "Recipient"}
                      </strong>

                      <small>
                        {item.recipient_email ||
                          item.recipient_phone ||
                          item.subject ||
                          "No additional contact"}
                      </small>
                    </td>

                    <td>{channelLabel(item.channel)}</td>

                    <td>
                      <span className="trailer-capitalize">
                        {item.source_product || "—"}
                      </span>
                    </td>

                    <td>{formatDate(item.created_at)}</td>

                    <td>
                      <StatusBadge status={item.status} />
                    </td>

                    <td>
                      <div className="trailer-action-group">
                        <button
                          className="trailer-text-button"
                          onClick={() =>
                            setSelectedNotification(item.id)
                          }
                        >
                          Details
                        </button>

                        {item.channel === "email" &&
                          ["draft", "queued", "prepared", "failed"].includes(
                            item.status
                          ) && (
                            <button
                              className="trailer-text-button"
                              disabled={submitting}
                              onClick={() => sendManagedEmail(item)}
                            >
                              Send email
                            </button>
                          )}

                        {["sms", "whatsapp"].includes(item.channel) &&
                          ["draft", "queued", "prepared"].includes(
                            item.status
                          ) && (
                            <button
                              className="trailer-text-button"
                              disabled={submitting}
                              onClick={() => prepareDeviceMessage(item)}
                            >
                              Open composer
                            </button>
                          )}

                        {["sms", "whatsapp"].includes(item.channel) &&
                          item.status === "composer_opened" &&
                          activeAttempts[item.id] && (
                            <button
                              className="trailer-text-button"
                              disabled={submitting}
                              onClick={() =>
                                confirmDeviceMessageSubmitted(item)
                              }
                            >
                              Confirm submitted
                            </button>
                          )}

                        {["draft", "queued"].includes(item.status) && (
                          <button
                            className="trailer-text-button danger"
                            disabled={submitting}
                            onClick={() => cancelNotification(item)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  function renderEmail() {
    const emailRows = notifications.filter(
      (item) => item.channel === "email"
    );

    return (
      <>
        <section className="trailer-creative-banner">
          <div>
            <span className="trailer-eyebrow">
              MANAGED TRANSACTIONAL EMAIL
            </span>

            <h2>Email Delivery</h2>

            <p>
              Send approved transactional emails using the
              ARQLIQUE-managed email infrastructure.
            </p>
          </div>

          <div className="trailer-creative-actions">
            <button
              className="trailer-button trailer-button-secondary"
              onClick={() => setActiveTab("connections")}
            >
              Email connections
            </button>

            <button
              className="trailer-button trailer-button-primary"
              onClick={() => {
                setNotificationForm((previous) => ({
                  ...previous,
                  channel: "email",
                }));

                setShowNotificationForm(true);
              }}
            >
              + Compose email
            </button>
          </div>
        </section>

        <div className="trailer-metrics-grid">
          <Metric
            label="Email records"
            value={emailRows.length}
            detail="Email notification requests"
            icon="✉"
          />

          <Metric
            label="Sent"
            value={
              emailRows.filter((item) =>
                ["sent", "delivered"].includes(item.status)
              ).length
            }
            detail="Submitted or delivered"
            icon="↗"
          />

          <Metric
            label="Delivered"
            value={
              emailRows.filter((item) => item.status === "delivered")
                .length
            }
            detail="Confirmed delivery records"
            icon="✓"
          />

          <Metric
            label="Failed"
            value={
              emailRows.filter((item) => item.status === "failed")
                .length
            }
            detail="Failed email requests"
            icon="!"
          />
        </div>

        <section className="trailer-panel">
          <div className="trailer-panel-heading">
            <div>
              <h3>Managed email queue</h3>
              <p>Email records available for managed delivery.</p>
            </div>
          </div>

          {emailRows.length === 0 ? (
            <EmptyState
              title="No email notifications"
              description="Create an email notification to begin using managed email delivery."
              action="Compose email"
              onAction={() => {
                setNotificationForm((previous) => ({
                  ...previous,
                  channel: "email",
                }));

                setShowNotificationForm(true);
              }}
            />
          ) : (
            <div className="trailer-table-wrap">
              <table className="trailer-table">
                <thead>
                  <tr>
                    <th>Recipient</th>
                    <th>Subject</th>
                    <th>Created</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {emailRows.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>
                          {item.recipient_name || "Recipient"}
                        </strong>
                        <small>{item.recipient_email}</small>
                      </td>

                      <td>{item.subject || "No subject"}</td>

                      <td>{formatDate(item.created_at)}</td>

                      <td>
                        <StatusBadge status={item.status} />
                      </td>

                      <td>
                        {["draft", "queued", "prepared", "failed"].includes(
                          item.status
                        ) ? (
                          <button
                            className="trailer-button trailer-button-primary"
                            disabled={submitting}
                            onClick={() => sendManagedEmail(item)}
                          >
                            Send email
                          </button>
                        ) : (
                          <span className="trailer-muted">
                            No action
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="trailer-information-note">
          <strong>Delivery status distinction</strong>
          <p>
            A successful email provider submission is not the same
            as confirmed delivery. Delivery confirmation requires
            the provider's delivery event to be processed.
          </p>
        </div>
      </>
    );
  }

  function renderConnections() {
    return (
      <section className="trailer-panel">
        <div className="trailer-panel-heading">
          <div>
            <h2>Email connections</h2>
            <p>
              Configure sender identities and client-owned email
              infrastructure.
            </p>
          </div>

          <button
            className="trailer-button trailer-button-primary"
            onClick={() => setShowConnectionForm(true)}
          >
            + Add connection
          </button>
        </div>

        {connections.length === 0 ? (
          <EmptyState
            title="No email connections"
            description="Configure a client-owned email sender to begin managing external email infrastructure."
            action="Add email connection"
            onAction={() => setShowConnectionForm(true)}
          />
        ) : (
          <div className="trailer-card-grid">
            {connections.map((connection) => (
              <div
                className="trailer-entity-card"
                key={connection.id}
              >
                <div className="trailer-entity-card-top">
                  <div className="trailer-entity-avatar">✉</div>
                  <StatusBadge status={connection.status} />
                </div>

                <h3>{connection.connection_name}</h3>

                <p>
                  {connection.sender_email ||
                    "Sender address not configured"}
                </p>

                <div className="trailer-connection-details">
                  <span>
                    Provider: {connection.provider_type.toUpperCase()}
                  </span>

                  {connection.host && (
                    <span>Host: {connection.host}</span>
                  )}

                  {connection.port && (
                    <span>Port: {connection.port}</span>
                  )}
                </div>

                <div className="trailer-entity-card-footer">
                  <span>
                    {connection.verified_at
                      ? `Verified ${formatDate(connection.verified_at)}`
                      : "Verification pending"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="trailer-information-note">
          <strong>Credential security</strong>
          <p>
            Email credentials must be stored encrypted on the
            server. Never paste SMTP passwords, API keys or private
            credentials into this frontend configuration form.
            Connection testing and credential management require
            the secure backend credential workflow.
          </p>
        </div>
      </section>
    );
  }

  function renderTemplates() {
    return (
      <section className="trailer-panel">
        <div className="trailer-panel-heading">
          <div>
            <h2>Communication templates</h2>
            <p>
              Create reusable messages for product notifications
              and transactional communication.
            </p>
          </div>

          <button
            className="trailer-button trailer-button-primary"
            onClick={() => setShowTemplateForm(true)}
          >
            + New template
          </button>
        </div>

        {templates.length === 0 ? (
          <EmptyState
            title="No templates available"
            description="Create reusable email, SMS, WhatsApp or in-app communication templates."
            action="Create template"
            onAction={() => setShowTemplateForm(true)}
          />
        ) : (
          <div className="trailer-card-grid">
            {templates.map((template) => (
              <div className="trailer-entity-card" key={template.id}>
                <div className="trailer-entity-card-top">
                  <div className="trailer-entity-avatar">▤</div>

                  <StatusBadge
                    status={
                      template.is_active ? "active" : "disabled"
                    }
                  />
                </div>

                <h3>{template.name}</h3>

                <p>
                  {template.description ||
                    "No description provided."}
                </p>

                <div className="trailer-connection-details">
                  <span>
                    Channel: {channelLabel(template.channel)}
                  </span>

                  <span>
                    Product: {template.product || "General"}
                  </span>

                  <span>Key: {template.template_key}</span>
                </div>

                <div className="trailer-template-preview">
                  {template.content}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  function renderPreferences() {
    return (
      <section className="trailer-panel">
        <div className="trailer-panel-heading">
          <div>
            <h2>Recipient preferences</h2>
            <p>
              Manage channel preferences and consent records.
            </p>
          </div>

          <button
            className="trailer-button trailer-button-primary"
            onClick={() => setShowPreferenceForm(true)}
          >
            + Add preference
          </button>
        </div>

        {preferences.length === 0 ? (
          <EmptyState
            title="No preference records"
            description="Recipient channel preference records will appear here."
            action="Add preference"
            onAction={() => setShowPreferenceForm(true)}
          />
        ) : (
          <div className="trailer-table-wrap">
            <table className="trailer-table">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Channel</th>
                  <th>Enabled</th>
                  <th>Consent</th>
                  <th>Created</th>
                </tr>
              </thead>

              <tbody>
                {preferences.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        {item.recipient_email ||
                          item.recipient_phone ||
                          item.recipient_user_id ||
                          "Recipient"}
                      </strong>
                    </td>

                    <td>{channelLabel(item.channel)}</td>

                    <td>
                      <StatusBadge
                        status={
                          item.is_enabled ? "active" : "disabled"
                        }
                      />
                    </td>

                    <td>
                      <StatusBadge status={item.consent_status} />
                    </td>

                    <td>{formatDate(item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="trailer-information-note">
          <strong>Consent and communication controls</strong>
          <p>
            Unknown consent must not be treated as confirmed
            permission. Channel preferences and applicable consent
            requirements must be checked by the backend before
            sending messages.
          </p>
        </div>
      </section>
    );
  }

  function renderAnalytics() {
    const usageByChannel = channels.map((channel) => ({
      channel,
      count: usage
        .filter((item) => item.channel === channel)
        .reduce(
          (sum, item) => sum + Number(item.quantity || 0),
          0
        ),
    }));

    const totalUsage = usage.reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0
    );

    return (
      <>
        <section className="trailer-panel">
          <div className="trailer-panel-heading">
            <div>
              <h2>Usage and analytics</h2>
              <p>
                Workspace communication activity based on
                recorded usage events.
              </p>
            </div>

            <button
              className="trailer-button trailer-button-secondary"
              onClick={loadUsage}
            >
              ↻ Refresh analytics
            </button>
          </div>

          <div className="trailer-metrics-grid">
            <Metric
              label="Usage events"
              value={formatNumber(usage.length)}
              detail="Recorded usage entries"
              icon="▥"
            />

            <Metric
              label="Total quantity"
              value={formatNumber(totalUsage)}
              detail="Combined recorded quantities"
              icon="◉"
            />

            <Metric
              label="Notifications"
              value={formatNumber(totalNotifications)}
              detail="Notification records"
              icon="✉"
            />

            <Metric
              label="Email connections"
              value={formatNumber(connections.length)}
              detail="Configured connections"
              icon="↗"
            />
          </div>
        </section>

        <section className="trailer-panel">
          <div className="trailer-panel-heading">
            <div>
              <h3>Usage by channel</h3>
              <p>Recorded channel quantities</p>
            </div>
          </div>

          <div className="trailer-activity-list">
            {usageByChannel.map((item) => (
              <div
                className="trailer-activity-item"
                key={item.channel}
              >
                <div className="trailer-activity-icon">
                  {item.channel === "email"
                    ? "✉"
                    : item.channel === "sms"
                      ? "▣"
                      : item.channel === "whatsapp"
                        ? "◉"
                        : "●"}
                </div>

                <div>
                  <strong>{channelLabel(item.channel)}</strong>
                  <small>Recorded usage quantity</small>
                </div>

                <b>{formatNumber(item.count)}</b>
              </div>
            ))}
          </div>
        </section>

        <section className="trailer-panel">
          <div className="trailer-panel-heading">
            <div>
              <h3>Usage event records</h3>
              <p>Events returned by the TRAILER API</p>
            </div>
          </div>

          {usage.length === 0 ? (
            <EmptyState
              title="No usage records"
              description="Usage events will appear when supported communication operations are recorded."
            />
          ) : (
            <div className="trailer-table-wrap">
              <table className="trailer-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Product</th>
                    <th>Channel</th>
                    <th>Quantity</th>
                    <th>Date</th>
                  </tr>
                </thead>

                <tbody>
                  {usage.map((item, index) => (
                    <tr
                      key={`${item.id || item.created_at}-${index}`}
                    >
                      <td>{item.event_type || "Usage event"}</td>
                      <td>{item.product || "—"}</td>
                      <td>
                        {item.channel
                          ? channelLabel(item.channel)
                          : "—"}
                      </td>
                      <td>{formatNumber(item.quantity)}</td>
                      <td>{formatDate(item.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderModal(
    title: string,
    onClose: () => void,
    children: ReactNode
  ) {
    return (
      <div
        className="trailer-modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        <div className="trailer-modal">
          <div className="trailer-modal-header">
            <div>
              <span className="trailer-eyebrow">
                TRAILER WORKSPACE
              </span>

              <h2>{title}</h2>
            </div>

            <button
              className="trailer-modal-close"
              onClick={onClose}
              aria-label="Close"
            >
              ×
            </button>
          </div>

          {children}
        </div>
      </div>
    );
  }

  function renderForms() {
    return (
      <>
        {showNotificationForm &&
          renderModal(
            "Create notification",
            () => setShowNotificationForm(false),
            <form
              className="trailer-form"
              onSubmit={createNotification}
            >
              <label>
                Source product *

                <select
                  value={notificationForm.source_product}
                  onChange={(event) =>
                    setNotificationForm({
                      ...notificationForm,
                      source_product: event.target.value,
                    })
                  }
                >
                  {products.map((product) => (
                    <option key={product} value={product}>
                      {product.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Recipient name *

                <input
                  required
                  maxLength={160}
                  value={notificationForm.recipient_name}
                  onChange={(event) =>
                    setNotificationForm({
                      ...notificationForm,
                      recipient_name: event.target.value,
                    })
                  }
                  placeholder="Recipient's full name"
                />
              </label>

              <div className="trailer-form-grid">
                <label>
                  Recipient email

                  <input
                    type="email"
                    value={notificationForm.recipient_email}
                    onChange={(event) =>
                      setNotificationForm({
                        ...notificationForm,
                        recipient_email: event.target.value,
                      })
                    }
                    placeholder="recipient@example.com"
                  />
                </label>

                <label>
                  Recipient phone

                  <input
                    type="tel"
                    value={notificationForm.recipient_phone}
                    onChange={(event) =>
                      setNotificationForm({
                        ...notificationForm,
                        recipient_phone: event.target.value,
                      })
                    }
                    placeholder="+234..."
                  />
                </label>
              </div>

              <div className="trailer-form-grid">
                <label>
                  Communication channel *

                  <select
                    value={notificationForm.channel}
                    onChange={(event) =>
                      setNotificationForm({
                        ...notificationForm,
                        channel: event.target.value as Channel,
                      })
                    }
                  >
                    {channels.map((channel) => (
                      <option key={channel} value={channel}>
                        {channelLabel(channel)}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Priority

                  <select
                    value={notificationForm.priority}
                    onChange={(event) =>
                      setNotificationForm({
                        ...notificationForm,
                        priority: event.target.value,
                      })
                    }
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
              </div>

              <label>
                Subject

                <input
                  maxLength={250}
                  value={notificationForm.subject}
                  onChange={(event) =>
                    setNotificationForm({
                      ...notificationForm,
                      subject: event.target.value,
                    })
                  }
                  placeholder="Notification subject"
                />
              </label>

              <label>
                Message *

                <textarea
                  required
                  maxLength={10000}
                  rows={7}
                  value={notificationForm.message}
                  onChange={(event) =>
                    setNotificationForm({
                      ...notificationForm,
                      message: event.target.value,
                    })
                  }
                  placeholder="Write your notification message..."
                />
              </label>

              <div className="trailer-information-note">
                <strong>Draft first</strong>
                <p>
                  This action creates a notification draft. It does
                  not automatically send an email, SMS or WhatsApp
                  message.
                </p>
              </div>

              <div className="trailer-form-footer">
                <button
                  type="button"
                  className="trailer-button trailer-button-secondary"
                  onClick={() => setShowNotificationForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="trailer-button trailer-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Creating..." : "Create draft"}
                </button>
              </div>
            </form>
          )}

        {showTemplateForm &&
          renderModal(
            "Create communication template",
            () => setShowTemplateForm(false),
            <form
              className="trailer-form"
              onSubmit={createTemplate}
            >
              <label>
                Product *

                <select
                  value={templateForm.product}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      product: event.target.value,
                    })
                  }
                >
                  {products.map((product) => (
                    <option key={product} value={product}>
                      {product.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Template name *

                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={templateForm.name}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Fee reminder"
                />
              </label>

              <label>
                Template key *

                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={templateForm.template_key}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      template_key: event.target.value,
                    })
                  }
                  placeholder="fee_reminder"
                />
              </label>

              <label>
                Channel *

                <select
                  value={templateForm.channel}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      channel: event.target.value as Channel,
                    })
                  }
                >
                  {channels.map((channel) => (
                    <option key={channel} value={channel}>
                      {channelLabel(channel)}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Description

                <textarea
                  value={templateForm.description}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe the purpose of this template..."
                />
              </label>

              <label>
                Subject

                <input
                  value={templateForm.subject}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      subject: event.target.value,
                    })
                  }
                  placeholder="Email subject"
                />
              </label>

              <label>
                Template content *

                <textarea
                  required
                  rows={7}
                  value={templateForm.content}
                  onChange={(event) =>
                    setTemplateForm({
                      ...templateForm,
                      content: event.target.value,
                    })
                  }
                  placeholder="Hello {{recipient_name}}, ..."
                />
              </label>

              <div className="trailer-information-note">
                You can use placeholders such as{" "}
                <code>{"{{recipient_name}}"}</code> and{" "}
                <code>{"{{institution_name}}"}</code>. The
                backend must perform safe variable substitution.
              </div>

              <div className="trailer-form-footer">
                <button
                  type="button"
                  className="trailer-button trailer-button-secondary"
                  onClick={() => setShowTemplateForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="trailer-button trailer-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Saving..." : "Save template"}
                </button>
              </div>
            </form>
          )}

        {showConnectionForm &&
          renderModal(
            "Configure email connection",
            () => setShowConnectionForm(false),
            <form
              className="trailer-form"
              onSubmit={createEmailConnection}
            >
              <label>
                Connection name *

                <input
                  required
                  value={connectionForm.connection_name}
                  onChange={(event) =>
                    setConnectionForm({
                      ...connectionForm,
                      connection_name: event.target.value,
                    })
                  }
                  placeholder="School email server"
                />
              </label>

              <label>
                Provider type *

                <select
                  value={connectionForm.provider_type}
                  onChange={(event) =>
                    setConnectionForm({
                      ...connectionForm,
                      provider_type: event.target.value as
                        | "smtp"
                        | "api",
                    })
                  }
                >
                  <option value="api">Email API</option>
                  <option value="smtp">SMTP</option>
                </select>
              </label>

              <label>
                Sender name

                <input
                  value={connectionForm.sender_name}
                  onChange={(event) =>
                    setConnectionForm({
                      ...connectionForm,
                      sender_name: event.target.value,
                    })
                  }
                  placeholder="School Administration"
                />
              </label>

              <label>
                Sender email *

                <input
                  type="email"
                  required
                  value={connectionForm.sender_email}
                  onChange={(event) =>
                    setConnectionForm({
                      ...connectionForm,
                      sender_email: event.target.value,
                    })
                  }
                  placeholder="admin@example.com"
                />
              </label>

              {connectionForm.provider_type === "api" && (
                <label>
                  Provider identifier

                  <input
                    value={connectionForm.provider_id}
                    onChange={(event) =>
                      setConnectionForm({
                        ...connectionForm,
                        provider_id: event.target.value,
                      })
                    }
                    placeholder="Configured provider identifier"
                  />
                </label>
              )}

              {connectionForm.provider_type === "smtp" && (
                <>
                  <label>
                    SMTP host

                    <input
                      value={connectionForm.host}
                      onChange={(event) =>
                        setConnectionForm({
                          ...connectionForm,
                          host: event.target.value,
                        })
                      }
                      placeholder="smtp.example.com"
                    />
                  </label>

                  <div className="trailer-form-grid">
                    <label>
                      Port

                      <input
                        type="number"
                        min="1"
                        max="65535"
                        value={connectionForm.port}
                        onChange={(event) =>
                          setConnectionForm({
                            ...connectionForm,
                            port: event.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      Encryption

                      <select
                        value={connectionForm.encryption}
                        onChange={(event) =>
                          setConnectionForm({
                            ...connectionForm,
                            encryption: event.target.value,
                          })
                        }
                      >
                        <option value="starttls">STARTTLS</option>
                        <option value="tls">TLS</option>
                        <option value="none">None</option>
                      </select>
                    </label>
                  </div>
                </>
              )}

              <div className="trailer-warning-note">
                This form saves connection metadata only. It does
                not authenticate or activate the connection.
                Credentials must be registered through the
                encrypted backend credential workflow.
              </div>

              <div className="trailer-form-footer">
                <button
                  type="button"
                  className="trailer-button trailer-button-secondary"
                  onClick={() => setShowConnectionForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="trailer-button trailer-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Saving..." : "Save configuration"}
                </button>
              </div>
            </form>
          )}

        {showPreferenceForm &&
          renderModal(
            "Add recipient preference",
            () => setShowPreferenceForm(false),
            <form
              className="trailer-form"
              onSubmit={createPreference}
            >
              <label>
                Recipient email

                <input
                  type="email"
                  value={preferenceForm.recipient_email}
                  onChange={(event) =>
                    setPreferenceForm({
                      ...preferenceForm,
                      recipient_email: event.target.value,
                    })
                  }
                  placeholder="recipient@example.com"
                />
              </label>

              <label>
                Recipient phone

                <input
                  type="tel"
                  value={preferenceForm.recipient_phone}
                  onChange={(event) =>
                    setPreferenceForm({
                      ...preferenceForm,
                      recipient_phone: event.target.value,
                    })
                  }
                  placeholder="+234..."
                />
              </label>

              <label>
                Channel *

                <select
                  value={preferenceForm.channel}
                  onChange={(event) =>
                    setPreferenceForm({
                      ...preferenceForm,
                      channel: event.target.value as Channel,
                    })
                  }
                >
                  {channels.map((channel) => (
                    <option key={channel} value={channel}>
                      {channelLabel(channel)}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Consent status

                <select
                  value={preferenceForm.consent_status}
                  onChange={(event) =>
                    setPreferenceForm({
                      ...preferenceForm,
                      consent_status: event.target.value as
                        | "unknown"
                        | "granted"
                        | "withdrawn",
                    })
                  }
                >
                  <option value="unknown">Unknown</option>
                  <option value="granted">Granted</option>
                  <option value="withdrawn">Withdrawn</option>
                </select>
              </label>

              <label className="trailer-checkbox-label">
                <input
                  type="checkbox"
                  checked={preferenceForm.is_enabled}
                  onChange={(event) =>
                    setPreferenceForm({
                      ...preferenceForm,
                      is_enabled: event.target.checked,
                    })
                  }
                />

                Enable this channel preference
              </label>

              <div className="trailer-form-footer">
                <button
                  type="button"
                  className="trailer-button trailer-button-secondary"
                  onClick={() => setShowPreferenceForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="trailer-button trailer-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Saving..." : "Save preference"}
                </button>
              </div>
            </form>
          )}
      </>
    );
  }

  function renderNotificationDetails() {
    if (!selectedNotificationRecord) return null;

    const item = selectedNotificationRecord;
    const attemptId = activeAttempts[item.id];

    return renderModal(
      "Notification details",
      () => setSelectedNotification(""),
      <div className="trailer-detail-content">
        <div className="trailer-detail-grid">
          <div>
            <span>Recipient</span>
            <strong>{item.recipient_name || "—"}</strong>
          </div>

          <div>
            <span>Channel</span>
            <strong>{channelLabel(item.channel)}</strong>
          </div>

          <div>
            <span>Email</span>
            <strong>{item.recipient_email || "—"}</strong>
          </div>

          <div>
            <span>Phone</span>
            <strong>{item.recipient_phone || "—"}</strong>
          </div>

          <div>
            <span>Product</span>
            <strong>{item.source_product || "—"}</strong>
          </div>

          <div>
            <span>Status</span>
            <StatusBadge status={item.status} />
          </div>

          <div>
            <span>Created</span>
            <strong>{formatDate(item.created_at)}</strong>
          </div>

          <div>
            <span>Scheduled</span>
            <strong>{formatDate(item.scheduled_for)}</strong>
          </div>
        </div>

        <div className="trailer-detail-message">
          <span>Subject</span>
          <h3>{item.subject || "No subject"}</h3>

          <span>Message</span>
          <p>{item.message}</p>
        </div>

        <div className="trailer-information-note">
          <strong>Message status</strong>
          <p>
            A prepared message, an opened composer, a submitted
            message and a confirmed delivery are different events.
            TRAILER does not automatically treat manual submission
            as proof of delivery.
          </p>
        </div>

        <div className="trailer-form-footer">
          <button
            className="trailer-button trailer-button-secondary"
            onClick={() => setSelectedNotification("")}
          >
            Close
          </button>

          {item.channel === "email" &&
            ["draft", "queued", "prepared", "failed"].includes(
              item.status
            ) && (
              <button
                className="trailer-button trailer-button-primary"
                disabled={submitting}
                onClick={() => {
                  setSelectedNotification("");
                  void sendManagedEmail(item);
                }}
              >
                Send managed email
              </button>
            )}

          {["sms", "whatsapp"].includes(item.channel) &&
            ["draft", "queued", "prepared"].includes(item.status) && (
              <button
                className="trailer-button trailer-button-primary"
                disabled={submitting}
                onClick={() => {
                  setSelectedNotification("");
                  void prepareDeviceMessage(item);
                }}
              >
                Open device composer
              </button>
            )}

          {["sms", "whatsapp"].includes(item.channel) &&
            item.status === "composer_opened" &&
            attemptId && (
              <button
                className="trailer-button trailer-button-primary"
                disabled={submitting}
                onClick={() => {
                  setSelectedNotification("");
                  void confirmDeviceMessageSubmitted(item);
                }}
              >
                Confirm submitted
              </button>
            )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="trailer-page">
        <div className="trailer-loading">
          <div className="trailer-spinner" />
          <h2>Loading TRAILER</h2>
          <p>Connecting to your communication workspace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="trailer-page">
      {renderHeader()}

      {renderNavigation()}

      {error && (
        <div className="trailer-alert trailer-alert-error">
          <span>!</span>
          <p>{error}</p>

          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {success && (
        <div className="trailer-alert trailer-alert-success">
          <span>✓</span>
          <p>{success}</p>

          <button onClick={() => setSuccess("")}>×</button>
        </div>
      )}

      <main className="trailer-content">
        {activeTab === "overview" && renderOverview()}

        {activeTab === "notifications" && renderNotifications()}

        {activeTab === "email" && renderEmail()}

        {activeTab === "connections" && renderConnections()}

        {activeTab === "templates" && renderTemplates()}

        {activeTab === "preferences" && renderPreferences()}

        {activeTab === "analytics" && renderAnalytics()}
      </main>

      {renderForms()}

      {selectedNotificationRecord && renderNotificationDetails()}

      <footer className="trailer-footer">
        <span>ARQLIQUE TRAILER</span>
        <span>Communication Infrastructure</span>
      </footer>
    </div>
  );
}