import type { auth } from "@/lib/auth";
import { AdminDashboard } from "./admin-dashboard";

type DashboardSession = typeof auth.$Infer.Session;

const dashboardOverview = ({
  session: _session,
}: {
  session: DashboardSession;
}) => {
  return <AdminDashboard />;
};

export default dashboardOverview;
