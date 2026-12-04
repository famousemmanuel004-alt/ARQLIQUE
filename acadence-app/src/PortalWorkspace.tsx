import { useEffect, useState } from "react";

import AcademicsPage from "./pages/AcademicsPage";
import { useWorkspace } from "./contexts/WorkspaceContext";

import {
  LayoutDashboard,
  GraduationCap,
  Users,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileCheck,
  FileText,
  Wallet,
  Settings,
  ShieldCheck,
  Video,
  Library,
  TrendingUp,
  Bell,
  MessagesSquare,
  UserPlus,
  School,
  Megaphone,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";

import { PORTALS, type PortalRole } from "./portals";

interface PortalWorkspaceProps {
  role: PortalRole;
  institutionId: string | null;
  institutionName: string;
  onSignOut: () => void;
}

const icons: Record<string, LucideIcon> = {
  "layout-dashboard": LayoutDashboard,
  "graduation-cap": GraduationCap,
  users: Users,
  "book-open": BookOpen,
  "calendar-days": CalendarDays,
  "clipboard-check": ClipboardCheck,
  "file-check": FileCheck,
  "file-text": FileText,
  wallet: Wallet,
  settings: Settings,
  "shield-check": ShieldCheck,
  video: Video,
  library: Library,
  "trending-up": TrendingUp,
  bell: Bell,
  "messages-square": MessagesSquare,
  "user-plus": UserPlus,
  school: School,
  megaphone: Megaphone,
  "chart-no-axes-combined": TrendingUp,
};

const descriptions: Record<string, string> = {
  Overview: "Your portal dashboard and important information.",

  Admissions: "Manage applications and admission activities.",

  Students: "Access student records and enrolment information.",

  Staff: "Manage teachers and institutional staff.",

  Classes: "Organise classes, streams and academic levels.",

  Academics: "Manage academic sessions, terms and subjects.",

  Timetable: "View and manage academic schedules.",

  Attendance: "Access attendance information and records.",

  Assessments: "Manage examinations, assessments and results.",

  Finance: "Access institutional financial information.",

  Reports: "Review institutional reports and analytics.",

  "Access management":
    "Review institutional roles, memberships and access.",

  Settings: "Manage institution profile and preferences.",

  "My classes": "View your assigned classes and learners.",

  "My subjects": "Your enrolled subjects and learning courses.",

  Assignments: "Your assignments and submission information.",

  "My results": "Your published academic results.",

  "Learning materials": "Learning resources for your subjects.",

  "Virtual classes": "Your online learning sessions.",

  "My progress": "Your academic progress information.",

  Notifications: "Important learning and institutional updates.",

  Communications: "Institutional messages and communication.",

  "My children": "Access the institutional records of your children.",

  "Academic progress":
    "Review your children's academic progress.",

  "Fees and payments": "Access institutional fee information.",
};

function InformationCard({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="portal-feature-card">
      <span className="portal-card-icon">
        <Icon size={23} aria-hidden="true" />
      </span>

      <strong>{title}</strong>

      <span>{description}</span>
    </div>
  );
}

export default function PortalWorkspace({
  role,
  institutionId,
  institutionName,
  onSignOut,
}: PortalWorkspaceProps) {
  const {
    selectWorkspace,
    clearWorkspace,
  } = useWorkspace();

  const [activePage, setActivePage] = useState("Overview");

  const [sidebarOpen, setSidebarOpen] = useState(false);

  // --------------------------------------------------
  // SHARED WORKSPACE CONTEXT
  // --------------------------------------------------

  useEffect(() => {
    if (!institutionId) {
      window.sessionStorage.removeItem(
        "acadence-selected-institution",
      );

      window.sessionStorage.removeItem(
        "acadence-selected-role",
      );

      clearWorkspace();

      return;
    }

    const resolvedInstitutionName =
      institutionName?.trim() || "Institution workspace";

    window.sessionStorage.setItem(
      "acadence-selected-institution",
      institutionId,
    );

    window.sessionStorage.setItem(
      "acadence-selected-role",
      role,
    );

    selectWorkspace({
      kind: "institution",
      id: institutionId,
      name: resolvedInstitutionName,
      role,
    });
  }, [
    institutionId,
    institutionName,
    role,
    selectWorkspace,
    clearWorkspace,
  ]);

  // Reset navigation when the selected institutional
  // workspace or role changes.
  useEffect(() => {
    setActivePage("Overview");
    setSidebarOpen(false);
  }, [institutionId, role]);

  // --------------------------------------------------
  // PORTAL CONFIGURATION
  // --------------------------------------------------

  const portal = PORTALS[role];

  const navigationItems = portal.navigation ?? [];

  const activeItem = navigationItems.find(
    (item) => item.label === activePage,
  );

  const ActiveIcon =
    icons[activeItem?.icon ?? "layout-dashboard"] ??
    LayoutDashboard;

  const isAdministrator = role === "institution_admin";

  const isStudent = role === "student";

  const isTeacher = role === "teacher";

  const isParent = role === "parent";

  const availableSections = navigationItems.filter(
    (item) => item.label !== "Overview",
  );

  const description =
    activeItem?.description ??
    descriptions[activePage] ??
    "Information for your institutional workspace.";

  const resolvedInstitutionName =
    institutionName?.trim() || "Institution workspace";

  // --------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------

  function navigate(page: string) {
    setActivePage(page);
    setSidebarOpen(false);
  }

  // --------------------------------------------------
  // MAIN PORTAL
  // --------------------------------------------------

  return (
    <div className="portal-layout">

      {sidebarOpen && (
        <button
          type="button"
          className="portal-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR */}

      <aside
        className={`portal-sidebar ${
          sidebarOpen ? "portal-sidebar-open" : ""
        }`}
      >

        <div className="portal-brand">

          <img
            src="/Glossy Arqlique App Icon.jpg"
            alt="ARQLIQUE"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />

          <span>ARQLIQUE</span>

          <button
            type="button"
            className="portal-mobile-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </button>

        </div>

        {/* INSTITUTION IDENTITY */}

        <div className="portal-institution">

          <span className="portal-institution-label">
            YOUR INSTITUTION
          </span>

          <strong>
            {resolvedInstitutionName}
          </strong>

          <span>{portal.title}</span>

        </div>

        {/* ROLE-BASED NAVIGATION */}

        <nav
          className="portal-navigation"
          aria-label="Institutional portal navigation"
        >

          <span className="portal-nav-heading">
            WORKSPACE
          </span>

          {navigationItems.map((item) => {
            const Icon =
              icons[item.icon] ?? LayoutDashboard;

            const selected = activePage === item.label;

            return (
              <button
                type="button"
                key={item.label}
                className={`portal-nav-item ${
                  selected ? "portal-nav-active" : ""
                }`}
                aria-current={
                  selected ? "page" : undefined
                }
                onClick={() => navigate(item.label)}
              >

                <Icon
                  size={19}
                  aria-hidden="true"
                />

                <span>{item.label}</span>

              </button>
            );
          })}

        </nav>

        {/* SIGN OUT */}

        <button
          type="button"
          className="portal-signout"
          onClick={onSignOut}
        >

          <LogOut size={19} />

          <span>Sign out</span>

        </button>

      </aside>

      {/* MAIN CONTENT */}

      <main className="portal-main">

        {/* TOPBAR */}

        <header className="portal-topbar">

          <button
            type="button"
            className="portal-menu-button"
            aria-label="Open navigation"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={22} />
          </button>

          <div className="portal-breadcrumb">

            <span>Workspace</span>

            <span aria-hidden="true">/</span>

            <strong>{activePage}</strong>

          </div>

          <div className="portal-topbar-brand">
            ARQLIQUE
          </div>

        </header>

        {/* PAGE CONTENT */}

        <section className="portal-content">

          {/* PAGE INTRODUCTION */}

          <div className="portal-welcome">

            <div>

              <span className="portal-eyebrow">
                {portal.title}
              </span>

              <h1>
                {activePage === "Overview"
                  ? portal.welcomeMessage
                  : activePage}
              </h1>

              <p>
                {activePage === "Overview"
                  ? portal.description
                  : description}
              </p>

            </div>

            <div className="portal-welcome-icon">

              <ActiveIcon
                size={30}
                aria-hidden="true"
              />

            </div>

          </div>

          {/* OVERVIEW DASHBOARD */}

          {activePage === "Overview" ? (

            <>

              <div className="portal-section-heading">

                <h2>
                  {isAdministrator
                    ? "Institution management"
                    : isStudent
                      ? "Your learning workspace"
                      : isTeacher
                        ? "Your teaching workspace"
                        : isParent
                          ? "Family workspace"
                          : "Your workspace"}
                </h2>

                <span>
                  {availableSections.length} available areas
                </span>

              </div>

              {/* ROLE-BASED MODULE CARDS */}

              <div className="portal-card-grid">

                {availableSections.map((item) => {

                  const Icon =
                    icons[item.icon] ?? LayoutDashboard;

                  return (
                    <button
                      type="button"
                      key={item.label}
                      className="portal-feature-card"
                      onClick={() => navigate(item.label)}
                    >

                      <span className="portal-card-icon">

                        <Icon
                          size={23}
                          aria-hidden="true"
                        />

                      </span>

                      <strong>{item.label}</strong>

                      <span>{item.description}</span>

                    </button>
                  );
                })}

              </div>

              {/* INSTITUTION CONNECTION */}

              <div className="portal-module-panel">

                <div className="portal-module-icon">

                  <ShieldCheck
                    size={25}
                    aria-hidden="true"
                  />

                </div>

                <h2>
                  Connected institutional workspace
                </h2>

                <p>
                  Your portal is associated with your
                  selected institutional membership.
                </p>

                {institutionId ? (

                  <div className="portal-module-success">

                    <ShieldCheck
                      size={17}
                      aria-hidden="true"
                    />

                    <span>
                      Institution context selected.
                    </span>

                  </div>

                ) : (

                  <div className="portal-module-notice">

                    No institution ID is available in the
                    current portal context.

                  </div>

                )}

              </div>

            </>

          ) : (

            /* INDIVIDUAL PORTAL MODULES */

            activePage === "Academics" &&
            isAdministrator ? (

              <AcademicsPage />

            ) : (

              <div className="portal-module-panel">

                <div className="portal-module-icon">

                  <ActiveIcon
                    size={27}
                    aria-hidden="true"
                  />

                </div>

                <h2>{activePage}</h2>

                <p>{description}</p>

                <div className="portal-section-heading">

                  <h2>Workspace information</h2>

                </div>

                <div className="portal-card-grid">

                  <InformationCard
                    title="Institution"
                    description={resolvedInstitutionName}
                    icon={School}
                  />

                  <InformationCard
                    title="Portal"
                    description={portal.title}
                    icon={GraduationCap}
                  />

                  <InformationCard
                    title="Access"
                    description={
                      "Using your existing institutional membership."
                    }
                    icon={ShieldCheck}
                  />

                </div>

                <div className="portal-module-notice">

                  {isAdministrator

                    ? "Institution management operations will appear here as their authorised backend services are connected."

                    : isStudent

                      ? "Your academic and learning information will appear here through your authorised institutional services."

                      : isTeacher

                        ? "Your teaching, class and student management services will appear here when connected."

                        : isParent

                          ? "Your children's verified institutional information will appear here when connected."

                          : "Information for this module will appear when its authorised services are connected."}

                </div>

              </div>

            )

          )}

        </section>

        {/* FOOTER */}

        <footer className="main-footer">

          <span>
            ARQLIQUE · Institutional workspace
          </span>

          <span>
            Connected learning and administration.
          </span>

        </footer>

      </main>

    </div>
  );
}