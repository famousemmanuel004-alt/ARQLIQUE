export type PortalRole =
| "institution_admin"
| "teacher"
| "student"
| "parent";

export interface PortalNavigationItem {
label: string;
description: string;
icon: string;
}

export interface PortalDefinition {
role: PortalRole;
title: string;
description: string;
welcomeMessage: string;
navigation: PortalNavigationItem[];
}

export const PORTALS: Record<PortalRole, PortalDefinition> = {
institution_admin: {
role: "institution_admin",
title: "Administrator Portal",
description: "Manage your institution from one connected workspace.",
welcomeMessage: "Your institution at a glance.",
navigation: [
{
label: "Overview",
description: "Institution dashboard and key information",
icon: "layout-dashboard",
},
{
label: "Admissions",
description: "Applications and student admissions",
icon: "user-plus",
},
{
label: "Students",
description: "Student records and enrolments",
icon: "graduation-cap",
},
{
label: "Staff",
description: "Teachers and staff management",
icon: "users",
},
{
label: "Classes",
description: "Classes, streams and class assignments",
icon: "school",
},
{
label: "Academics",
description: "Academic sessions, terms and subjects",
icon: "book-open",
},
{
label: "Timetable",
description: "Institution timetables and scheduling",
icon: "calendar-days",
},
{
label: "Attendance",
description: "Institution-wide attendance records",
icon: "clipboard-check",
},
{
label: "Assessments",
description: "Examinations, grading and results",
icon: "file-check",
},
{
label: "Finance",
description: "Fees, payments and financial records",
icon: "wallet",
},
{
label: "Reports",
description: "Institutional reports and analytics",
icon: "chart-no-axes-combined",
},
{
label: "Access management",
description: "Roles, permissions and institutional access",
icon: "shield-check",
},
{
label: "Settings",
description: "Institution profile and preferences",
icon: "settings",
},
],
},

teacher: {
role: "teacher",
title: "Teacher Portal",
description: "Everything you need to teach and support your students.",
welcomeMessage: "Your teaching workspace.",
navigation: [
{
label: "Overview",
description: "Teaching dashboard and upcoming activities",
icon: "layout-dashboard",
},
{
label: "My classes",
description: "Assigned classes and student lists",
icon: "school",
},
{
label: "Attendance",
description: "Record and review class attendance",
icon: "clipboard-check",
},
{
label: "Assignments",
description: "Create assignments and review submissions",
icon: "file-text",
},
{
label: "Assessments",
description: "Prepare assessments and manage grades",
icon: "file-check",
},
{
label: "Learning materials",
description: "Teaching resources and course materials",
icon: "book-open",
},
{
label: "Timetable",
description: "Your classes and teaching schedule",
icon: "calendar-days",
},
{
label: "Students",
description: "Student progress in your assigned classes",
icon: "users",
},
{
label: "Communications",
description: "Relevant school communications",
icon: "messages-square",
},
],
},

student: {
role: "student",
title: "Student Portal",
description: "Your learning, classes and academic progress in one place.",
welcomeMessage: "Welcome to your learning workspace.",
navigation: [
{
label: "Overview",
description: "Your learning dashboard",
icon: "layout-dashboard",
},
{
label: "My subjects",
description: "Your enrolled subjects and courses",
icon: "book-open",
},
{
label: "Timetable",
description: "Your class schedule",
icon: "calendar-days",
},
{
label: "Assignments",
description: "Upcoming work and submissions",
icon: "file-text",
},
{
label: "Assessments",
description: "Assessments and examination information",
icon: "file-check",
},
{
label: "My results",
description: "Your published grades and results",
icon: "chart-no-axes-combined",
},
{
label: "Attendance",
description: "Your attendance record",
icon: "clipboard-check",
},
{
label: "Learning materials",
description: "Resources for your subjects",
icon: "library",
},
{
label: "Virtual classes",
description: "Online lessons and learning sessions",
icon: "video",
},
{
label: "My progress",
description: "Your academic progress",
icon: "trending-up",
},
{
label: "Notifications",
description: "Important learning updates",
icon: "bell",
},
],
},

parent: {
role: "parent",
title: "Parent Portal",
description: "Stay connected with your children's education.",
welcomeMessage: "Your family's school connection.",
navigation: [
{
label: "Overview",
description: "Your linked children's school updates",
icon: "layout-dashboard",
},
{
label: "My children",
description: "Children linked to your account",
icon: "users",
},
{
label: "Attendance",
description: "Attendance information for your children",
icon: "clipboard-check",
},
{
label: "Academic progress",
description: "Progress and teacher feedback",
icon: "trending-up",
},
{
label: "Results",
description: "Published results and reports",
icon: "file-check",
},
{
label: "Timetables",
description: "Your children's class schedules",
icon: "calendar-days",
},
{
label: "Fees and payments",
description: "Relevant fee statements and payments",
icon: "wallet",
},
{
label: "Announcements",
description: "School news and important updates",
icon: "megaphone",
},
{
label: "Communications",
description: "School and teacher communications",
icon: "messages-square",
},
],
},
};

export const PORTAL_ROLES = Object.keys(PORTALS) as PortalRole[];
