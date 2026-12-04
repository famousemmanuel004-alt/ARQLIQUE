
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Activity,
  ArrowRight,
  BookOpen,
  BookText,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Filter,
  GraduationCap,
  Headphones,
  Heart,
  Library,
  LayoutGrid,
  LoaderCircle,
  Plus,
  Search,
  Settings2,
  ShoppingBag,
  Sparkles,
  Store,
  Video,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api/client";
import "./trivia.css";

type TriviaSection =
  | "Discover"
  | "Bookstore"
  | "My Library"
  | "My Store"
  | "Account";

type MaterialType =
  | "book"
  | "ebook"
  | "audiobook"
  | "video"
  | "course_notes"
  | "worksheet"
  | "past_question"
  | "study_guide"
  | "other";

type AccessModel = "free" | "one_time" | "subscription";

type Seller = {
  id: string;
  display_name: string;
  slug: string;
  bio?: string;
  status: "pending" | "active" | "suspended";
  onboarding_status?: string;
  onboarding_risk_score?: number;
  onboarding_checks?: Record<string, unknown>;
  restriction_reason?: string | null;
  activated_at?: string | null;
};

type Material = {
  id: string;
  seller_id?: string;
  title: string;
  slug?: string;
  description?: string;
  material_type: MaterialType;
  access_model: AccessModel;
  price_amount: number;
  currency: string;
  cover_image_url?: string;
  preview_url?: string;
  tags?: string[];
  status?: string;
  seller_name?: string;
  created_at?: string;
};

type LibraryItem = {
  id?: string;
  material_id?: string;
  access_reason?: string;
  granted_at?: string;
  expires_at?: string | null;
  revoked_at?: string | null;
  material?: Material;
  materials?: Material;
};

type ApiEnvelope<T> = {
  success?: boolean;
  data?: T;
  materials?: T;
  items?: T;
  seller?: T;
  sellers?: T;
  stores?: T;
  selected_seller?: T;
  error?: string | { message?: string };
};

const MATERIAL_TYPES: {
  value: MaterialType | "all";
  label: string;
}[] = [
  { value: "all", label: "All materials" },
  { value: "book", label: "Books" },
  { value: "ebook", label: "Ebooks" },
  { value: "audiobook", label: "Audiobooks" },
  { value: "video", label: "Videos" },
  { value: "course_notes", label: "Course notes" },
  { value: "worksheet", label: "Worksheets" },
  { value: "past_question", label: "Past questions" },
  { value: "study_guide", label: "Study guides" },
  { value: "other", label: "Other resources" },
];

const CATEGORIES = [
  "All subjects",
  "Mathematics",
  "Sciences",
  "Technology",
  "Business",
  "Languages",
  "Arts & Humanities",
  "Education",
  "Engineering",
];

const SECTIONS: {
  label: TriviaSection;
  icon: typeof BookOpen;
}[] = [
  { label: "Discover", icon: LayoutGrid },
  { label: "Bookstore", icon: ShoppingBag },
  { label: "My Library", icon: Library },
  { label: "My Store", icon: Store },
  { label: "Account", icon: Settings2 },
];

function unwrapArray<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];

  if (!result || typeof result !== "object") return [];

  const envelope = result as ApiEnvelope<T[]>;

  if (Array.isArray(envelope.data)) return envelope.data;
  if (Array.isArray(envelope.materials)) return envelope.materials;
  if (Array.isArray(envelope.items)) return envelope.items;

  return [];
}

function extractSellers(result: unknown): {
  sellers: Seller[];
  selected: Seller | null;
} {
  if (!result || typeof result !== "object") {
    return { sellers: [], selected: null };
  }

  const envelope = result as ApiEnvelope<unknown>;

  const data =
    envelope.data &&
    typeof envelope.data === "object"
      ? envelope.data as ApiEnvelope<unknown>
      : null;

  const candidates = [
    envelope.sellers,
    envelope.stores,
    data?.sellers,
    data?.stores,
    envelope.data,
  ];

  let sellers: Seller[] = [];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      sellers = candidate as Seller[];
      break;
    }
  }

  if (!sellers.length) {
    const singleSeller =
      envelope.seller &&
      typeof envelope.seller === "object"
        ? envelope.seller
        : data?.seller &&
          typeof data.seller === "object"
          ? data.seller
          : null;

    if (
      singleSeller &&
      "id" in singleSeller &&
      "display_name" in singleSeller
    ) {
      sellers = [singleSeller as Seller];
    }
  }

  const selectedCandidate =
    envelope.selected_seller ??
    data?.selected_seller;

  const selected =
    selectedCandidate &&
    typeof selectedCandidate === "object" &&
    "id" in selectedCandidate
      ? selectedCandidate as Seller
      : sellers[0] ?? null;

  return { sellers, selected };
}

