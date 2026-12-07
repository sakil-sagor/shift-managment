import ScheduleEditor from "./schedule-editor";

const ScheduleDetailsPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { id } = await params;

  return <ScheduleEditor id={id} />;
};

export default ScheduleDetailsPage;
