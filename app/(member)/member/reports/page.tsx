import { MemberReports } from "@/app/(member)/member/reports/member-reports";

const MemberReportsPage = () => {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-medium">Work reports</h1>
        <p className="text-sm text-muted-foreground">
          Report the shift after it ends. Accepted reports are used for performance.
        </p>
      </div>
      <MemberReports />
    </div>
  );
};

export default MemberReportsPage;
