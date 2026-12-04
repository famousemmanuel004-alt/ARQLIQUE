import StudioMembersPanel from "./studio/StudioMembersPanel";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CirclePlus,
  CreditCard,
  ExternalLink,
  GraduationCap,
  Layers3,
  LoaderCircle,
  Package,
  Palette,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Users,
  Wallet,
  X,
  Pencil,
  Power,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import "./studio/studio.css";

type StudioWorkspace = {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
  created_at?: string;
};

type StudioOffering = {
  id: string;
  studio_id: string;
  title?: string;
  name?: string;
  description?: string | null;
  status?: string;
  created_at?: string;
};

type StudioConnection = {
  id: string;
  studio_id: string;
  product_code: string;
  connection_status: string;
  updated_at?: string;
};

type PricingModel = "free" | "one_time" | "subscription";

type StudioOfferingPackage = {
  id: string;
  offering_id: string;
  name: string;
  description: string | null;
  pricing_model: PricingModel;
  price_amount: number;
  currency: string;
  billing_interval: string | null;
  access_duration_days: number | null;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
};
type Tab =
  | "overview"
  | "offerings"
  | "packages"
  | "members"
  | "integrations"
  | "settings";

type PackageFormValues = {
  offeringId: string;
  name: string;
  description: string;
  pricingModel: PricingModel;
  price: string;
  currency: string;
  billingInterval: string;
  accessDays: string;
};

const EMPTY_PACKAGE_FORM: PackageFormValues = {
  offeringId: "",
  name: "",
  description: "",
  pricingModel: "free",
  price: "0",
  currency: "NGN",
  billingInterval: "monthly",
  accessDays: "",
};