function getApiError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

function formatPrice(amount: number, currency = "NGN") {
  if (amount === 0) return "Free";

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function formatMaterialType(type: MaterialType) {
  return (
    MATERIAL_TYPES.find((item) => item.value === type)?.label ??
    "Educational resource"
  );
}

function getMaterialIcon(type: MaterialType) {
  switch (type) {
    case "book":
    case "ebook":
      return BookOpen;
    case "audiobook":
      return Headphones;
    case "video":
      return Video;
    case "worksheet":
    case "past_question":
    case "course_notes":
      return FileText;
    default:
      return BookText;
  }
}

function MaterialCard({
  material,
  onOpen,
}: {
  material: Material;
  onOpen: (material: Material) => void;
}) {
  const Icon = getMaterialIcon(material.material_type);

  return (
    <article className="trivia-material-card">
      <button
        type="button"
        className="trivia-material-cover"
        onClick={() => onOpen(material)}
        aria-label={`View ${material.title}`}
      >
        {material.cover_image_url ? (
          <img src={material.cover_image_url} alt="" />
        ) : (
          <span className="trivia-cover-placeholder">
            <Icon size={38} strokeWidth={1.4} />
          </span>
        )}

        <span className="trivia-cover-type">
          {formatMaterialType(material.material_type)}
        </span>
      </button>

      <div className="trivia-material-information">
        <div className="trivia-material-meta">
          <span>{material.seller_name || "ARQLIQUE Marketplace"}</span>

          <button
            type="button"
            className="trivia-favourite-button"
            aria-label={`Save ${material.title}`}
            title="Favourite functionality is not connected yet"
            disabled
          >
            <Heart size={17} />
          </button>
        </div>

        <button
          type="button"
          className="trivia-material-title"
          onClick={() => onOpen(material)}
        >
          {material.title}
        </button>

        <p className="trivia-material-description">
          {material.description ||
            "Explore this educational resource on ARQLIQUE Trivia."}
        </p>

        <div className="trivia-material-bottom">
          <strong>
            {material.access_model === "subscription"
              ? "Store subscription"
              : formatPrice(
                  Number(material.price_amount || 0),
                  material.currency,
                )}
          </strong>

          <button
            type="button"
            className="trivia-card-action"
            onClick={() => onOpen(material)}
          >
            View resource
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  onAction,
}: {
  icon: typeof BookOpen;
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="trivia-empty-state">
      <span className="trivia-empty-icon">
        <Icon size={28} />
      </span>

      <h3>{title}</h3>
      <p>{description}</p>

      {action && onAction && (
        <button
          type="button"
          className="trivia-primary-button"
          onClick={onAction}
        >
          {action}
          <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}

export default function TriviaPage() {
  const [section, setSection] = useState<TriviaSection>("Discover");

  const [materials, setMaterials] = useState<Material[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);

  const [sellers, setSellers] = useState<Seller[]>([]);
  const [seller, setSeller] = useState<Seller | null>(null);

  const [loading, setLoading] = useState(true);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [sellerLoading, setSellerLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] =
    useState<MaterialType | "all">("all");
  const [selectedCategory, setSelectedCategory] =
    useState("All subjects");
  const [accessFilter, setAccessFilter] = useState("all");

  const [selectedMaterial, setSelectedMaterial] =
    useState<Material | null>(null);

  const [showCreateMaterial, setShowCreateMaterial] = useState(false);
  const [showCreateSeller, setShowCreateSeller] = useState(false);

  const [sellerName, setSellerName] = useState("");
  const [sellerBio, setSellerBio] = useState("");

  const [materialForm, setMaterialForm] = useState({
    title: "",
    description: "",
    material_type: "ebook" as MaterialType,
    access_model: "free" as AccessModel,
    price_amount: "0",
    currency: "NGN",
    tags: "",
  });

  const loadMaterials = useCallback(async () => {
    try {
      const result = await apiRequest<unknown>(
        "/api/v1/trivia/materials",
      );

      setMaterials(unwrapArray<Material>(result));
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLibrary = useCallback(async () => {
    try {
      const result = await apiRequest<unknown>(
        "/api/v1/trivia/my-materials",
      );

      setLibrary(unwrapArray<LibraryItem>(result));
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const loadSeller = useCallback(async () => {
    try {
      const result = await apiRequest<unknown>(
        "/api/v1/trivia/sellers/me",
      );

      const extracted = extractSellers(result);

      setSellers(extracted.sellers);
      setSeller(extracted.selected);
      setError("");
    } catch (err) {
      // Do not clear existing seller data on a failed request.
      // A failed request must never be treated as "no stores".
      setError(`Unable to load your stores: ${getApiError(err)}`);
    } finally {
      setSellerLoading(false);
    }
  }, []);

  // Initial data loading.
  // The loading functions do not update state synchronously before
  // their API requests, avoiding cascading effect updates.
  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      await Promise.all([
        loadMaterials(),
        loadSeller(),
      ]);

      if (cancelled) return;
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [loadMaterials, loadSeller]);

  // Load section-specific data.
  useEffect(() => {
    let cancelled = false;

    async function loadSectionData() {
      if (section === "My Library") {
        try {
          const result = await apiRequest<unknown>(
            "/api/v1/trivia/my-materials",
          );

          if (!cancelled) {
            setLibrary(unwrapArray<LibraryItem>(result));
          }
        } catch (err) {
          if (!cancelled) {
            setError(getApiError(err));
          }
        } finally {
          if (!cancelled) {
            setLibraryLoading(false);
          }
        }
      }

      if (section === "My Store") {
        try {
          const result = await apiRequest<unknown>(
            "/api/v1/trivia/sellers/me",
          );

          if (!cancelled) {
            const extracted = extractSellers(result);

            setSellers(extracted.sellers);
            setSeller(extracted.selected);
            setError("");
          }
        } catch (err) {
          if (!cancelled) {
            setError(
              `Unable to load your stores: ${getApiError(err)}`,
            );
          }
        } finally {
          if (!cancelled) {
            setSellerLoading(false);
          }
        }
      }
    }

    void loadSectionData();

    return () => {
      cancelled = true;
    };
  }, [section]);

  useEffect(() => {
    function handleProductAction(event: Event) {
      const customEvent = event as CustomEvent<{
        product?: string;
        action?: string;
      }>;

      if (customEvent.detail?.product !== "Trivia") return;

      const action = customEvent.detail.action;

      const sectionMap: Record<string, TriviaSection> = {
        Discover: "Discover",
        Bookstore: "Bookstore",
        "My Library": "My Library",
        "My Store": "My Store",
        Account: "Account",
      };

      if (action && sectionMap[action]) {
        setSection(sectionMap[action]);
      }
    }

    window.addEventListener(
      "arqlique:product-action",
      handleProductAction,
    );

    return () => {
      window.removeEventListener(
        "arqlique:product-action",
        handleProductAction,
      );
    };
  }, []);

  const filteredMaterials = useMemo(() => {
    return materials.filter((material) => {
      const searchText = [
        material.title,
        material.description,
        material.seller_name,
        ...(material.tags || []),
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchText.includes(
        search.trim().toLowerCase(),
      );

      const matchesType =
        selectedType === "all" ||
        material.material_type === selectedType;

      const matchesAccess =
        accessFilter === "all" ||
        material.access_model === accessFilter;

      const matchesCategory =
        selectedCategory === "All subjects" ||
        (material.tags || []).some(
          (tag) =>
            tag.toLowerCase() === selectedCategory.toLowerCase(),
        );

      return (
        matchesSearch &&
        matchesType &&
        matchesAccess &&
        matchesCategory
      );
    });
  }, [
    materials,
    search,
    selectedType,
    accessFilter,
    selectedCategory,
  ]);

  const storeMaterials = useMemo(
    () =>
      materials.filter(
        (material) => material.seller_id === seller?.id,
      ),
    [materials, seller],
  );

  const libraryMaterials = useMemo(
    () =>
      library
        .filter((item) => !item.revoked_at)
        .map((item) => item.material ?? item.materials)
        .filter((item): item is Material => Boolean(item)),
    [library],
  );

  async function createSeller() {
    if (!sellerName.trim()) {
      setError("Please enter a store name.");
      return;
    }

    setSellerLoading(true);
    setError("");
    setSuccess("");

    try {
      await apiRequest(
        "/api/v1/trivia/sellers",
        {
          method: "POST",
          body: JSON.stringify({
            display_name: sellerName.trim(),
            bio: sellerBio.trim(),
          }),
        },
      );

      setSellerName("");
      setSellerBio("");
      setShowCreateSeller(false);

      await loadSeller();

      setSuccess(
        "Your store has been created and submitted for onboarding.",
      );
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setSellerLoading(false);
    }
  }

  async function createMaterial() {
    if (!seller) {
      setError("Select a store before creating a material.");
      return;
    }

    if (seller.status === "suspended") {
      setError("Suspended stores cannot create materials.");
      return;
    }

    if (!materialForm.title.trim()) {
      setError("A material title is required.");
      return;
    }

    const price = Number(materialForm.price_amount);

    if (
      materialForm.access_model === "one_time" &&
      (!Number.isFinite(price) || price <= 0)
    ) {
      setError("Enter a valid one-time purchase price.");
      return;
    }

    if (
      materialForm.access_model === "subscription" &&
      price !== 0
    ) {
      setError(
        "Subscription materials are covered by the store subscription. Their individual price must be zero.",
      );
      return;
    }

    setPublishing(true);
    setError("");
    setSuccess("");

    try {
      await apiRequest(
        "/api/v1/trivia/materials",
        {
          method: "POST",
          body: JSON.stringify({
            seller_id: seller.id,
            title: materialForm.title.trim(),
            description: materialForm.description.trim(),
            material_type: materialForm.material_type,
            access_model: materialForm.access_model,
            price_amount:
              materialForm.access_model === "one_time"
                ? price
                : 0,
            currency: materialForm.currency,
            tags: materialForm.tags
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
            status: "draft",
          }),
        },
      );

      setShowCreateMaterial(false);

      setMaterialForm({
        title: "",
        description: "",
        material_type: "ebook",
        access_model: "free",
        price_amount: "0",
        currency: "NGN",
        tags: "",
      });

      setSuccess("Your material draft has been created.");

      await loadMaterials();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setPublishing(false);
    }
  }

  function renderDiscover() {
    return (
      <>
        <section className="trivia-hero">
          <div className="trivia-hero-copy">
            <span className="trivia-eyebrow">
              <Sparkles size={14} />
              THE ARQLIQUE LEARNING MARKETPLACE
            </span>

            <h1>
              Knowledge worth
              <br />
              <span>discovering.</span>
            </h1>

            <p>
              Discover books, study guides, course notes,
              past questions and educational resources
              from creators and institutions.
            </p>

            <div className="trivia-hero-actions">
              <button
                type="button"
                className="trivia-primary-button"
                onClick={() => setSection("Bookstore")}
              >
                Explore bookstore
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                className="trivia-outline-button"
                onClick={() => setSection("My Library")}
              >
                My library
              </button>
            </div>
          </div>

          <div className="trivia-hero-art">
            <div className="trivia-art-orbit trivia-art-orbit-one" />
            <div className="trivia-art-orbit trivia-art-orbit-two" />

            <div className="trivia-art-card trivia-art-card-one">
              <BookOpen size={31} />
              <span>Books & ebooks</span>
            </div>

            <div className="trivia-art-card trivia-art-card-two">
              <GraduationCap size={31} />
              <span>Study resources</span>
            </div>

            <div className="trivia-art-core">
              <Library size={43} />
            </div>
          </div>
        </section>

        <section className="trivia-quick-stats">
          <article>
            <span className="trivia-stat-icon">
              <BookOpen size={20} />
            </span>
            <div>
              <strong>{materials.length}</strong>
              <span>Available resources</span>
            </div>
          </article>

          <article>
            <span className="trivia-stat-icon">
              <ShoppingBag size={20} />
            </span>
            <div>
              <strong>Discover</strong>
              <span>Educational materials</span>
            </div>
          </article>

          <article>
            <span className="trivia-stat-icon">
              <Library size={20} />
            </span>
            <div>
              <strong>{libraryMaterials.length}</strong>
              <span>Library resources</span>
            </div>
          </article>
        </section>

        <section className="trivia-section-block">
          <div className="trivia-section-heading">
            <div>
              <span className="trivia-section-kicker">
                BROWSE BY INTEREST
              </span>
              <h2>Explore subjects</h2>
              <p>
                Find educational resources across different disciplines.
              </p>
            </div>
          </div>

          <div className="trivia-category-grid">
            {CATEGORIES.map((category) => (
              <button
                type="button"
                key={category}
                className={selectedCategory === category ? "active" : ""}
                onClick={() => {
                  setSelectedCategory(category);
                  setSection("Bookstore");
                }}
              >
                <GraduationCap size={19} />
                <span>{category}</span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        </section>

        <section className="trivia-section-block">
          <div className="trivia-section-heading">
            <div>
              <span className="trivia-section-kicker">
                CURATED FOR DISCOVERY
              </span>
              <h2>Recently published</h2>
              <p>
                Explore the latest educational materials in the marketplace.
              </p>
            </div>

            <button
              type="button"
              className="trivia-text-button"
              onClick={() => setSection("Bookstore")}
            >
              Browse all
              <ArrowRight size={16} />
            </button>
          </div>

          {loading ? (
            <div className="trivia-loading">
              <LoaderCircle className="trivia-spinner" />
              Loading educational resources...
            </div>
          ) : error ? (
            <EmptyState
              icon={Activity}
              title="Catalogue unavailable"
              description={error}
              action="Try again"
              onAction={() => {
                setLoading(true);
                void loadMaterials();
              }}
            />
          ) : materials.length ? (
            <div className="trivia-material-grid">
              {materials.slice(0, 3).map((material) => (
                <MaterialCard
                  key={material.id}
                  material={material}
                  onOpen={setSelectedMaterial}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="The marketplace is getting ready"
              description="Published educational materials will appear here."
              action="Visit bookstore"
              onAction={() => setSection("Bookstore")}
            />
          )}
        </section>
      </>
    );
  }

  function renderBookstore() {
    return (
      <section className="trivia-section-block">
        <div className="trivia-page-heading">
          <div>
            <span className="trivia-section-kicker">
              THE EDUCATIONAL MARKETPLACE
            </span>
            <h1>Bookstore</h1>
            <p>
              Discover educational materials from across the ARQLIQUE ecosystem.
            </p>
          </div>

          <span className="trivia-results-count">
            {filteredMaterials.length} resources
          </span>
        </div>

        <div className="trivia-search-panel">
          <label className="trivia-search-input">
            <Search size={19} />
            <input
              placeholder="Search titles, subjects, creators..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </label>

          <label className="trivia-select-wrap">
            <Filter size={16} />
            <select
              value={selectedType}
              onChange={(event) =>
                setSelectedType(event.target.value as MaterialType | "all")
              }
            >
              {MATERIAL_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>

          <label className="trivia-select-wrap">
            <select
              value={accessFilter}
              onChange={(event) => setAccessFilter(event.target.value)}
            >
              <option value="all">All access types</option>
              <option value="free">Free</option>
              <option value="one_time">One-time purchase</option>
              <option value="subscription">Subscription</option>
            </select>
            <ChevronDown size={15} />
          </label>
        </div>

        <div className="trivia-filter-chips">
          {CATEGORIES.map((category) => (
            <button
              type="button"
              key={category}
              className={selectedCategory === category ? "active" : ""}
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="trivia-loading">
            <LoaderCircle className="trivia-spinner" />
            Loading bookstore...
          </div>
        ) : filteredMaterials.length ? (
          <div className="trivia-material-grid">
            {filteredMaterials.map((material) => (
              <MaterialCard
                key={material.id}
                material={material}
                onOpen={setSelectedMaterial}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Search}
            title="No matching materials"
            description="Try changing your search or adjusting your filters."
            action="Clear filters"
            onAction={() => {
              setSearch("");
              setSelectedType("all");
              setSelectedCategory("All subjects");
              setAccessFilter("all");
            }}
          />
        )}
      </section>
    );
  }

  function renderLibrary() {
    return (
      <section className="trivia-section-block">
        <div className="trivia-page-heading">
          <div>
            <span className="trivia-section-kicker">
              YOUR PERSONAL COLLECTION
            </span>
            <h1>My Library</h1>
            <p>
              Educational resources available through your account.
            </p>
          </div>

          <button
            type="button"
            className="trivia-primary-button"
            onClick={() => setSection("Bookstore")}
          >
            Discover more
            <ArrowRight size={16} />
          </button>
        </div>

        {libraryLoading ? (
          <div className="trivia-loading">
            <LoaderCircle className="trivia-spinner" />
            Loading your library...
          </div>
        ) : libraryMaterials.length ? (
          <div className="trivia-material-grid">
            {libraryMaterials.map((material) => (
              <MaterialCard
                key={material.id}
                material={material}
                onOpen={setSelectedMaterial}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Library}
            title="Your library is waiting"
            description="Materials will appear here when your account has an active entitlement."
            action="Explore bookstore"
            onAction={() => setSection("Bookstore")}
          />
        )}
      </section>
    );
  }

  function renderStore() {
    const storeLoadError = error.startsWith(
      "Unable to load your stores:",
    );

    if (sellerLoading && sellers.length === 0) {
      return (
        <div className="trivia-loading">
          <LoaderCircle className="trivia-spinner" />
          Loading your seller workspace...
        </div>
      );
    }

    // A failed API request must not redirect an existing seller
    // to the store creation form.
    if (storeLoadError) {
      return (
        <EmptyState
          icon={Activity}
          title="Your stores could not be loaded"
          description={error}
          action="Retry loading stores"
          onAction={() => {
            setSellerLoading(true);
            void loadSeller();
          }}
        />
      );
    }

    if (!sellers.length || showCreateSeller) {
      return (
        <section className="trivia-section-block">
          <div className="trivia-page-heading">
            <div>
              <span className="trivia-section-kicker">
                BECOME A CONTRIBUTOR
              </span>
              <h1>{sellers.length ? "Create another store" : "Open your store"}</h1>
              <p>
                Share educational resources with learners across ARQLIQUE.
              </p>
            </div>

            {sellers.length > 0 && (
              <button
                type="button"
                className="trivia-outline-button"
                onClick={() => setShowCreateSeller(false)}
              >
                <ArrowRight size={16} />
                Back to my stores
              </button>
            )}
          </div>

          <div className="trivia-seller-onboarding">
            <span className="trivia-onboarding-icon">
              <Store size={32} />
            </span>

            <h2>Your knowledge can reach further.</h2>
            <p>
              Create your seller profile. New seller accounts go through
              automated onboarding before publishing access is granted.
            </p>

            <div className="trivia-form">
              <label>
                Store name
                <input
                  value={sellerName}
                  onChange={(event) => setSellerName(event.target.value)}
                  placeholder="Enter your store name"
                  maxLength={160}
                />
              </label>

              <label>
                Store description
                <textarea
                  value={sellerBio}
                  onChange={(event) => setSellerBio(event.target.value)}
                  placeholder="Tell learners about your educational resources..."
                  rows={4}
                />
              </label>

              <button
                type="button"
                className="trivia-primary-button"
                disabled={sellerLoading}
                onClick={() => void createSeller()}
              >
                {sellerLoading ? (
                  <LoaderCircle className="trivia-spinner" />
                ) : (
                  <Plus size={17} />
                )}
                Create store
              </button>
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="trivia-section-block">
        <div className="trivia-page-heading">
          <div>
            <span className="trivia-section-kicker">
              SELLER WORKSPACE
            </span>
            <h1>My Stores</h1>
            <p>
              Manage your stores and their educational materials.
            </p>
          </div>

          <button
            type="button"
            className="trivia-outline-button"
            onClick={() => {
              setSellerName("");
              setSellerBio("");
              setError("");
              setShowCreateSeller(true);
            }}
          >
            <Plus size={17} />
            Create another store
          </button>
        </div>

        <div className="trivia-store-selector">
          <label htmlFor="trivia-store-select">Selected store</label>
          <select
            id="trivia-store-select"
            value={seller?.id ?? ""}
            onChange={(event) => {
              const nextSeller =
                sellers.find((item) => item.id === event.target.value) ??
                null;

              setSeller(nextSeller);
            }}
          >
            {sellers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.display_name} — {item.status}
              </option>
            ))}
          </select>
        </div>

        {seller && (
          <>
            <div className="trivia-store-banner">
              <div className="trivia-store-avatar">
                <Store size={29} />
              </div>

              <div>
                <h2>{seller.display_name}</h2>
                <p>{seller.bio || "Your educational materials store."}</p>

                <span>
                  {seller.status === "active"
                    ? "Your seller account is active."
                    : seller.status === "pending"
                      ? "Your seller profile is undergoing onboarding."
                      : "Your seller account is currently suspended."}
                </span>

                {seller.onboarding_status && (
                  <small>
                    Onboarding: {seller.onboarding_status.replaceAll("_", " ")}
                  </small>
                )}

                {seller.restriction_reason && (
                  <small>{seller.restriction_reason}</small>
                )}
              </div>

              <span
                className={`trivia-status-badge trivia-status-${seller.status}`}
              >
                {seller.status}
              </span>
            </div>

            <div className="trivia-store-metrics">
              <article>
                <BookOpen size={20} />
                <strong>{storeMaterials.length}</strong>
                <span>Store materials</span>
              </article>

              <article>
                <Activity size={20} />
                <strong>—</strong>
                <span>Sales activity</span>
              </article>

              <article>
                <ShoppingBag size={20} />
                <strong>—</strong>
                <span>Orders</span>
              </article>
            </div>

            <div className="trivia-store-actions">
              <div>
                <h2>Your materials</h2>
                <p>Manage this store's educational resources.</p>
              </div>

              <button
                type="button"
                className="trivia-primary-button"
                disabled={seller.status === "suspended"}
                onClick={() => {
                  setError("");
                  setShowCreateMaterial(true);
                }}
              >
                <Plus size={17} />
                Add material
              </button>
            </div>

            {seller.status === "pending" && (
              <div className="trivia-notice">
                <Clock3 size={19} />
                <span>
                  Your store is undergoing onboarding. You can prepare
                  material drafts, but publishing is not available yet.
                </span>
              </div>
            )}

            {seller.status === "suspended" && (
              <div className="trivia-notice">
                <Clock3 size={19} />
                <span>
                  This store is suspended. Material creation and publishing
                  are unavailable.
                </span>
              </div>
            )}

            {storeMaterials.length ? (
              <div className="trivia-material-grid">
                {storeMaterials.map((material) => (
                  <MaterialCard
                    key={material.id}
                    material={material}
                    onOpen={setSelectedMaterial}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={BookOpen}
                title="No published materials found"
                description="Your store's published materials will appear here."
                action={
                  seller.status !== "suspended"
                    ? "Create a material draft"
                    : undefined
                }
                onAction={
                  seller.status !== "suspended"
                    ? () => setShowCreateMaterial(true)
                    : undefined
                }
              />
            )}
          </>
        )}
      </section>
    );
  }

  function renderAccount() {
    return (
      <section className="trivia-section-block">
        <div className="trivia-page-heading">
          <div>
            <span className="trivia-section-kicker">
              YOUR MARKETPLACE PROFILE
            </span>
            <h1>Account</h1>
            <p>
              Manage your ARQLIQUE Trivia marketplace experience.
            </p>
          </div>
        </div>

        <div className="trivia-account-panel">
          <div className="trivia-account-icon">
            <GraduationCap size={30} />
          </div>

          <div>
            <h2>Marketplace preferences</h2>
            <p>
              Your Trivia experience uses your existing authenticated
              ARQLIQUE account.
            </p>
          </div>
        </div>

        <div className="trivia-account-links">
          <button
            type="button"
            onClick={() => setSection("My Library")}
          >
            <Library size={19} />
            <span>
              <strong>My library</strong>
              <small>View your available resources</small>
            </span>
            <ArrowRight size={17} />
          </button>

          <button
            type="button"
            onClick={() => setSection("My Store")}
          >
            <Store size={19} />
            <span>
              <strong>Seller workspace</strong>
              <small>Manage your stores</small>
            </span>
            <ArrowRight size={17} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="trivia-page">
      <header className="trivia-header">
        <div className="trivia-header-brand">
          <span className="trivia-brand-icon">
            <BookOpen size={22} />
          </span>

          <div>
            <strong>TRIVIA</strong>
            <span>EDUCATIONAL MARKETPLACE</span>
          </div>
        </div>

        <div className="trivia-header-actions">
          <button
            type="button"
            className="trivia-header-library"
            onClick={() => setSection("My Library")}
          >
            <Library size={18} />
            <span>My Library</span>
          </button>

          <button
            type="button"
            className="trivia-header-store"
            onClick={() => setSection("My Store")}
          >
            <Store size={17} />
            <span>My Store</span>
          </button>
        </div>
      </header>

      <nav className="trivia-navigation">
        {SECTIONS.map(({ label, icon: Icon }) => (
          <button
            type="button"
            key={label}
            className={section === label ? "active" : ""}
            onClick={() => setSection(label)}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>

      <main className="trivia-main">
        {error && (
          <div className="trivia-error-banner">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {success && (
          <div className="trivia-success-banner">
            <CheckCircle2 size={17} />
            <span>{success}</span>
            <button
              type="button"
              onClick={() => setSuccess("")}
              aria-label="Dismiss notification"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {section === "Discover" && renderDiscover()}
        {section === "Bookstore" && renderBookstore()}
        {section === "My Library" && renderLibrary()}
        {section === "My Store" && renderStore()}
        {section === "Account" && renderAccount()}
      </main>

      <footer className="trivia-footer">
        <span>ARQLIQUE TRIVIA</span>
        <span>Knowledge. Access. Opportunity.</span>
      </footer>

      {selectedMaterial && (
        <div
          className="trivia-modal-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedMaterial(null);
            }
          }}
        >
          <section
            className="trivia-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trivia-material-dialog-title"
          >
            <header className="trivia-modal-header">
              <span>RESOURCE DETAILS</span>
              <button
                type="button"
                onClick={() => setSelectedMaterial(null)}
                aria-label="Close material details"
              >
                <X size={20} />
              </button>
            </header>

            <div className="trivia-modal-content">
              {selectedMaterial.cover_image_url && (
                <img
                  className="trivia-modal-cover"
                  src={selectedMaterial.cover_image_url}
                  alt=""
                />
              )}

              <span className="trivia-section-kicker">
                {formatMaterialType(selectedMaterial.material_type)}
              </span>

              <h2 id="trivia-material-dialog-title">
                {selectedMaterial.title}
              </h2>

              <p>
                {selectedMaterial.description ||
                  "No additional description has been provided."}
              </p>

              <div className="trivia-detail-price">
                <span>Access</span>
                <strong>
                  {selectedMaterial.access_model === "subscription"
                    ? "Store subscription required"
                    : formatPrice(
                        Number(selectedMaterial.price_amount || 0),
                        selectedMaterial.currency,
                      )}
                </strong>
              </div>

              <div className="trivia-notice">
                <CheckCircle2 size={18} />
                <span>
                  Access is granted only after the backend confirms
                  the appropriate library entitlement.
                </span>
              </div>

              {selectedMaterial.access_model === "free" ? (
                <button
                  type="button"
                  className="trivia-outline-button"
                  onClick={() => {
                    setSelectedMaterial(null);
                    setSection("My Library");
                  }}
                >
                  <Library size={17} />
                  View my library
                </button>
              ) : (
                <button
                  type="button"
                  className="trivia-primary-button"
                  disabled
                  title="Checkout is not connected to this screen yet."
                >
                  Checkout integration pending
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {showCreateMaterial && (
        <div
          className="trivia-modal-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowCreateMaterial(false);
            }
          }}
        >
          <section
            className="trivia-modal trivia-editor-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trivia-editor-title"
          >
            <header className="trivia-modal-header">
              <span>SELLER WORKSPACE</span>
              <button
                type="button"
                onClick={() => setShowCreateMaterial(false)}
                aria-label="Close material editor"
              >
                <X size={20} />
              </button>
            </header>

            <div className="trivia-modal-content">
              <h2 id="trivia-editor-title">
                Add educational material
              </h2>

              <p>
                Create a draft listing for your selected store.
              </p>

              <div className="trivia-form">
                <label>
                  Store
                  <input
                    value={seller?.display_name ?? ""}
                    readOnly
                  />
                </label>

                <label>
                  Material title
                  <input
                    value={materialForm.title}
                    onChange={(event) =>
                      setMaterialForm({
                        ...materialForm,
                        title: event.target.value,
                      })
                    }
                    placeholder="Enter material title"
                    maxLength={240}
                  />
                </label>

                <label>
                  Description
                  <textarea
                    value={materialForm.description}
                    onChange={(event) =>
                      setMaterialForm({
                        ...materialForm,
                        description: event.target.value,
                      })
                    }
                    rows={4}
                    placeholder="Describe your educational resource"
                  />
                </label>

                <label>
                  Material type
                  <select
                    value={materialForm.material_type}
                    onChange={(event) =>
                      setMaterialForm({
                        ...materialForm,
                        material_type: event.target.value as MaterialType,
                      })
                    }
                  >
                    {MATERIAL_TYPES.filter(
                      (item) => item.value !== "all",
                    ).map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Access model
                  <select
                    value={materialForm.access_model}
                    onChange={(event) =>
                      setMaterialForm({
                        ...materialForm,
                        access_model: event.target.value as AccessModel,
                        price_amount: "0",
                      })
                    }
                  >
                    <option value="free">Free</option>
                    <option value="one_time">One-time purchase</option>
                    <option value="subscription">Store subscription</option>
                  </select>
                </label>

                {materialForm.access_model === "one_time" && (
                  <div className="trivia-form-row">
                    <label>
                      Material price
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={materialForm.price_amount}
                        onChange={(event) =>
                          setMaterialForm({
                            ...materialForm,
                            price_amount: event.target.value,
                          })
                        }
                      />
                    </label>

                    <label>
                      Currency
                      <select
                        value={materialForm.currency}
                        onChange={(event) =>
                          setMaterialForm({
                            ...materialForm,
                            currency: event.target.value,
                          })
                        }
                      >
                        <option value="NGN">NGN</option>
                        <option value="USD">USD</option>
                        <option value="GBP">GBP</option>
                        <option value="EUR">EUR</option>
                      </select>
                    </label>
                  </div>
                )}

                {materialForm.access_model === "subscription" && (
                  <div className="trivia-notice">
                    <CheckCircle2 size={18} />
                    <span>
                      This material will be covered by the store's
                      subscription plan. The individual material price
                      will be zero.
                    </span>
                  </div>
                )}

                <label>
                  Subject tags
                  <input
                    value={materialForm.tags}
                    onChange={(event) =>
                      setMaterialForm({
                        ...materialForm,
                        tags: event.target.value,
                      })
                    }
                    placeholder="Mathematics, Science, Education"
                  />
                </label>

                <div className="trivia-notice">
                  <Clock3 size={18} />
                  <span>
                    This creates a draft listing only. Secure file upload
                    and publishing are separate workflows.
                  </span>
                </div>

                <div className="trivia-editor-actions">
                  <button
                    type="button"
                    className="trivia-outline-button"
                    onClick={() => setShowCreateMaterial(false)}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="trivia-primary-button"
                    disabled={publishing}
                    onClick={() => void createMaterial()}
                  >
                    {publishing ? (
                      <LoaderCircle className="trivia-spinner" />
                    ) : (
                      <Plus size={17} />
                    )}
                    Save draft
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
