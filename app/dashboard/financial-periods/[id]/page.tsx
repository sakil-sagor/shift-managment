import { PeriodDetail } from "@/app/dashboard/financial-periods/[id]/period-detail";

const FinancialPeriodDetailPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { id } = await params;
  return <PeriodDetail id={id} />;
};

export default FinancialPeriodDetailPage;
