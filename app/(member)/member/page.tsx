import { MemberWeeks } from "@/app/(member)/member/member-ui";

const MemberHomePage = () => {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-medium">Published weeks</h1>
      <MemberWeeks />
    </div>
  );
};

export default MemberHomePage;
