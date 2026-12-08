import Header from "@/app/dashboard/_components/header";
import Sidebar from "@/app/dashboard/_components/sidebar";
import type { DashboardNavItem } from "@/app/dashboard/_components/sidebar/nav-config";
import { SidebarProvider } from "@/providers/sidebar-provider";

type DashboardChromeProps = {
  children: React.ReactNode;
  navItems: DashboardNavItem[];
};

const DashboardChrome = ({ children, navItems }: DashboardChromeProps) => {
  return (
    <SidebarProvider>
      <div className="fixed flex size-full">
        <Sidebar navItems={navItems} />
        <div className="flex w-full flex-col overflow-hidden">
          <Header />
          <main className="grow overflow-y-auto bg-zinc-50 p-6 dark:bg-background">
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default DashboardChrome;
