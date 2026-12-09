import {
  Bike,
  CalendarDays,
  ClipboardList,
  FileText,
  HardHat,
  Home,
  Landmark,
  LayoutGrid,
  ScrollText,
  UsersRound,
} from "lucide-react";
import type { ReactNode } from "react";

export type DashboardNavItem = {
  title: string;
  url: string;
  icon: ReactNode;
  /** When true, path prefixes of `url` also count as active (for nested routes). */
  matchPrefix?: boolean;
};

export const adminNavItems: DashboardNavItem[] = [
  {
    title: "Dashboard",
    icon: <LayoutGrid className="icon" />,
    url: "/dashboard",
  },
  {
    title: "Back to Home",
    icon: <Home className="icon" />,
    url: "/",
  },
  {
    title: "People Management",
    icon: <UsersRound className="icon" />,
    url: "/dashboard/users",
  },
  {
    title: "Glovo accounts",
    icon: <Bike className="icon" />,
    url: "/dashboard/glovo-accounts",
  },
  {
    title: "Schedules",
    icon: <CalendarDays className="icon" />,
    url: "/dashboard/schedules",
    matchPrefix: true,
  },
  {
    title: "Work reports",
    icon: <ClipboardList className="icon" />,
    url: "/dashboard/work-reports",
  },
  {
    title: "Statement",
    icon: <FileText className="icon" />,
    url: "/dashboard/statement",
  },
  {
    title: "Funds",
    icon: <Landmark className="icon" />,
    url: "/dashboard/funds",
  },
  {
    title: "Proxy payments",
    icon: <HardHat className="icon" />,
    url: "/dashboard/proxy-payments",
  },
  {
    title: "Audit log",
    icon: <ScrollText className="icon" />,
    url: "/dashboard/audit-logs",
  },
];

export const memberNavItems: DashboardNavItem[] = [
  {
    title: "Dashboard",
    icon: <LayoutGrid className="icon" />,
    url: "/member",
  },
  {
    title: "My Schedule",
    icon: <CalendarDays className="icon" />,
    url: "/member/my-schedule",
    matchPrefix: true,
  },
  {
    title: "Reports",
    icon: <ClipboardList className="icon" />,
    url: "/member/reports",
  },
];
