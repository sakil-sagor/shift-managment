import type { auth } from "@/lib/auth";

type DashboardSession = typeof auth.$Infer.Session;

const dashboardOverview = ({
  session: _session,
}: {
  session: DashboardSession;
}) => {
  return <div>this is dashboard overview</div>;
};

export default dashboardOverview;
