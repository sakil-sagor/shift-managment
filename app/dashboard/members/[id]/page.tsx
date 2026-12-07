import MemberDetails from "./member-details";

const MemberDetailsPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { id } = await params;

  return <MemberDetails id={id} />;
};

export default MemberDetailsPage;
