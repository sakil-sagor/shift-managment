import { getSession } from "@/lib/auth";
import { homePathForRole } from "@/lib/post-auth-path";
import { redirect } from "next/navigation";

const AuthContinuePage = async () => {
  const session = await getSession();

  if (!session) {
    redirect("/auth/sign-in");
  }

  redirect(homePathForRole(session.user.role));
};

export default AuthContinuePage;
