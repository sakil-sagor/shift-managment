import { MyAssignments } from "@/app/(member)/member/my-assignments";

const MemberAssignmentsPage = () => {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-medium">My assignments</h1>
      <MyAssignments />
    </div>
  );
};

export default MemberAssignmentsPage;
