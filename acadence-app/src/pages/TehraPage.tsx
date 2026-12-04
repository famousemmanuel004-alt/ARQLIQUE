import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api/client";
import { useWorkspace } from "../contexts/WorkspaceContext";
import "./tehra.css";

type Tab =
  | "overview"
  | "advertisers"
  | "campaigns"
  | "creatives"
  | "audiences"
  | "reviews"
  | "analytics";

type Advertiser = {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  institution_id?: string | null;
  created_at?: string;
};

type Campaign = {
  id: string;
  advertiser_id: string;
  name: string;
  description?: string | null;
  objective: string;
  status: string;
  budget_amount: number;
  daily_budget_amount?: number | null;
  currency: string;
  starts_at?: string | null;
  ends_at?: string | null;
  landing_url?: string | null;
  created_at?: string;
};

type Creative = {
  id: string;
  campaign_id: string;
  name: string;
  format: string;
  headline?: string | null;
  body?: string | null;
  call_to_action?: string | null;
  asset_url?: string | null;
  destination_url?: string | null;
  status: string;
  created_at?: string;
};

type Audience = {
  id: string;
  advertiser_id: string;
  name: string;
  description?: string | null;
  targeting_rules?: Record<string, unknown>;
  status: string;
};

type Review = {
  id: string;
  campaign_id: string;
  decision: string;
  submission_notes?: string | null;
  review_notes?: string | null;
  created_at?: string;
};

type DailyPerformance = {
  campaign_id?: string;
  advertiser_id?: string;
  campaign_name?: string;
  currency?: string;
  activity_date?: string;
  impressions?: number;
  clicks?: number;
  views?: number;
  engagements?: number;
  leads?: number;
  conversions?: number;
  total_events?: number;
};

type TehraResponse<T> = {
  data?: T;
  items?: T;
  advertisers?: T;
  campaigns?: T;
  creatives?: T;
  audiences?: T;
  reviews?: T;
  daily_performance?: T;
  count?: number;
  message?: string;
  error?: string;
};

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "◫" },
  { id: "advertisers", label: "Advertisers", icon: "◉" },
  { id: "campaigns", label: "Campaigns", icon: "▤" },
  { id: "creatives", label: "Creative Studio", icon: "✦" },
  { id: "audiences", label: "Audiences", icon: "◎" },
  { id: "reviews", label: "Reviews", icon: "✓" },
  { id: "analytics", label: "Analytics", icon: "▥" },
];

const objectives = [
  "awareness",
  "traffic",
  "engagement",
  "leads",
  "conversions",
];

const currencyOptions = ["NGN", "USD", "GBP", "EUR", "CAD"];

