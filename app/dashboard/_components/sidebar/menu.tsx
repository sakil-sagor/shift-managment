import type { DashboardNavItem } from "./nav-config";
import MenuItem from "./menu-item";

type SidebarMenuProps = {
  items: DashboardNavItem[];
};

const SidebarMenu = ({ items }: SidebarMenuProps) => {
  return (
    <nav className="grow space-y-1.5 overflow-y-auto p-6">
      {items.map((menu) => (
        <MenuItem key={menu.url} {...menu} />
      ))}
    </nav>
  );
};

export default SidebarMenu;
