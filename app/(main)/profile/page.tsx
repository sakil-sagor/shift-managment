import { PendingRoleConfirmation } from "../_components/user-profile/PendingRoleConfirmation";
import { ProxyWorkSummary } from "../_components/user-profile/ProxyWorkSummary";
import { AuthRequired } from "../_components/user-profile/AuthRequired";
import { getSession } from "@/lib/auth";
import { homePathForRole } from "@/lib/post-auth-path";
import { redirect } from "next/navigation";

const ProfilePage = async () => {
  const session = await getSession();

  if (!session) {
    return <AuthRequired />;
  }

  const role = session.user.role;

  if (role === "admin" || role === "member") {
    redirect(homePathForRole(role));
  }

  if (role === "proxy_worker") {
    return <ProxyWorkSummary />;
  }

  return <PendingRoleConfirmation />;
};

export default ProfilePage;
