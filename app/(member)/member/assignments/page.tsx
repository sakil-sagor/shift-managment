import { redirect } from "next/navigation";

const MemberAssignmentsPage = () => {
  redirect("/member/my-schedule?tab=mine");
};

export default MemberAssignmentsPage;
