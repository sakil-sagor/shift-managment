import { MemberWeek } from "@/app/(member)/member/member-ui";

const MemberWeekPage = async ({ params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return <MemberWeek id={id} />;
};

export default MemberWeekPage;
