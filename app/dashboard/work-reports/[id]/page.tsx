import { ReportDetail } from "@/app/dashboard/work-reports/[id]/report-detail";

const WorkReportDetailPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { id } = await params;
  return <ReportDetail id={id} />;
};

export default WorkReportDetailPage;
