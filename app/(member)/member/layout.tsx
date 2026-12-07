import { MemberHeader } from "@/app/(member)/member/member-ui";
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
    <div className="min-h-screen bg-zinc-50 dark:bg-background">
      <MemberHeader name={session.user.name} />
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
};

export default MemberLayout;
