import { MemberDashboard } from "@/app/(member)/member/member-dashboard";
import { MemberWeeks } from "@/app/(member)/member/member-ui";

const MemberHomePage = () => {
  return (
    <div className="space-y-10">
      <MemberDashboard />
      <section id="weeks" className="space-y-4">
        <h2 className="text-2xl font-medium">Published weeks</h2>
        <MemberWeeks />
      </section>
    </div>
  );
};

export default MemberHomePage;
