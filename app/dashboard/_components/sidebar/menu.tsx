import {
  Bike,
  CalendarDays,
  ClipboardList,
  HardHat,
  Home,
  IdCard,
  Landmark,
  LayoutGrid,
  ScrollText,
  UsersRound,
} from "lucide-react";
import MenuItem from "./menu-item";

const SidebarMenu = () => {
  const menuList = [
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
      title: "Users",
      icon: <UsersRound className="icon" />,
      url: "/dashboard/users",
    },
    {
      title: "Members",
      icon: <IdCard className="icon" />,
      url: "/dashboard/members",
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
    },
    {
      title: "Proxy workers",
      icon: <HardHat className="icon" />,
      url: "/dashboard/proxy-workers",
    },
    {
      title: "Work reports",
      icon: <ClipboardList className="icon" />,
      url: "/dashboard/work-reports",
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

  return (
    <nav className="grow space-y-1.5 overflow-y-auto p-6">
      {menuList.map((menu, index) => {
        return <MenuItem key={index} {...menu} />;
      })}
    </nav>
  );
};

export default SidebarMenu;