function extractArray<T>(
  response: unknown,
  possibleKeys: string[] = []
): T[] {
  if (Array.isArray(response)) {
    return response as T[];
  }

  if (!response || typeof response !== "object") {
    return [];
  }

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

function extractCreated<T>(response: unknown): T | null {
  if (!response || typeof response !== "object") {
    return null;
  }

  const record = response as Record<string, unknown>;

  if (record.data && typeof record.data === "object") {
    return record.data as T;
  }

  if (record.item && typeof record.item === "object") {
    return record.item as T;
  }

  if (record.advertiser && typeof record.advertiser === "object") {
    return record.advertiser as T;
  }

  if (record.campaign && typeof record.campaign === "object") {
    return record.campaign as T;
  }

  if (record.creative && typeof record.creative === "object") {
    return record.creative as T;
  }

  if (record.audience && typeof record.audience === "object") {
    return record.audience as T;
  }

  return record as T;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Something went wrong. Please try again.";
}

function formatMoney(value: number | string, currency = "NGN") {
  const amount = Number(value || 0);

  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function formatDate(value?: string | null) {
  if (!value) return "Not scheduled";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function StatusBadge({ status }: { status?: string }) {
  const normalized = (status || "unknown").toLowerCase();

  return (
    <span className={`tehra-status tehra-status-${normalized}`}>
      <span className="tehra-status-dot" />
      {normalized.replaceAll("_", " ")}
    </span>
  );
}

export default function TehraPage() {
  const { workspace } = useWorkspace();

  const institutionId = workspace?.institutionId || null;

  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [performance, setPerformance] = useState<DailyPerformance[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showAdvertiserForm, setShowAdvertiserForm] = useState(false);
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [showCreativeForm, setShowCreativeForm] = useState(false);
  const [showAudienceForm, setShowAudienceForm] = useState(false);
  const [showGenerateForm, setShowGenerateForm] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);

  const [selectedCampaign, setSelectedCampaign] = useState("");
  const [selectedAdvertiser, setSelectedAdvertiser] = useState("");
  const [analyticsStart, setAnalyticsStart] = useState("");
  const [analyticsEnd, setAnalyticsEnd] = useState("");

  const [advertiserForm, setAdvertiserForm] = useState({
    name: "",
    description: "",
  });

  const [campaignForm, setCampaignForm] = useState({
    advertiser_id: "",
    name: "",
    description: "",
    objective: "awareness",
    budget_amount: "0",
    daily_budget_amount: "",
    currency: "NGN",
    starts_at: "",
    ends_at: "",
    landing_url: "",
  });

  const [creativeForm, setCreativeForm] = useState({
    campaign_id: "",
    name: "",
    format: "text",
    headline: "",
    body: "",
    call_to_action: "",
    asset_url: "",
    destination_url: "",
  });

  const [audienceForm, setAudienceForm] = useState({
    advertiser_id: "",
    name: "",
    description: "",
    targeting_rules: "{}",
  });

  const [generateForm, setGenerateForm] = useState({
    brief: "",
    format: "text",
    audience: "",
    tone: "professional",
  });

  const [generatedCopy, setGeneratedCopy] = useState("");

  const [reviewForm, setReviewForm] = useState({
    campaign_id: "",
    submission_notes: "",
  });

  const [assignmentForm, setAssignmentForm] = useState({
    campaign_id: "",
    audience_id: "",
  });

  const [showAssignmentForm, setShowAssignmentForm] = useState(false);

  const activeAdvertiser = useMemo(
    () => advertisers.find((item) => item.id === selectedAdvertiser),
    [advertisers, selectedAdvertiser]
  );

  const selectedCampaignRecord = useMemo(
    () => campaigns.find((item) => item.id === selectedCampaign),
    [campaigns, selectedCampaign]
  );

  const totalBudget = useMemo(
    () =>
      campaigns.reduce(
        (sum, campaign) => sum + Number(campaign.budget_amount || 0),
        0
      ),
    [campaigns]
  );

  const pendingCampaigns = campaigns.filter(
    (campaign) => campaign.status === "pending_review"
  ).length;

  const totalEvents = performance.reduce(
    (sum, row) => sum + Number(row.total_events || 0),
    0
  );

  const totalImpressions = performance.reduce(
    (sum, row) => sum + Number(row.impressions || 0),
    0
  );

  const totalClicks = performance.reduce(
    (sum, row) => sum + Number(row.clicks || 0),
    0
  );

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const [
        advertiserResponse,
        campaignResponse,
        creativeResponse,
        audienceResponse,
        reviewResponse,
      ] = await Promise.all([
        apiRequest<TehraResponse<Advertiser[]>>(
          "/api/v1/tehra/advertisers"
        ),
        apiRequest<TehraResponse<Campaign[]>>(
          "/api/v1/tehra/campaigns"
        ),
        apiRequest<TehraResponse<Creative[]>>(
          "/api/v1/tehra/creatives"
        ),
        apiRequest<TehraResponse<Audience[]>>(
          "/api/v1/tehra/audiences"
        ),
        apiRequest<TehraResponse<Review[]>>(
          "/api/v1/tehra/reviews"
        ),
      ]);

      const advertiserRows = extractArray<Advertiser>(
        advertiserResponse,
        ["advertisers"]
      );

      const campaignRows = extractArray<Campaign>(
        campaignResponse,
        ["campaigns"]
      );

      const creativeRows = extractArray<Creative>(
        creativeResponse,
        ["creatives"]
      );

      const audienceRows = extractArray<Audience>(
        audienceResponse,
        ["audiences"]
      );

      const reviewRows = extractArray<Review>(
        reviewResponse,
        ["reviews"]
      );

      setAdvertisers(advertiserRows);
      setCampaigns(campaignRows);
      setCreatives(creativeRows);
      setAudiences(audienceRows);
      setReviews(reviewRows);

      if (!selectedAdvertiser && advertiserRows.length) {
        setSelectedAdvertiser(advertiserRows[0].id);
      }

      if (!campaignForm.advertiser_id && advertiserRows.length) {
        setCampaignForm((previous) => ({
          ...previous,
          advertiser_id: advertiserRows[0].id,
        }));
      }

      if (!audienceForm.advertiser_id && advertiserRows.length) {
        setAudienceForm((previous) => ({
          ...previous,
          advertiser_id: advertiserRows[0].id,
        }));
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    selectedAdvertiser,
    campaignForm.advertiser_id,
    audienceForm.advertiser_id,
  ]);

  const loadAnalytics = useCallback(async () => {
    setError("");

    try {
      const params = new URLSearchParams();

      if (selectedAdvertiser) {
        params.set("advertiser_id", selectedAdvertiser);
      }

      if (selectedCampaign) {
        params.set("campaign_id", selectedCampaign);
      }

      if (analyticsStart) {
        params.set("start_date", analyticsStart);
      }

      if (analyticsEnd) {
        params.set("end_date", analyticsEnd);
      }

      const query = params.toString();

      const response = await apiRequest<
        TehraResponse<DailyPerformance[]>
      >(
        `/api/v1/tehra/analytics/daily${query ? `?${query}` : ""}`
      );

      setPerformance(
        extractArray<DailyPerformance>(response, [
          "daily_performance",
        ])
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setPerformance([]);
    }
  }, [
    selectedAdvertiser,
    selectedCampaign,
    analyticsStart,
    analyticsEnd,
  ]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (activeTab === "analytics") {
      loadAnalytics();
    }
  }, [activeTab, loadAnalytics]);

  function notify(message: string) {
    setSuccess(message);

    window.setTimeout(() => {
      setSuccess("");
    }, 4500);
  }

  async function createAdvertiser(event: React.FormEvent) {
    event.preventDefault();

    if (advertiserForm.name.trim().length < 2) {
      setError("Enter an advertiser name.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const payload: Record<string, unknown> = {
        name: advertiserForm.name.trim(),
        description: advertiserForm.description.trim() || undefined,
      };

      if (institutionId) {
        payload.institution_id = institutionId;
      }

      await apiRequest("/api/v1/tehra/advertisers", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setAdvertiserForm({ name: "", description: "" });
      setShowAdvertiserForm(false);

      await loadData(true);
      notify("Advertiser created successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createCampaign(event: React.FormEvent) {
    event.preventDefault();

    if (!campaignForm.advertiser_id) {
      setError("Select an advertiser first.");
      return;
    }

    if (campaignForm.name.trim().length < 2) {
      setError("Campaign name must contain at least two characters.");
      return;
    }

    if (
      campaignForm.starts_at &&
      campaignForm.ends_at &&
      new Date(campaignForm.ends_at) <=
        new Date(campaignForm.starts_at)
    ) {
      setError("Campaign end date must be after its start date.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const payload = {
        advertiser_id: campaignForm.advertiser_id,
        name: campaignForm.name.trim(),
        description: campaignForm.description.trim() || undefined,
        objective: campaignForm.objective,
        budget_amount: Number(campaignForm.budget_amount || 0),
        daily_budget_amount:
          campaignForm.daily_budget_amount === ""
            ? undefined
            : Number(campaignForm.daily_budget_amount),
        currency: campaignForm.currency,
        starts_at: campaignForm.starts_at
          ? new Date(campaignForm.starts_at).toISOString()
          : undefined,
        ends_at: campaignForm.ends_at
          ? new Date(campaignForm.ends_at).toISOString()
          : undefined,
        landing_url: campaignForm.landing_url.trim() || undefined,
      };

      await apiRequest("/api/v1/tehra/campaigns", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setShowCampaignForm(false);

      setCampaignForm((previous) => ({
        ...previous,
        name: "",
        description: "",
        budget_amount: "0",
        daily_budget_amount: "",
        starts_at: "",
        ends_at: "",
        landing_url: "",
      }));

      await loadData(true);
      notify("Campaign draft created successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createCreative(event: React.FormEvent) {
    event.preventDefault();

    if (!creativeForm.campaign_id) {
      setError("Select a campaign.");
      return;
    }

    if (creativeForm.name.trim().length < 2) {
      setError("Creative name must contain at least two characters.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const payload = {
        campaign_id: creativeForm.campaign_id,
        name: creativeForm.name.trim(),
        format: creativeForm.format,
        headline: creativeForm.headline.trim() || undefined,
        body: creativeForm.body.trim() || undefined,
        call_to_action:
          creativeForm.call_to_action.trim() || undefined,
        asset_url: creativeForm.asset_url.trim() || undefined,
        destination_url:
          creativeForm.destination_url.trim() || undefined,
      };

      await apiRequest("/api/v1/tehra/creatives", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setShowCreativeForm(false);

      setCreativeForm({
        campaign_id: "",
        name: "",
        format: "text",
        headline: "",
        body: "",
        call_to_action: "",
        asset_url: "",
        destination_url: "",
      });

      await loadData(true);
      notify("Creative draft saved.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function createAudience(event: React.FormEvent) {
    event.preventDefault();

    if (!audienceForm.advertiser_id) {
      setError("Select an advertiser.");
      return;
    }

    if (audienceForm.name.trim().length < 2) {
      setError("Audience name must contain at least two characters.");
      return;
    }

    let targetingRules: Record<string, unknown>;

    try {
      const parsed = JSON.parse(audienceForm.targeting_rules);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        throw new Error("Targeting rules must be a JSON object.");
      }

      targetingRules = parsed;
    } catch (err) {
      setError(getErrorMessage(err));
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest("/api/v1/tehra/audiences", {
        method: "POST",
        body: JSON.stringify({
          advertiser_id: audienceForm.advertiser_id,
          name: audienceForm.name.trim(),
          description: audienceForm.description.trim() || undefined,
          targeting_rules: targetingRules,
        }),
      });

      setShowAudienceForm(false);

      setAudienceForm((previous) => ({
        ...previous,
        name: "",
        description: "",
        targeting_rules: "{}",
      }));

      await loadData(true);
      notify("Audience created successfully.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function assignAudience(event: React.FormEvent) {
    event.preventDefault();

    if (!assignmentForm.campaign_id || !assignmentForm.audience_id) {
      setError("Choose both a campaign and an audience.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest("/api/v1/tehra/campaign-audiences", {
        method: "POST",
        body: JSON.stringify(assignmentForm),
      });

      setShowAssignmentForm(false);
      setAssignmentForm({ campaign_id: "", audience_id: "" });

      notify("Audience assigned to campaign.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function generateCreative(event: React.FormEvent) {
    event.preventDefault();

    if (!institutionId) {
      setError(
        "Creative generation currently requires an institution workspace."
      );
      return;
    }

    if (generateForm.brief.trim().length < 5) {
      setError("Enter a more detailed creative brief.");
      return;
    }

    setSubmitting(true);
    setError("");
    setGeneratedCopy("");

    try {
      const response = await apiRequest<unknown>(
        "/api/v1/tehra/creatives/generate",
        {
          method: "POST",
          body: JSON.stringify({
            institution_id: institutionId,
            brief: generateForm.brief.trim(),
            format: generateForm.format,
            audience: generateForm.audience.trim() || undefined,
            tone: generateForm.tone,
          }),
        }
      );

      setGeneratedCopy(
        typeof response === "string"
          ? response
          : JSON.stringify(response, null, 2)
      );

      notify("Creative generation request completed.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCampaignReview(event: React.FormEvent) {
    event.preventDefault();

    if (!reviewForm.campaign_id) {
      setError("Choose a campaign.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      await apiRequest("/api/v1/tehra/reviews", {
        method: "POST",
        body: JSON.stringify({
          campaign_id: reviewForm.campaign_id,
          submission_notes:
            reviewForm.submission_notes.trim() || undefined,
        }),
      });

      setShowReviewForm(false);
      setReviewForm({
        campaign_id: "",
        submission_notes: "",
      });

      await loadData(true);
      notify("Campaign submitted for review.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function renderHeader() {
    return (
      <div className="tehra-header">
        <div>
          <div className="tehra-eyebrow">ARQLIQUE WORKSPACE</div>

          <h1>TEHRA</h1>

          <p>
            Advertising campaign management, creative development,
            audience planning and performance intelligence.
          </p>
        </div>

        <div className="tehra-header-actions">
          <button
            className="tehra-button tehra-button-secondary"
            onClick={() => loadData(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing..." : "↻ Refresh"}
          </button>

          <button
            className="tehra-button tehra-button-primary"
            onClick={() => setShowCampaignForm(true)}
          >
            + New campaign
          </button>
        </div>
      </div>
    );
  }

  function renderNavigation() {
    return (
      <div className="tehra-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tehra-tab ${
              activeTab === tab.id ? "active" : ""
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.icon}</span>
            {tab.label}

            {tab.id === "reviews" && pendingCampaigns > 0 && (
              <span className="tehra-tab-count">
                {pendingCampaigns}
              </span>
            )}
          </button>
        ))}
      </div>
    );
  }

  function renderMetric(
    label: string,
    value: string | number,
    detail: string,
    icon: string
  ) {
    return (
      <div className="tehra-metric">
        <div className="tehra-metric-top">
          <span>{label}</span>
          <div className="tehra-metric-icon">{icon}</div>
        </div>

        <strong>{value}</strong>

        <small>{detail}</small>
      </div>
    );
  }

  function renderOverview() {
    return (
      <>
        <div className="tehra-welcome-card">
          <div>
            <span className="tehra-welcome-label">
              CAMPAIGN MANAGEMENT
            </span>

            <h2>Your advertising command centre.</h2>

            <p>
              Organise advertisers, prepare campaigns, develop
              creative content and monitor available campaign
              performance data.
            </p>

            <button
              className="tehra-button tehra-button-light"
              onClick={() => setShowCampaignForm(true)}
            >
              Create a campaign <span>→</span>
            </button>
          </div>

          <div className="tehra-welcome-symbol">T</div>
        </div>

        <div className="tehra-metrics-grid">
          {renderMetric(
            "Advertisers",
            advertisers.length,
            "Available advertiser profiles",
            "◉"
          )}

          {renderMetric(
            "Campaigns",
            campaigns.length,
            "Campaign records",
            "▤"
          )}

          {renderMetric(
            "Campaign budget",
            formatMoney(totalBudget),
            "Combined configured budgets",
            "₦"
          )}

          {renderMetric(
            "Pending reviews",
            pendingCampaigns,
            "Campaigns awaiting review",
            "✓"
          )}
        </div>

        <div className="tehra-dashboard-grid">
          <section className="tehra-panel">
            <div className="tehra-panel-heading">
              <div>
                <h3>Recent campaigns</h3>
                <p>Your latest campaign records</p>
              </div>

              <button
                className="tehra-text-button"
                onClick={() => setActiveTab("campaigns")}
              >
                View all →
              </button>
            </div>

            {campaigns.length === 0 ? (
              <EmptyState
                title="No campaigns yet"
                description="Create your first campaign to get started."
                action="Create campaign"
                onAction={() => setShowCampaignForm(true)}
              />
            ) : (
              <div className="tehra-list">
                {campaigns.slice(0, 5).map((campaign) => (
                  <div className="tehra-list-row" key={campaign.id}>
                    <div className="tehra-list-avatar">
                      {campaign.name.charAt(0).toUpperCase()}
                    </div>

                    <div className="tehra-list-main">
                      <strong>{campaign.name}</strong>
                      <small>
                        {campaign.objective} ·{" "}
                        {formatMoney(
                          campaign.budget_amount,
                          campaign.currency
                        )}
                      </small>
                    </div>

                    <StatusBadge status={campaign.status} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="tehra-panel">
            <div className="tehra-panel-heading">
              <div>
                <h3>Workspace activity</h3>
                <p>Current workspace records</p>
              </div>
            </div>

            <div className="tehra-activity-list">
              <ActivityItem
                icon="◉"
                title="Advertisers"
                value={advertisers.length}
                description="Advertiser profiles available"
              />

              <ActivityItem
                icon="✦"
                title="Creative drafts"
                value={creatives.length}
                description="Creative records created"
              />

              <ActivityItem
                icon="◎"
                title="Audiences"
                value={audiences.length}
                description="Audience profiles available"
              />

              <ActivityItem
                icon="✓"
                title="Reviews"
                value={reviews.length}
                description="Campaign review records"
              />
            </div>
          </section>
        </div>

        <section className="tehra-panel tehra-performance-preview">
          <div className="tehra-panel-heading">
            <div>
              <h3>Performance snapshot</h3>
              <p>
                Available recorded campaign events. No figures are
                estimated or fabricated.
              </p>
            </div>

            <button
              className="tehra-text-button"
              onClick={() => setActiveTab("analytics")}
            >
              Open analytics →
            </button>
          </div>

          <div className="tehra-metrics-grid tehra-mini-metrics">
            {renderMetric(
              "Impressions",
              totalImpressions.toLocaleString(),
              "Recorded impressions",
              "◉"
            )}

            {renderMetric(
              "Clicks",
              totalClicks.toLocaleString(),
              "Recorded clicks",
              "↗"
            )}

            {renderMetric(
              "Events",
              totalEvents.toLocaleString(),
              "Recorded campaign events",
              "▥"
            )}
          </div>
        </section>
      </>
    );
  }

  function renderAdvertisers() {
    return (
      <section className="tehra-panel">
        <div className="tehra-panel-heading">
          <div>
            <h2>Advertisers</h2>
            <p>
              Manage the organisations and brands associated with
              advertising campaigns.
            </p>
          </div>

          <button
            className="tehra-button tehra-button-primary"
            onClick={() => setShowAdvertiserForm(true)}
          >
            + Add advertiser
          </button>
        </div>

        {advertisers.length === 0 ? (
          <EmptyState
            title="No advertisers found"
            description="Create an advertiser profile before creating campaigns."
            action="Add advertiser"
            onAction={() => setShowAdvertiserForm(true)}
          />
        ) : (
          <div className="tehra-card-grid">
            {advertisers.map((advertiser) => (
              <div className="tehra-entity-card" key={advertiser.id}>
                <div className="tehra-entity-card-top">
                  <div className="tehra-entity-avatar">
                    {advertiser.name.charAt(0).toUpperCase()}
                  </div>

                  <StatusBadge status={advertiser.status} />
                </div>

                <h3>{advertiser.name}</h3>

                <p>
                  {advertiser.description || "No description provided."}
                </p>

                <div className="tehra-entity-card-footer">
                  <span>
                    {campaigns.filter(
                      (item) => item.advertiser_id === advertiser.id
                    ).length}{" "}
                    campaigns
                  </span>

                  <button
                    className="tehra-text-button"
                    onClick={() => {
                      setSelectedAdvertiser(advertiser.id);
                      setActiveTab("campaigns");
                    }}
                  >
                    View campaigns →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  function renderCampaigns() {
    const visibleCampaigns = selectedAdvertiser
      ? campaigns.filter(
          (campaign) =>
            campaign.advertiser_id === selectedAdvertiser
        )
      : campaigns;

    return (
      <section className="tehra-panel">
        <div className="tehra-panel-heading">
          <div>
            <h2>Campaign management</h2>
            <p>
              Create and organise advertising campaign drafts.
            </p>
          </div>

          <button
            className="tehra-button tehra-button-primary"
            onClick={() => setShowCampaignForm(true)}
          >
            + New campaign
          </button>
        </div>

        <div className="tehra-toolbar">
          <label className="tehra-filter">
            <span>Advertiser</span>

            <select
              value={selectedAdvertiser}
              onChange={(event) =>
                setSelectedAdvertiser(event.target.value)
              }
            >
              <option value="">All advertisers</option>

              {advertisers.map((advertiser) => (
                <option key={advertiser.id} value={advertiser.id}>
                  {advertiser.name}
                </option>
              ))}
            </select>
          </label>

          <button
            className="tehra-button tehra-button-secondary"
            onClick={() => setShowAssignmentForm(true)}
          >
            Assign audience
          </button>
        </div>

        {visibleCampaigns.length === 0 ? (
          <EmptyState
            title="No campaigns found"
            description="Create a campaign to begin organising your advertising activity."
            action="Create campaign"
            onAction={() => setShowCampaignForm(true)}
          />
        ) : (
          <div className="tehra-table-wrap">
            <table className="tehra-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Objective</th>
                  <th>Budget</th>
                  <th>Schedule</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {visibleCampaigns.map((campaign) => (
                  <tr key={campaign.id}>
                    <td>
                      <strong>{campaign.name}</strong>
                      <small>
                        {advertisers.find(
                          (item) =>
                            item.id === campaign.advertiser_id
                        )?.name || "Advertiser"}
                      </small>
                    </td>

                    <td>
                      <span className="tehra-capitalize">
                        {campaign.objective}
                      </span>
                    </td>

                    <td>
                      {formatMoney(
                        campaign.budget_amount,
                        campaign.currency
                      )}
                    </td>

                    <td>{formatDate(campaign.starts_at)}</td>

                    <td>
                      <StatusBadge status={campaign.status} />
                    </td>

                    <td>
                      <button
                        className="tehra-text-button"
                        onClick={() => {
                          setSelectedCampaign(campaign.id);
                          setActiveTab("creatives");
                        }}
                      >
                        Creatives →
                      </button>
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

  function renderCreatives() {
    return (
      <>
        <section className="tehra-creative-banner">
          <div>
            <span className="tehra-eyebrow">CREATIVE DEVELOPMENT</span>
            <h2>Creative Studio</h2>
            <p>
              Build and organise advertising creative drafts for
              your campaigns.
            </p>
          </div>

          <div className="tehra-creative-actions">
            <button
              className="tehra-button tehra-button-secondary"
              onClick={() => setShowGenerateForm(true)}
            >
              ✦ Generate copy
            </button>

            <button
              className="tehra-button tehra-button-primary"
              onClick={() => setShowCreativeForm(true)}
            >
              + Create creative
            </button>
          </div>
        </section>

        {creatives.length === 0 ? (
          <section className="tehra-panel">
            <EmptyState
              title="No creative drafts"
              description="Create your first creative record for a campaign."
              action="Create creative"
              onAction={() => setShowCreativeForm(true)}
            />
          </section>
        ) : (
          <div className="tehra-card-grid">
            {creatives.map((creative) => (
              <div className="tehra-creative-card" key={creative.id}>
                <div className="tehra-creative-preview">
                  <span>{creative.format.toUpperCase()}</span>
                  <strong>
                    {creative.headline || creative.name}
                  </strong>
                  <p>
                    {creative.body || "No creative copy available."}
                  </p>
                </div>

                <div className="tehra-creative-info">
                  <div>
                    <h3>{creative.name}</h3>
                    <small>
                      {campaigns.find(
                        (item) => item.id === creative.campaign_id
                      )?.name || "Campaign"}
                    </small>
                  </div>

                  <StatusBadge status={creative.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  function renderAudiences() {
    return (
      <section className="tehra-panel">
        <div className="tehra-panel-heading">
          <div>
            <h2>Audience management</h2>
            <p>
              Define and organise campaign audience profiles.
            </p>
          </div>

          <button
            className="tehra-button tehra-button-primary"
            onClick={() => setShowAudienceForm(true)}
          >
            + Create audience
          </button>
        </div>

        {audiences.length === 0 ? (
          <EmptyState
            title="No audiences created"
            description="Create audience profiles to associate them with campaigns."
            action="Create audience"
            onAction={() => setShowAudienceForm(true)}
          />
        ) : (
          <div className="tehra-card-grid">
            {audiences.map((audience) => (
              <div className="tehra-entity-card" key={audience.id}>
                <div className="tehra-entity-card-top">
                  <div className="tehra-entity-avatar audience">
                    ◎
                  </div>

                  <StatusBadge status={audience.status} />
                </div>

                <h3>{audience.name}</h3>

                <p>
                  {audience.description || "No audience description."}
                </p>

                <div className="tehra-entity-card-footer">
                  <span>
                    {advertisers.find(
                      (item) => item.id === audience.advertiser_id
                    )?.name || "Advertiser"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  function renderReviews() {
    return (
      <section className="tehra-panel">
        <div className="tehra-panel-heading">
          <div>
            <h2>Campaign reviews</h2>
            <p>
              Submit campaign drafts for review and monitor review
              decisions.
            </p>
          </div>

          <button
            className="tehra-button tehra-button-primary"
            onClick={() => setShowReviewForm(true)}
          >
            Submit campaign
          </button>
        </div>

        {reviews.length === 0 ? (
          <EmptyState
            title="No review submissions"
            description="Campaigns submitted for review will appear here."
            action="Submit campaign"
            onAction={() => setShowReviewForm(true)}
          />
        ) : (
          <div className="tehra-table-wrap">
            <table className="tehra-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Submission date</th>
                  <th>Decision</th>
                  <th>Submission notes</th>
                </tr>
              </thead>

              <tbody>
                {reviews.map((review) => (
                  <tr key={review.id}>
                    <td>
                      <strong>
                        {campaigns.find(
                          (item) => item.id === review.campaign_id
                        )?.name || "Campaign"}
                      </strong>
                    </td>

                    <td>{formatDate(review.created_at)}</td>

                    <td>
                      <StatusBadge status={review.decision} />
                    </td>

                    <td>
                      {review.submission_notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="tehra-information-note">
          <strong>Review permissions</strong>
          <p>
            Campaign submission is available through TEHRA. Approval
            and rejection decisions must be made by authorised
            reviewers through the appropriate review workflow.
          </p>
        </div>
      </section>
    );
  }

  function renderAnalytics() {
    return (
      <>
        <section className="tehra-panel">
          <div className="tehra-panel-heading">
            <div>
              <h2>Performance analytics</h2>
              <p>
                Daily campaign performance based on recorded event
                data.
              </p>
            </div>

            <button
              className="tehra-button tehra-button-secondary"
              onClick={loadAnalytics}
            >
              ↻ Refresh analytics
            </button>
          </div>

          <div className="tehra-analytics-filters">
            <label>
              Advertiser

              <select
                value={selectedAdvertiser}
                onChange={(event) =>
                  setSelectedAdvertiser(event.target.value)
                }
              >
                <option value="">All advertisers</option>

                {advertisers.map((advertiser) => (
                  <option key={advertiser.id} value={advertiser.id}>
                    {advertiser.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Campaign

              <select
                value={selectedCampaign}
                onChange={(event) =>
                  setSelectedCampaign(event.target.value)
                }
              >
                <option value="">All campaigns</option>

                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Start date

              <input
                type="date"
                value={analyticsStart}
                onChange={(event) =>
                  setAnalyticsStart(event.target.value)
                }
              />
            </label>

            <label>
              End date

              <input
                type="date"
                value={analyticsEnd}
                onChange={(event) =>
                  setAnalyticsEnd(event.target.value)
                }
              />
            </label>

            <button
              className="tehra-button tehra-button-primary"
              onClick={loadAnalytics}
            >
              Apply filters
            </button>
          </div>
        </section>

        <div className="tehra-metrics-grid">
          {renderMetric(
            "Impressions",
            totalImpressions.toLocaleString(),
            "Recorded impressions",
            "◉"
          )}

          {renderMetric(
            "Clicks",
            totalClicks.toLocaleString(),
            "Recorded clicks",
            "↗"
          )}

          {renderMetric(
            "Engagements",
            performance
              .reduce(
                (sum, row) => sum + Number(row.engagements || 0),
                0
              )
              .toLocaleString(),
            "Recorded engagements",
            "◎"
          )}

          {renderMetric(
            "Conversions",
            performance
              .reduce(
                (sum, row) => sum + Number(row.conversions || 0),
                0
              )
              .toLocaleString(),
            "Recorded conversions",
            "✓"
          )}
        </div>

        <section className="tehra-panel">
          <div className="tehra-panel-heading">
            <div>
              <h3>Daily performance records</h3>
              <p>Results returned by the TEHRA analytics API.</p>
            </div>
          </div>

          {performance.length === 0 ? (
            <EmptyState
              title="No performance records"
              description="Daily performance records will appear when campaign events have been recorded."
            />
          ) : (
            <div className="tehra-table-wrap">
              <table className="tehra-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Campaign</th>
                    <th>Impressions</th>
                    <th>Clicks</th>
                    <th>Views</th>
                    <th>Leads</th>
                    <th>Conversions</th>
                  </tr>
                </thead>

                <tbody>
                  {performance.map((row, index) => (
                    <tr key={`${row.campaign_id}-${row.activity_date}-${index}`}>
                      <td>{formatDate(row.activity_date)}</td>
                      <td>
                        {row.campaign_name || "Campaign"}
                      </td>
                      <td>{Number(row.impressions || 0).toLocaleString()}</td>
                      <td>{Number(row.clicks || 0).toLocaleString()}</td>
                      <td>{Number(row.views || 0).toLocaleString()}</td>
                      <td>{Number(row.leads || 0).toLocaleString()}</td>
                      <td>
                        {Number(row.conversions || 0).toLocaleString()}
                      </td>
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
    children: React.ReactNode
  ) {
    return (
      <div
        className="tehra-modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        <div className="tehra-modal">
          <div className="tehra-modal-header">
            <div>
              <span className="tehra-eyebrow">TEHRA WORKSPACE</span>
              <h2>{title}</h2>
            </div>

            <button
              className="tehra-modal-close"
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
        {showAdvertiserForm &&
          renderModal(
            "Create advertiser",
            () => setShowAdvertiserForm(false),
            <form className="tehra-form" onSubmit={createAdvertiser}>
              <label>
                Advertiser name *

                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={advertiserForm.name}
                  onChange={(event) =>
                    setAdvertiserForm({
                      ...advertiserForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Enter advertiser name"
                />
              </label>

              <label>
                Description

                <textarea
                  maxLength={5000}
                  value={advertiserForm.description}
                  onChange={(event) =>
                    setAdvertiserForm({
                      ...advertiserForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe this advertiser..."
                />
              </label>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowAdvertiserForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Creating..." : "Create advertiser"}
                </button>
              </div>
            </form>
          )}

        {showCampaignForm &&
          renderModal(
            "Create campaign",
            () => setShowCampaignForm(false),
            <form className="tehra-form" onSubmit={createCampaign}>
              <label>
                Advertiser *

                <select
                  required
                  value={campaignForm.advertiser_id}
                  onChange={(event) =>
                    setCampaignForm({
                      ...campaignForm,
                      advertiser_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select advertiser</option>

                  {advertisers.map((advertiser) => (
                    <option key={advertiser.id} value={advertiser.id}>
                      {advertiser.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Campaign name *

                <input
                  required
                  minLength={2}
                  maxLength={200}
                  value={campaignForm.name}
                  onChange={(event) =>
                    setCampaignForm({
                      ...campaignForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Campaign name"
                />
              </label>

              <label>
                Description

                <textarea
                  value={campaignForm.description}
                  onChange={(event) =>
                    setCampaignForm({
                      ...campaignForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Campaign description"
                />
              </label>

              <div className="tehra-form-grid">
                <label>
                  Objective

                  <select
                    value={campaignForm.objective}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        objective: event.target.value,
                      })
                    }
                  >
                    {objectives.map((objective) => (
                      <option key={objective} value={objective}>
                        {objective.charAt(0).toUpperCase() +
                          objective.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Currency

                  <select
                    value={campaignForm.currency}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        currency: event.target.value,
                      })
                    }
                  >
                    {currencyOptions.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Total budget

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={campaignForm.budget_amount}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        budget_amount: event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Daily budget

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={campaignForm.daily_budget_amount}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        daily_budget_amount: event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Start date

                  <input
                    type="datetime-local"
                    value={campaignForm.starts_at}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        starts_at: event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  End date

                  <input
                    type="datetime-local"
                    value={campaignForm.ends_at}
                    onChange={(event) =>
                      setCampaignForm({
                        ...campaignForm,
                        ends_at: event.target.value,
                      })
                    }
                  />
                </label>
              </div>

              <label>
                Landing page URL

                <input
                  type="url"
                  value={campaignForm.landing_url}
                  onChange={(event) =>
                    setCampaignForm({
                      ...campaignForm,
                      landing_url: event.target.value,
                    })
                  }
                  placeholder="https://example.com"
                />
              </label>

              <div className="tehra-information-note">
                Campaigns are created as drafts. Submission for
                review is a separate action.
              </div>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowCampaignForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting || advertisers.length === 0}
                >
                  {submitting ? "Creating..." : "Create draft"}
                </button>
              </div>
            </form>
          )}

        {showCreativeForm &&
          renderModal(
            "Create creative",
            () => setShowCreativeForm(false),
            <form className="tehra-form" onSubmit={createCreative}>
              <label>
                Campaign *

                <select
                  required
                  value={creativeForm.campaign_id}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      campaign_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select campaign</option>

                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Creative name *

                <input
                  required
                  minLength={2}
                  maxLength={200}
                  value={creativeForm.name}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Creative name"
                />
              </label>

              <label>
                Format

                <select
                  value={creativeForm.format}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      format: event.target.value,
                    })
                  }
                >
                  <option value="text">Text</option>
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                  <option value="carousel">Carousel</option>
                </select>
              </label>

              <label>
                Headline

                <input
                  value={creativeForm.headline}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      headline: event.target.value,
                    })
                  }
                  placeholder="Creative headline"
                />
              </label>

              <label>
                Body

                <textarea
                  value={creativeForm.body}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      body: event.target.value,
                    })
                  }
                  placeholder="Creative copy..."
                />
              </label>

              <label>
                Call to action

                <input
                  value={creativeForm.call_to_action}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      call_to_action: event.target.value,
                    })
                  }
                  placeholder="Learn more"
                />
              </label>

              <label>
                Asset URL

                <input
                  type="url"
                  value={creativeForm.asset_url}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      asset_url: event.target.value,
                    })
                  }
                  placeholder="https://..."
                />
              </label>

              <label>
                Destination URL

                <input
                  type="url"
                  value={creativeForm.destination_url}
                  onChange={(event) =>
                    setCreativeForm({
                      ...creativeForm,
                      destination_url: event.target.value,
                    })
                  }
                  placeholder="https://..."
                />
              </label>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowCreativeForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting || campaigns.length === 0}
                >
                  {submitting ? "Saving..." : "Save creative draft"}
                </button>
              </div>
            </form>
          )}

        {showAudienceForm &&
          renderModal(
            "Create audience",
            () => setShowAudienceForm(false),
            <form className="tehra-form" onSubmit={createAudience}>
              <label>
                Advertiser *

                <select
                  required
                  value={audienceForm.advertiser_id}
                  onChange={(event) =>
                    setAudienceForm({
                      ...audienceForm,
                      advertiser_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select advertiser</option>

                  {advertisers.map((advertiser) => (
                    <option key={advertiser.id} value={advertiser.id}>
                      {advertiser.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Audience name *

                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={audienceForm.name}
                  onChange={(event) =>
                    setAudienceForm({
                      ...audienceForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Audience name"
                />
              </label>

              <label>
                Description

                <textarea
                  value={audienceForm.description}
                  onChange={(event) =>
                    setAudienceForm({
                      ...audienceForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe this audience..."
                />
              </label>

              <label>
                Targeting rules (JSON object)

                <textarea
                  className="tehra-code-input"
                  value={audienceForm.targeting_rules}
                  onChange={(event) =>
                    setAudienceForm({
                      ...audienceForm,
                      targeting_rules: event.target.value,
                    })
                  }
                  spellCheck={false}
                />
              </label>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowAudienceForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Creating..." : "Create audience"}
                </button>
              </div>
            </form>
          )}

        {showGenerateForm &&
          renderModal(
            "Generate creative copy",
            () => setShowGenerateForm(false),
            <form className="tehra-form" onSubmit={generateCreative}>
              <div className="tehra-information-note">
                This feature sends a creative brief to the existing
                ARCADE integration. It generates copy, not image or
                video files.
              </div>

              {!institutionId && (
                <div className="tehra-warning-note">
                  AI copy generation currently requires an institution
                  workspace because the existing API requires an
                  institution ID.
                </div>
              )}

              <label>
                Creative brief *

                <textarea
                  required
                  minLength={5}
                  maxLength={5000}
                  value={generateForm.brief}
                  onChange={(event) =>
                    setGenerateForm({
                      ...generateForm,
                      brief: event.target.value,
                    })
                  }
                  placeholder="Describe the product, service, campaign and message..."
                />
              </label>

              <div className="tehra-form-grid">
                <label>
                  Format

                  <select
                    value={generateForm.format}
                    onChange={(event) =>
                      setGenerateForm({
                        ...generateForm,
                        format: event.target.value,
                      })
                    }
                  >
                    <option value="text">Text</option>
                    <option value="image">Image concept</option>
                    <option value="video">Video concept</option>
                    <option value="carousel">Carousel concept</option>
                  </select>
                </label>

                <label>
                  Tone

                  <select
                    value={generateForm.tone}
                    onChange={(event) =>
                      setGenerateForm({
                        ...generateForm,
                        tone: event.target.value,
                      })
                    }
                  >
                    <option value="professional">Professional</option>
                    <option value="friendly">Friendly</option>
                    <option value="creative">Creative</option>
                    <option value="informative">Informative</option>
                  </select>
                </label>
              </div>

              <label>
                Intended audience

                <input
                  value={generateForm.audience}
                  onChange={(event) =>
                    setGenerateForm({
                      ...generateForm,
                      audience: event.target.value,
                    })
                  }
                  placeholder="Describe the target audience"
                />
              </label>

              <button
                className="tehra-button tehra-button-primary tehra-full-button"
                disabled={submitting || !institutionId}
              >
                {submitting ? "Generating..." : "✦ Generate copy"}
              </button>

              {generatedCopy && (
                <div className="tehra-generated-result">
                  <div className="tehra-panel-heading">
                    <h3>Generated response</h3>

                    <button
                      type="button"
                      className="tehra-text-button"
                      onClick={() =>
                        navigator.clipboard.writeText(generatedCopy)
                      }
                    >
                      Copy
                    </button>
                  </div>

                  <pre>{generatedCopy}</pre>
                </div>
              )}
            </form>
          )}

        {showReviewForm &&
          renderModal(
            "Submit campaign for review",
            () => setShowReviewForm(false),
            <form
              className="tehra-form"
              onSubmit={submitCampaignReview}
            >
              <label>
                Campaign *

                <select
                  required
                  value={reviewForm.campaign_id}
                  onChange={(event) =>
                    setReviewForm({
                      ...reviewForm,
                      campaign_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select campaign</option>

                  {campaigns
                    .filter((campaign) =>
                      ["draft", "pending_review"].includes(
                        campaign.status
                      )
                    )
                    .map((campaign) => (
                      <option key={campaign.id} value={campaign.id}>
                        {campaign.name}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Submission notes

                <textarea
                  value={reviewForm.submission_notes}
                  onChange={(event) =>
                    setReviewForm({
                      ...reviewForm,
                      submission_notes: event.target.value,
                    })
                  }
                  placeholder="Additional information for the reviewer..."
                />
              </label>

              <div className="tehra-information-note">
                Submission sends the campaign into the review
                workflow. It does not automatically approve or
                activate the campaign.
              </div>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowReviewForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Submitting..." : "Submit for review"}
                </button>
              </div>
            </form>
          )}

        {showAssignmentForm &&
          renderModal(
            "Assign audience",
            () => setShowAssignmentForm(false),
            <form className="tehra-form" onSubmit={assignAudience}>
              <label>
                Campaign *

                <select
                  required
                  value={assignmentForm.campaign_id}
                  onChange={(event) =>
                    setAssignmentForm({
                      ...assignmentForm,
                      campaign_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select campaign</option>

                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Audience *

                <select
                  required
                  value={assignmentForm.audience_id}
                  onChange={(event) =>
                    setAssignmentForm({
                      ...assignmentForm,
                      audience_id: event.target.value,
                    })
                  }
                >
                  <option value="">Select audience</option>

                  {audiences
                    .filter((audience) => {
                      const campaign = campaigns.find(
                        (item) =>
                          item.id === assignmentForm.campaign_id
                      );

                      return (
                        !campaign ||
                        campaign.advertiser_id ===
                          audience.advertiser_id
                      );
                    })
                    .map((audience) => (
                      <option key={audience.id} value={audience.id}>
                        {audience.name}
                      </option>
                    ))}
                </select>
              </label>

              <div className="tehra-information-note">
                The campaign and audience must belong to the same
                advertiser.
              </div>

              <div className="tehra-form-footer">
                <button
                  type="button"
                  className="tehra-button tehra-button-secondary"
                  onClick={() => setShowAssignmentForm(false)}
                >
                  Cancel
                </button>

                <button
                  className="tehra-button tehra-button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Assigning..." : "Assign audience"}
                </button>
              </div>
            </form>
          )}
      </>
    );
  }

  if (loading) {
    return (
      <div className="tehra-page">
        <div className="tehra-loading">
          <div className="tehra-spinner" />
          <h2>Loading TEHRA</h2>
          <p>Connecting to your advertising workspace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tehra-page">
      {renderHeader()}
      {renderNavigation()}

      {error && (
        <div className="tehra-alert tehra-alert-error">
          <span>!</span>
          <p>{error}</p>
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {success && (
        <div className="tehra-alert tehra-alert-success">
          <span>✓</span>
          <p>{success}</p>
          <button onClick={() => setSuccess("")}>×</button>
        </div>
      )}

      <main className="tehra-content">
        {activeTab === "overview" && renderOverview()}
        {activeTab === "advertisers" && renderAdvertisers()}
        {activeTab === "campaigns" && renderCampaigns()}
        {activeTab === "creatives" && renderCreatives()}
        {activeTab === "audiences" && renderAudiences()}
        {activeTab === "reviews" && renderReviews()}
        {activeTab === "analytics" && renderAnalytics()}
      </main>

      {renderForms()}

      <footer className="tehra-footer">
        <span>ARQLIQUE TEHRA</span>
        <span>Powered by ACADENCE</span>
      </footer>
    </div>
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
    <div className="tehra-empty">
      <div className="tehra-empty-icon">◫</div>
      <h3>{title}</h3>
      <p>{description}</p>

      {action && onAction && (
        <button
          className="tehra-button tehra-button-primary"
          onClick={onAction}
        >
          {action}
        </button>
      )}
    </div>
  );
}

function ActivityItem({
  icon,
  title,
  value,
  description,
}: {
  icon: string;
  title: string;
  value: number;
  description: string;
}) {
  return (
    <div className="tehra-activity-item">
      <div className="tehra-activity-icon">{icon}</div>

      <div>
        <strong>{title}</strong>
        <small>{description}</small>
      </div>

      <b>{value}</b>
    </div>
  );
}