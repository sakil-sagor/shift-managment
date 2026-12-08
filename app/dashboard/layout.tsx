import DashboardChrome from "@/app/dashboard/_components/dashboard-chrome";
import { adminNavItems } from "@/app/dashboard/_components/sidebar/nav-config";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

const DashboardLayout = async ({ children }: { children: React.ReactNode }) => {
  const session = await getSession();

  // If not authenticated, redirect to sign-in
  if (!session) {
    redirect("/auth/sign-in");
  }

  // If not admin, redirect to profile
  if (session.user?.role !== "admin") {
    redirect("/profile");
  }

  return (
    <DashboardChrome navItems={adminNavItems}>{children}</DashboardChrome>
  );
};

export default DashboardLayout;
