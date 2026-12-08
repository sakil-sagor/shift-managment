import DashboardChrome from "@/app/dashboard/_components/dashboard-chrome";
import { memberNavItems } from "@/app/dashboard/_components/sidebar/nav-config";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { redirect } from "next/navigation";

const MemberLayout = async ({ children }: { children: React.ReactNode }) => {
  const session = await getSession();

  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  if (session.user.role === "admin") {
    redirect("/dashboard");
  }

  if (session.user.role !== "member") {
    redirect("/profile");
  }

  const profile = await prisma.member_profiles.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });

  if (!profile) {
    redirect("/profile");
  }

  return (
    <DashboardChrome navItems={memberNavItems}>{children}</DashboardChrome>
  );
};

export default MemberLayout;