const PRODUCT_OPTIONS = [
  {
    code: "academics",
    name: "Academics",
    description: "Connect academic resources and learning structures.",
  },
  {
    code: "arcade",
    name: "ARCADE",
    description: "Connect ARQLIQUE's AI-powered assistant.",
  },
  {
    code: "trivia",
    name: "Trivia",
    description: "Connect interactive knowledge experiences.",
  },
  {
    code: "web_services",
    name: "Web Services",
    description: "Connect supported API services.",
  },
  {
    code: "web_integration",
    name: "Web Integration",
    description: "Connect supported web experiences.",
  },
];

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "offerings", label: "Offerings" },
  { id: "packages", label: "Packages" },
  { id: "members", label: "Members & Invitations" },
  { id: "integrations", label: "Integrations" },
  { id: "settings", label: "Settings" },
];
function messageFromError(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function displayDate(value?: string): string {
  if (!value) return "Recently created";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Recently created";

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function offeringTitle(offering: StudioOffering): string {
  return offering.title ?? offering.name ?? "Untitled offering";
}

function packagePriceLabel(item: StudioOfferingPackage): string {
  if (item.pricing_model === "free") return "Free";

  const amount = Number(item.price_amount);
  const formattedAmount = Number.isFinite(amount)
    ? amount.toLocaleString(undefined, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })
    : String(item.price_amount);

  const base = `${item.currency || "NGN"} ${formattedAmount}`;

  if (item.pricing_model === "subscription" && item.billing_interval) {
    return `${base} / ${item.billing_interval.replace(/_/g, " ")}`;
  }

  return base;
}

export default function StudioPage() {
  const [workspaces, setWorkspaces] = useState<StudioWorkspace[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [offerings, setOfferings] = useState<StudioOffering[]>([]);
  const [connections, setConnections] = useState<StudioConnection[]>([]);
  const [packages, setPackages] = useState<StudioOfferingPackage[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [loading, setLoading] = useState(true);
  const [workspaceDataLoading, setWorkspaceDataLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [showOfferingForm, setShowOfferingForm] = useState(false);
  const [showConnectionForm, setShowConnectionForm] = useState(false);
  const [showPackageForm, setShowPackageForm] = useState(false);

  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [workspaceDescription, setWorkspaceDescription] = useState("");

  const [offeringName, setOfferingName] = useState("");
  const [offeringDescription, setOfferingDescription] = useState("");

  const [editingPackage, setEditingPackage] =
    useState<StudioOfferingPackage | null>(null);
  const [packageForm, setPackageForm] =
    useState<PackageFormValues>(EMPTY_PACKAGE_FORM);

  const [selectedProductCode, setSelectedProductCode] = useState("arcade");

  const selectedWorkspace = workspaces.find(
    (workspace) => workspace.id === selectedWorkspaceId,
  );

  const loadWorkspaces = useCallback(
    async (preferredId?: string): Promise<string> => {
      const { data, error: queryError } = await supabase
        .from("studio_workspaces")
        .select("*")
        .order("created_at", { ascending: false });

      if (queryError) throw queryError;

      const records = (data ?? []) as StudioWorkspace[];

      setWorkspaces(records);

      const nextId =
        (preferredId && records.some((item) => item.id === preferredId)
          ? preferredId
          : "") ||
        (records.some((item) => item.id === selectedWorkspaceId)
          ? selectedWorkspaceId
          : "") ||
        records[0]?.id ||
        "";

      setSelectedWorkspaceId(nextId);

      return nextId;
    },
    [selectedWorkspaceId],
  );

  const loadWorkspaceData = useCallback(
    async (workspaceId: string): Promise<void> => {
      if (!workspaceId) {
        setOfferings([]);
        setConnections([]);
        setPackages([]);
        return;
      }

      const [offeringResult, connectionResult] = await Promise.all([
        supabase
          .from("studio_offerings")
          .select("*")
          .eq("studio_id", workspaceId)
          .order("created_at", { ascending: false }),

        supabase
          .from("studio_product_connections")
          .select(
            "id,studio_id,product_code,connection_status,updated_at",
          )
          .eq("studio_id", workspaceId)
          .order("updated_at", { ascending: false }),
      ]);

      if (offeringResult.error) throw offeringResult.error;
      if (connectionResult.error) throw connectionResult.error;

      const offeringRecords = (offeringResult.data ??
        []) as StudioOffering[];
      const connectionRecords = (connectionResult.data ??
        []) as StudioConnection[];

      setOfferings(offeringRecords);
      setConnections(connectionRecords);

      const offeringIds = offeringRecords.map((offering) => offering.id);

      if (offeringIds.length === 0) {
        setPackages([]);
        return;
      }

      const { data: packageData, error: packageError } = await supabase
        .from("studio_offering_packages")
        .select("*")
        .in("offering_id", offeringIds)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });

      if (packageError) throw packageError;

      setPackages((packageData ?? []) as StudioOfferingPackage[]);
    },
    [],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const workspaceId = await loadWorkspaces();
      await loadWorkspaceData(workspaceId);
    } catch (loadError) {
      setError(messageFromError(loadError));
    } finally {
      setLoading(false);
    }
  }, [loadWorkspaceData, loadWorkspaces]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!selectedWorkspaceId) {
      setOfferings([]);
      setConnections([]);
      setPackages([]);
      return;
    }

    let cancelled = false;

    async function loadSelectedWorkspace() {
      setWorkspaceDataLoading(true);

      try {
        await loadWorkspaceData(selectedWorkspaceId);
      } catch (loadError) {
        if (!cancelled) {
          setError(messageFromError(loadError));
        }
      } finally {
        if (!cancelled) {
          setWorkspaceDataLoading(false);
        }
      }
    }

    void loadSelectedWorkspace();

    return () => {
      cancelled = true;
    };
  }, [selectedWorkspaceId, loadWorkspaceData]);

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = workspaceName.trim();
    const slug = workspaceSlug.trim().toLowerCase();

    if (!name || !slug) {
      setError("Enter a workspace name and slug.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "studio_create_workspace",
        {
          p_name: name,
          p_slug: slug,
          p_description: workspaceDescription.trim() || null,
        },
      );

      if (rpcError) throw rpcError;

      const createdId =
        typeof data === "string"
          ? data
          : data && typeof data === "object" && "id" in data
            ? String((data as { id: unknown }).id)
            : "";

      const nextId = await loadWorkspaces(createdId || undefined);

      if (!nextId) {
        throw new Error(
          "The workspace request completed, but no accessible workspace was returned. Refresh and check your Studio permissions.",
        );
      }

      await loadWorkspaceData(nextId);

      setWorkspaceName("");
      setWorkspaceSlug("");
      setWorkspaceDescription("");
      setShowWorkspaceForm(false);
      setActiveTab("overview");
      setNotice("Your Studio workspace has been created.");
    } catch (createError) {
      setError(messageFromError(createError));
    } finally {
      setSaving(false);
    }
  }

  async function createOffering(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedWorkspaceId) {
      setError("Select a workspace before creating an offering.");
      return;
    }

    const title = offeringName.trim();

    if (title.length < 2) {
      setError("The offering title must contain at least two characters.");
      return;
    }

    const slug = title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    if (!slug) {
      setError("Enter a title that can be converted into a valid offering slug.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: rpcError } = await supabase.rpc(
        "studio_create_offering",
        {
          p_studio_id: selectedWorkspaceId,
          p_title: title,
          p_description: offeringDescription.trim() || null,
          p_access_mode: "open",
          p_capacity: null,
          p_offering_type: "course",
          p_slug: slug,
          p_visibility: "private",
        },
      );

      if (rpcError) throw rpcError;

      await loadWorkspaceData(selectedWorkspaceId);

      setOfferingName("");
      setOfferingDescription("");
      setShowOfferingForm(false);
      setNotice("Your offering has been created.");
    } catch (createError) {
      setError(messageFromError(createError));
    } finally {
      setSaving(false);
    }
  }

  function openCreatePackageForm(preselectedOfferingId?: string) {
    setError("");
    setNotice("");
    setEditingPackage(null);
    setPackageForm({
      ...EMPTY_PACKAGE_FORM,
      offeringId:
        preselectedOfferingId ||
        offerings[0]?.id ||
        "",
    });
    setShowPackageForm(true);
  }

  function openEditPackageForm(item: StudioOfferingPackage) {
    setError("");
    setNotice("");
    setEditingPackage(item);
    setPackageForm({
      offeringId: item.offering_id,
      name: item.name,
      description: item.description ?? "",
      pricingModel: item.pricing_model,
      price: String(item.price_amount ?? 0),
      currency: item.currency || "NGN",
      billingInterval: item.billing_interval || "monthly",
      accessDays:
        item.access_duration_days == null
          ? ""
          : String(item.access_duration_days),
    });
    setShowPackageForm(true);
  }

  function updatePackagePricingModel(value: PricingModel) {
    setPackageForm((current) => ({
      ...current,
      pricingModel: value,
      price: value === "free" ? "0" : current.price === "0" ? "" : current.price,
    }));
  }

  async function savePackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedWorkspaceId) {
      setError("Select a workspace before managing packages.");
      return;
    }

    if (!packageForm.offeringId) {
      setError("Select the offering this package belongs to.");
      return;
    }

    const offeringBelongsToWorkspace = offerings.some(
      (offering) => offering.id === packageForm.offeringId,
    );

    if (!offeringBelongsToWorkspace) {
      setError("The selected offering does not belong to this workspace.");
      return;
    }

    const name = packageForm.name.trim();
    const currency = packageForm.currency.trim().toUpperCase();
    const price = Number(packageForm.price);
    const accessDays =
      packageForm.accessDays.trim() === ""
        ? null
        : Number(packageForm.accessDays);

    if (name.length < 2) {
      setError("The package name must contain at least two characters.");
      return;
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      setError("Enter a valid three-letter currency code, such as NGN or USD.");
      return;
    }

    if (!Number.isFinite(price) || price < 0) {
      setError("Enter a valid package price.");
      return;
    }

    if (packageForm.pricingModel === "free" && price !== 0) {
      setError("Free packages must have a price of zero.");
      return;
    }

    if (
      packageForm.pricingModel !== "free" &&
      price <= 0
    ) {
      setError("Paid packages must have a price greater than zero.");
      return;
    }

    if (
      packageForm.pricingModel === "subscription" &&
      !packageForm.billingInterval
    ) {
      setError("Select a billing interval for subscription packages.");
      return;
    }

    if (
      accessDays !== null &&
      (!Number.isInteger(accessDays) || accessDays <= 0)
    ) {
      setError("Access duration must be a positive whole number of days.");
      return;
    }

    const payload = {
      offering_id: packageForm.offeringId,
      name,
      description: packageForm.description.trim() || null,
      pricing_model: packageForm.pricingModel,
      price_amount: packageForm.pricingModel === "free" ? 0 : price,
      currency,
      billing_interval:
        packageForm.pricingModel === "subscription"
          ? packageForm.billingInterval
          : null,
      access_duration_days: accessDays,
    };

    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (editingPackage) {
        const { error: updateError } = await supabase
          .from("studio_offering_packages")
          .update(payload)
          .eq("id", editingPackage.id)
          .eq("offering_id", editingPackage.offering_id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from("studio_offering_packages")
          .insert({
            ...payload,
            is_active: true,
            sort_order: packages.length,
          });

        if (insertError) throw insertError;
      }

      await loadWorkspaceData(selectedWorkspaceId);

      setShowPackageForm(false);
      setEditingPackage(null);
      setPackageForm(EMPTY_PACKAGE_FORM);
      setNotice(
        editingPackage
          ? "Your package has been updated."
          : "Your package has been created and activated.",
      );
    } catch (saveError) {
      setError(messageFromError(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function togglePackageActive(item: StudioOfferingPackage) {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: updateError } = await supabase
        .from("studio_offering_packages")
        .update({ is_active: !item.is_active })
        .eq("id", item.id)
        .eq("offering_id", item.offering_id);

      if (updateError) throw updateError;

      await loadWorkspaceData(selectedWorkspaceId);

      setNotice(
        item.is_active
          ? "The package has been deactivated."
          : "The package has been activated.",
      );
    } catch (updateError) {
      setError(messageFromError(updateError));
    } finally {
      setSaving(false);
    }
  }

  async function connectProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedWorkspaceId) {
      setError("Select a workspace before connecting a product.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: rpcError } = await supabase.rpc(
        "studio_connect_product",
        {
          p_studio_id: selectedWorkspaceId,
          p_product_code: selectedProductCode,
          p_configuration: {},
        },
      );

      if (rpcError) throw rpcError;

      await loadWorkspaceData(selectedWorkspaceId);
      setShowConnectionForm(false);
      setNotice(
        "The connection request was submitted. It may remain pending until connectivity is verified.",
      );
    } catch (connectError) {
      setError(messageFromError(connectError));
    } finally {
      setSaving(false);
    }
  }

  async function disconnectProduct(productCode: string) {
    if (!selectedWorkspaceId) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { error: rpcError } = await supabase.rpc(
        "studio_disconnect_product",
        {
          p_studio_id: selectedWorkspaceId,
          p_product_code: productCode,
        },
      );

      if (rpcError) throw rpcError;

      await loadWorkspaceData(selectedWorkspaceId);
      setNotice("The product disconnection request was processed.");
    } catch (disconnectError) {
      setError(messageFromError(disconnectError));
    } finally {
      setSaving(false);
    }
  }

  const offeringCount = offerings.length;
  const activePackageCount = packages.filter(
    (item) => item.is_active,
  ).length;
  const connectedCount = connections.filter(
    (connection) => connection.connection_status === "connected",
  ).length;

  return (
    <div className="studio-page">
      <header className="studio-topbar">
        <div className="studio-brand">
          <div className="studio-brand-icon">
            <Layers3 size={22} />
          </div>
          <div>
            <span className="studio-eyebrow">ARQLIQUE ECOSYSTEM</span>
            <h1>Studio</h1>
          </div>
        </div>

        <div className="studio-top-actions">
          <span className="studio-live-indicator">
            <span />
            Workspace
          </span>
          <button
            type="button"
            className="studio-icon-button"
            onClick={() => void refresh()}
            disabled={loading || saving}
            aria-label="Refresh Studio"
            title="Refresh"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </header>

      <div className="studio-heading-row">
        <div>
          <div className="studio-breadcrumb">Products / Studio</div>
          <h2>Your creator workspace</h2>
          <p>
            Build your learning business, organise offerings, manage packages
            and connect ARQLIQUE products.
          </p>
        </div>

        <button
          type="button"
          className="studio-primary-button"
          onClick={() => {
            setError("");
            setShowWorkspaceForm(true);
          }}
        >
          <Plus size={18} />
          New workspace
        </button>
      </div>

      {error && (
        <div className="studio-alert studio-alert-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            <X size={17} />
          </button>
        </div>
      )}

      {notice && (
        <div className="studio-alert studio-alert-success" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice("")}
          >
            <X size={17} />
          </button>
        </div>
      )}

      <section className="studio-workspace-bar">
        <div className="studio-workspace-identity">
          <div className="studio-workspace-avatar">
            <GraduationCap size={23} />
          </div>
          <div>
            <span className="studio-muted-label">ACTIVE WORKSPACE</span>
            <strong>{selectedWorkspace?.name ?? "No workspace selected"}</strong>
          </div>
        </div>

        <label className="studio-workspace-select">
          <span className="studio-sr-only">Select workspace</span>
          <select
            value={selectedWorkspaceId}
            onChange={(event) => setSelectedWorkspaceId(event.target.value)}
            disabled={!workspaces.length}
          >
            {workspaces.length === 0 && (
              <option value="">No workspaces yet</option>
            )}
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </label>
      </section>

      <nav className="studio-tabs" aria-label="Studio sections">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={activeTab === tab.id ? "active" : ""}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.id === "offerings" && offerings.length > 0 && (
              <span className="studio-tab-count">{offerings.length}</span>
            )}
            {tab.id === "packages" && packages.length > 0 && (
              <span className="studio-tab-count">{packages.length}</span>
            )}
          </button>
        ))}
      </nav>

      {loading ? (
        <div className="studio-loading">
          <LoaderCircle className="studio-spinner" size={28} />
          <span>Loading your Studio workspaceâ€¦</span>
        </div>
      ) : !selectedWorkspace ? (
        <section className="studio-empty-workspace">
          <div className="studio-empty-icon">
            <Layers3 size={30} />
          </div>
          <h3>Create your first Studio workspace</h3>
          <p>
            Your workspace is the home for your offerings, packages, members
            and connected products.
          </p>
          <button
            type="button"
            className="studio-primary-button"
            onClick={() => setShowWorkspaceForm(true)}
          >
            <CirclePlus size={18} />
            Create workspace
          </button>
        </section>
      ) : (
        <>

        {activeTab === "members" && (
  <section className="studio-content studio-panel studio-tab-panel">
    {selectedWorkspaceId ? (
      <StudioMembersPanel
        key={selectedWorkspaceId}
        studioId={selectedWorkspaceId}
        canManageMembers={true}
      />
    ) : (
      <div className="studio-empty-state">
        <Users size={24} />
        <h3>Select a Studio workspace</h3>
        <p>
          Choose a workspace before viewing its members and invitations.
        </p>
      </div>
    )}
  </section>
)}
          {activeTab === "overview" && (
            <div className="studio-content">
              <section className="studio-welcome-banner">
                <div className="studio-banner-copy">
                  <span className="studio-banner-tag">
                    <Sparkles size={14} /> CREATOR STUDIO
                  </span>
                  <h3>Turn your expertise into experiences.</h3>
                  <p>
                    Manage your learning offerings and build a connected
                    experience for your learners, all in one workspace.
                  </p>
                  <button
                    type="button"
                    className="studio-banner-button"
                    onClick={() => setActiveTab("offerings")}
                  >
                    Explore offerings <ArrowRight size={16} />
                  </button>
                </div>
                <div className="studio-banner-art" aria-hidden="true">
                  <div className="studio-art-orbit studio-art-orbit-one" />
                  <div className="studio-art-orbit studio-art-orbit-two" />
                  <div className="studio-art-core">
                    <GraduationCap size={44} />
                  </div>
                  <span className="studio-art-dot studio-art-dot-one" />
                  <span className="studio-art-dot studio-art-dot-two" />
                  <span className="studio-art-dot studio-art-dot-three" />
                </div>
              </section>

              <div className="studio-section-heading">
                <div>
                  <h3>Workspace overview</h3>
                  <p>Your Studio activity at a glance.</p>
                </div>
                <span className="studio-period-label">
                  <Activity size={15} />
                  {workspaceDataLoading ? "Refreshing workspaceâ€¦" : "Live workspace data"}
                </span>
              </div>

              <div className="studio-stats-grid">
                <article className="studio-stat-card">
                  <div className="studio-stat-top">
                    <span>Offerings</span>
                    <span className="studio-stat-icon studio-icon-blue">
                      <BookOpen size={19} />
                    </span>
                  </div>
                  <strong>{offeringCount}</strong>
                  <p>Learning experiences created</p>
                </article>

                <article className="studio-stat-card">
                  <div className="studio-stat-top">
                    <span>Active packages</span>
                    <span className="studio-stat-icon studio-icon-purple">
                      <Package size={19} />
                    </span>
                  </div>
                  <strong>{activePackageCount}</strong>
                  <p>{packages.length} total offering packages</p>
                </article>

                <article className="studio-stat-card">
                  <div className="studio-stat-top">
                    <span>Connected products</span>
                    <span className="studio-stat-icon studio-icon-green">
                      <CheckCircle2 size={19} />
                    </span>
                  </div>
                  <strong>{connectedCount}</strong>
                  <p>{connections.length} connection records</p>
                </article>

                <article className="studio-stat-card">
                  <div className="studio-stat-top">
                    <span>Workspace created</span>
                    <span className="studio-stat-icon studio-icon-yellow">
                      <Wallet size={19} />
                    </span>
                  </div>
                  <strong className="studio-date-stat">
                    {displayDate(selectedWorkspace.created_at)}
                  </strong>
                  <p>Workspace creation date</p>
                </article>
              </div>

              <div className="studio-overview-columns">
                <section className="studio-panel">
                  <div className="studio-panel-heading">
                    <div>
                      <h3>Recent offerings</h3>
                      <p>Your latest learning experiences.</p>
                    </div>
                    <button
                      type="button"
                      className="studio-text-button"
                      onClick={() => setActiveTab("offerings")}
                    >
                      View all <ArrowRight size={15} />
                    </button>
                  </div>

                  {offerings.length ? (
                    <div className="studio-list">
                      {offerings.slice(0, 4).map((offering) => (
                        <article className="studio-list-row" key={offering.id}>
                          <div className="studio-row-icon">
                            <BookOpen size={18} />
                          </div>
                          <div className="studio-row-main">
                            <strong>{offeringTitle(offering)}</strong>
                            <span>{displayDate(offering.created_at)}</span>
                          </div>
                          <span
                            className={`studio-status-badge ${(offering.status ?? "draft").toLowerCase()}`}
                          >
                            {offering.status ?? "Created"}
                          </span>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="studio-panel-empty">
                      <BookOpen size={25} />
                      <strong>No offerings yet</strong>
                      <span>Create your first learning experience.</span>
                      <button
                        type="button"
                        className="studio-text-button"
                        onClick={() => setShowOfferingForm(true)}
                      >
                        Create offering <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                </section>

                <section className="studio-panel">
                  <div className="studio-panel-heading">
                    <div>
                      <h3>Quick actions</h3>
                      <p>Keep building your workspace.</p>
                    </div>
                    <Sparkles size={19} className="studio-heading-sparkle" />
                  </div>

                  <button
                    type="button"
                    className="studio-action-row"
                    onClick={() => setShowOfferingForm(true)}
                  >
                    <span className="studio-action-icon studio-icon-blue">
                      <BookOpen size={19} />
                    </span>
                    <span>
                      <strong>Create an offering</strong>
                      <small>Build a course or learning experience.</small>
                    </span>
                    <ArrowRight size={17} />
                  </button>

                  <button
                    type="button"
                    className="studio-action-row"
                    onClick={() => {
                      setActiveTab("packages");
                      openCreatePackageForm();
                    }}
                  >
                    <span className="studio-action-icon studio-icon-purple">
                      <CreditCard size={19} />
                    </span>
                    <span>
                      <strong>Create a package</strong>
                      <small>Organise offering plans and pricing.</small>
                    </span>
                    <ArrowRight size={17} />
                  </button>

                  <button
                    type="button"
                    className="studio-action-row"
                    onClick={() => setShowConnectionForm(true)}
                  >
                    <span className="studio-action-icon studio-icon-green">
                      <Layers3 size={19} />
                    </span>
                    <span>
                      <strong>Connect a product</strong>
                      <small>Extend your Studio workspace.</small>
                    </span>
                    <ArrowRight size={17} />
                  </button>

                  <button
                    type="button"
                    className="studio-action-row"
                    onClick={() => setActiveTab("settings")}
                  >
                    <span className="studio-action-icon studio-icon-yellow">
                      <Palette size={19} />
                    </span>
                    <span>
                      <strong>Workspace settings</strong>
                      <small>Review your workspace details.</small>
                    </span>
                    <ArrowRight size={17} />
                  </button>
                </section>
              </div>
            </div>
          )}

          {activeTab === "offerings" && (
            <section className="studio-content studio-panel studio-tab-panel">
              <div className="studio-panel-heading">
                <div>
                  <h3>Your offerings</h3>
                  <p>Create and organise your learning experiences.</p>
                </div>
                <button
                  type="button"
                  className="studio-primary-button"
                  onClick={() => setShowOfferingForm(true)}
                >
                  <Plus size={17} /> New offering
                </button>
              </div>

              {offerings.length ? (
                <div className="studio-offering-grid">
                  {offerings.map((offering) => (
                    <article className="studio-offering-card" key={offering.id}>
                      <div className="studio-offering-cover">
                        <BookOpen size={27} />
                        <span>{offering.status ?? "Created"}</span>
                      </div>
                      <div className="studio-offering-body">
                        <h4>{offeringTitle(offering)}</h4>
                        <p>
                          {offering.description ||
                            "Add a description to introduce this learning experience."}
                        </p>
                        <div className="studio-offering-footer">
                          <span>{displayDate(offering.created_at)}</span>
                          <ArrowRight size={17} />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="studio-panel-empty studio-large-empty">
                  <BookOpen size={30} />
                  <strong>Your first offering starts here</strong>
                  <span>
                    Create a learning experience to begin building your
                    catalogue.
                  </span>
                  <button
                    type="button"
                    className="studio-primary-button"
                    onClick={() => setShowOfferingForm(true)}
                  >
                    <Plus size={17} /> Create offering
                  </button>
                </div>
              )}
            </section>
          )}

          {activeTab === "packages" && (
            <section className="studio-content studio-panel studio-tab-panel">
              <div className="studio-panel-heading">
                <div>
                  <h3>Offering packages</h3>
                  <p>
                    Create pricing plans, manage access terms and control
                    package availability for each offering.
                  </p>
                </div>
                <button
                  type="button"
                  className="studio-primary-button"
                  onClick={() => openCreatePackageForm()}
                  disabled={!offerings.length || saving}
                >
                  <Plus size={17} /> New package
                </button>
              </div>

              {!offerings.length ? (
                <div className="studio-panel-empty studio-large-empty">
                  <BookOpen size={30} />
                  <strong>Create an offering first</strong>
                  <span>
                    Every package belongs to an offering. Create an offering
                    before setting up its pricing packages.
                  </span>
                  <button
                    type="button"
                    className="studio-primary-button"
                    onClick={() => {
                      setActiveTab("offerings");
                      setShowOfferingForm(true);
                    }}
                  >
                    <Plus size={17} /> Create offering
                  </button>
                </div>
              ) : packages.length === 0 ? (
                <div className="studio-panel-empty studio-large-empty">
                  <Package size={30} />
                  <strong>No packages yet</strong>
                  <span>
                    Create a free, one-time purchase or subscription package
                    for one of your offerings.
                  </span>
                  <button
                    type="button"
                    className="studio-primary-button"
                    onClick={() => openCreatePackageForm()}
                    disabled={saving}
                  >
                    <Plus size={17} /> Create first package
                  </button>
                </div>
              ) : (
                <div className="studio-package-grid">
                  {packages.map((item) => {
                    const offering = offerings.find(
                      (candidate) => candidate.id === item.offering_id,
                    );

                    return (
                      <article
                        className="studio-package-card"
                        key={item.id}
                      >
                        <div className="studio-package-card-heading">
                          <div className="studio-package-icon">
                            <Package size={22} />
                          </div>
                          <span
                            className={`studio-status-badge ${item.is_active ? "active" : "disconnected"}`}
                          >
                            {item.is_active ? "Active" : "Inactive"}
                          </span>
                        </div>

                        <h4>{item.name}</h4>
                        <p className="studio-package-offering">
                          {offering ? offeringTitle(offering) : "Offering"}
                        </p>
                        <strong className="studio-package-price">
                          {packagePriceLabel(item)}
                        </strong>
                        <p className="studio-package-description">
                          {item.description || "No package description provided."}
                        </p>

                        <div className="studio-package-details">
                          <span>
                            Type:{" "}
                            {item.pricing_model.replace(/_/g, " ")}
                          </span>
                          <span>
                            Access:{" "}
                            {item.access_duration_days
                              ? `${item.access_duration_days} days`
                              : "Not time-limited"}
                          </span>
                        </div>

                        <div className="studio-package-actions">
                          <button
                            type="button"
                            className="studio-secondary-button"
                            onClick={() => openEditPackageForm(item)}
                            disabled={saving}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="studio-secondary-button"
                            onClick={() => void togglePackageActive(item)}
                            disabled={saving}
                          >
                            <Power size={14} />
                            {item.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {workspaceDataLoading && (
                <div className="studio-inline-loading" role="status">
                  <LoaderCircle className="studio-spinner" size={16} />
                  Refreshing package dataâ€¦
                </div>
              )}
            </section>
          )}

          {activeTab === "integrations" && (
            <section className="studio-content studio-panel studio-tab-panel">
              <div className="studio-panel-heading">
                <div>
                  <h3>Connected products</h3>
                  <p>
                    Manage product connections for this Studio workspace.
                  </p>
                </div>
                <button
                  type="button"
                  className="studio-primary-button"
                  onClick={() => setShowConnectionForm(true)}
                >
                  <Plus size={17} /> Connect product
                </button>
              </div>

              <div className="studio-integration-grid">
                {PRODUCT_OPTIONS.map((product) => {
                  const connection = connections.find(
                    (item) => item.product_code === product.code,
                  );

                  const status =
                    connection?.connection_status ?? "not connected";

                  return (
                    <article
                      className="studio-integration-card"
                      key={product.code}
                    >
                      <div className="studio-integration-card-top">
                        <div className="studio-integration-logo">
                          <Layers3 size={21} />
                        </div>
                        <span
                          className={`studio-status-badge ${status.replace(/\s+/g, "-")}`}
                        >
                          {status}
                        </span>
                      </div>
                      <h4>{product.name}</h4>
                      <p>{product.description}</p>

                      {connection ? (
                        <button
                          type="button"
                          className="studio-secondary-button studio-full-button"
                          onClick={() => void disconnectProduct(product.code)}
                          disabled={saving}
                        >
                          Disconnect product
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="studio-secondary-button studio-full-button"
                          onClick={() => {
                            setSelectedProductCode(product.code);
                            setShowConnectionForm(true);
                          }}
                          disabled={saving}
                        >
                          Connect product <ArrowRight size={15} />
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === "settings" && (
            <section className="studio-content studio-panel studio-tab-panel">
              <div className="studio-panel-heading">
                <div>
                  <h3>Workspace settings</h3>
                  <p>Review the identity of your current workspace.</p>
                </div>
                <Settings2 size={21} />
              </div>

              <div className="studio-settings-card">
                <div className="studio-settings-avatar">
                  <GraduationCap size={28} />
                </div>
                <div className="studio-settings-fields">
                  <div>
                    <span>Workspace name</span>
                    <strong>{selectedWorkspace.name}</strong>
                  </div>
                  <div>
                    <span>Workspace identifier</span>
                    <strong className="studio-mono">
                      {selectedWorkspace.id}
                    </strong>
                  </div>
                  <div>
                    <span>Workspace slug</span>
                    <strong>{selectedWorkspace.slug || "Not available"}</strong>
                  </div>
                  <div>
                    <span>Created</span>
                    <strong>
                      {displayDate(selectedWorkspace.created_at)}
                    </strong>
                  </div>
                  <div>
                    <span>Workspace description</span>
                    <strong>
                      {selectedWorkspace.description ||
                        "No description provided."}
                    </strong>
                  </div>
                  <div>
                    <span>Branding and appearance</span>
                    <strong>
                      <Palette size={16} /> Custom branding controls are not
                      configured in this page yet.
                    </strong>
                  </div>
                  <div>
                    <span>Members and invitations</span>
                    <strong>
                      <Users size={16} /> Studio membership controls are managed
                      separately.
                    </strong>
                  </div>
                  <div>
                    <span>External workspace link</span>
                    <strong>
                      <ExternalLink size={15} /> Public workspace routing is
                      handled separately.
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {showWorkspaceForm && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowWorkspaceForm(false);
            }
          }}
        >
          <section
            className="studio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-workspace-modal-title"
          >
            <div className="studio-modal-heading">
              <div>
                <span className="studio-eyebrow">GET STARTED</span>
                <h3 id="studio-workspace-modal-title">Create a workspace</h3>
                <p>Give your creator workspace a name and identity.</p>
              </div>
              <button
                type="button"
                className="studio-icon-button"
                onClick={() => setShowWorkspaceForm(false)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={createWorkspace} className="studio-form">
              <label>
                Workspace name <span>*</span>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={workspaceName}
                  onChange={(event) => {
                    const value = event.target.value;
                    setWorkspaceName(value);

                    if (!workspaceSlug) {
                      setWorkspaceSlug(
                        value
                          .toLowerCase()
                          .trim()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, ""),
                      );
                    }
                  }}
                  placeholder="e.g. BrightPath Learning"
                />
              </label>

              <label>
                Workspace slug <span>*</span>
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={workspaceSlug}
                  onChange={(event) =>
                    setWorkspaceSlug(
                      event.target.value
                        .toLowerCase()
                        .replace(/\s+/g, "-"),
                    )
                  }
                  placeholder="brightpath-learning"
                />
                <small>Lowercase letters, numbers and hyphens only.</small>
              </label>

              <label>
                Description
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={workspaceDescription}
                  onChange={(event) =>
                    setWorkspaceDescription(event.target.value)
                  }
                  placeholder="What will your workspace offer?"
                />
              </label>

              <div className="studio-modal-actions">
                <button
                  type="button"
                  className="studio-secondary-button"
                  onClick={() => setShowWorkspaceForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="studio-primary-button"
                  disabled={saving}
                >
                  {saving && (
                    <LoaderCircle className="studio-spinner" size={16} />
                  )}
                  Create workspace
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showOfferingForm && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowOfferingForm(false);
            }
          }}
        >
          <section
            className="studio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-offering-modal-title"
          >
            <div className="studio-modal-heading">
              <div>
                <span className="studio-eyebrow">YOUR CATALOGUE</span>
                <h3 id="studio-offering-modal-title">Create an offering</h3>
                <p>Add a learning experience to this workspace.</p>
              </div>
              <button
                type="button"
                className="studio-icon-button"
                onClick={() => setShowOfferingForm(false)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={createOffering} className="studio-form">
              <label>
                Offering title <span>*</span>
                <input
                  required
                  minLength={2}
                  maxLength={150}
                  value={offeringName}
                  onChange={(event) => setOfferingName(event.target.value)}
                  placeholder="e.g. Introduction to Mathematics"
                />
              </label>

              <label>
                Description
                <textarea
                  rows={4}
                  maxLength={3000}
                  value={offeringDescription}
                  onChange={(event) =>
                    setOfferingDescription(event.target.value)
                  }
                  placeholder="Describe what learners can expect."
                />
              </label>

              <div className="studio-modal-actions">
                <button
                  type="button"
                  className="studio-secondary-button"
                  onClick={() => setShowOfferingForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="studio-primary-button"
                  disabled={saving}
                >
                  {saving && (
                    <LoaderCircle className="studio-spinner" size={16} />
                  )}
                  Create offering
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showPackageForm && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowPackageForm(false);
            }
          }}
        >
          <section
            className="studio-modal studio-package-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-package-modal-title"
          >
            <div className="studio-modal-heading">
              <div>
                <span className="studio-eyebrow">OFFERING MANAGEMENT</span>
                <h3 id="studio-package-modal-title">
                  {editingPackage ? "Edit package" : "Create a package"}
                </h3>
                <p>
                  Set the package's pricing, currency and access terms.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-button"
                onClick={() => setShowPackageForm(false)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={savePackage} className="studio-form">
              <label>
                Offering <span>*</span>
                <select
                  required
                  value={packageForm.offeringId}
                  onChange={(event) =>
                    setPackageForm((current) => ({
                      ...current,
                      offeringId: event.target.value,
                    }))
                  }
                  disabled={Boolean(editingPackage)}
                >
                  <option value="" disabled>
                    Select an offering
                  </option>
                  {offerings.map((offering) => (
                    <option key={offering.id} value={offering.id}>
                      {offeringTitle(offering)}
                    </option>
                  ))}
                </select>
                {editingPackage && (
                  <small>
                    The offering cannot be changed when editing an existing
                    package.
                  </small>
                )}
              </label>

              <label>
                Package name <span>*</span>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={packageForm.name}
                  onChange={(event) =>
                    setPackageForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="e.g. Premium access"
                />
              </label>

              <label>
                Description
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={packageForm.description}
                  onChange={(event) =>
                    setPackageForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Describe what this package includes."
                />
              </label>

              <label>
                Pricing model <span>*</span>
                <select
                  value={packageForm.pricingModel}
                  onChange={(event) =>
                    updatePackagePricingModel(
                      event.target.value as PricingModel,
                    )
                  }
                >
                  <option value="free">Free</option>
                  <option value="one_time">One-time payment</option>
                  <option value="subscription">Subscription</option>
                </select>
              </label>

              <div className="studio-package-form-row">
                <label>
                  Price <span>*</span>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={packageForm.pricingModel === "free" ? "0" : packageForm.price}
                    disabled={packageForm.pricingModel === "free"}
                    onChange={(event) =>
                      setPackageForm((current) => ({
                        ...current,
                        price: event.target.value,
                      }))
                    }
                  />
                  <small>
                    {packageForm.pricingModel === "free"
                      ? "Free packages have a price of zero."
                      : "Enter a positive amount."}
                  </small>
                </label>

                <label>
                  Currency <span>*</span>
                  <input
                    required
                    minLength={3}
                    maxLength={3}
                    pattern="[A-Za-z]{3}"
                    value={packageForm.currency}
                    onChange={(event) =>
                      setPackageForm((current) => ({
                        ...current,
                        currency: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="NGN"
                  />
                </label>
              </div>

              {packageForm.pricingModel === "subscription" && (
                <label>
                  Billing interval <span>*</span>
                  <select
                    required
                    value={packageForm.billingInterval}
                    onChange={(event) =>
                      setPackageForm((current) => ({
                        ...current,
                        billingInterval: event.target.value,
                      }))
                    }
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </label>
              )}

              <label>
                Access duration in days
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={packageForm.accessDays}
                  onChange={(event) =>
                    setPackageForm((current) => ({
                      ...current,
                      accessDays: event.target.value,
                    }))
                  }
                  placeholder="Leave blank for no time limit"
                />
                <small>
                  Optional. Leave blank if access is not limited by a fixed
                  number of days.
                </small>
              </label>

              <div className="studio-info-note">
                {editingPackage
                  ? "Saving will update this package's existing record."
                  : "The package will be created as active. You can deactivate it later without deleting its record."}
              </div>

              <div className="studio-modal-actions">
                <button
                  type="button"
                  className="studio-secondary-button"
                  onClick={() => setShowPackageForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="studio-primary-button"
                  disabled={saving || !offerings.length}
                >
                  {saving && (
                    <LoaderCircle className="studio-spinner" size={16} />
                  )}
                  {editingPackage ? "Save changes" : "Create package"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {showConnectionForm && (
        <div
          className="studio-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setShowConnectionForm(false);
            }
          }}
        >
          <section
            className="studio-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-connection-modal-title"
          >
            <div className="studio-modal-heading">
              <div>
                <span className="studio-eyebrow">ARQLIQUE ECOSYSTEM</span>
                <h3 id="studio-connection-modal-title">Connect a product</h3>
                <p>
                  Request a connection between this workspace and a supported
                  product.
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-button"
                onClick={() => setShowConnectionForm(false)}
                disabled={saving}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={connectProduct} className="studio-form">
              <label>
                Product <span>*</span>
                <select
                  value={selectedProductCode}
                  onChange={(event) =>
                    setSelectedProductCode(event.target.value)
                  }
                >
                  {PRODUCT_OPTIONS.map((product) => (
                    <option key={product.code} value={product.code}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="studio-info-note">
                A connection may initially be marked pending. Requesting a
                connection does not itself confirm that the external product
                is fully connected.
              </div>

              <div className="studio-modal-actions">
                <button
                  type="button"
                  className="studio-secondary-button"
                  onClick={() => setShowConnectionForm(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="studio-primary-button"
                  disabled={saving}
                >
                  {saving && (
                    <LoaderCircle className="studio-spinner" size={16} />
                  )}
                  Request connection
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

