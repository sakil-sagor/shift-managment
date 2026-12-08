import { MyScheduleTabs } from "@/app/(member)/member/my-schedule/my-schedule-tabs";
import { Suspense } from "react";

const MySchedulePage = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium">My Schedule</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          View published schedules and manage your shift assignments.
        </p>
      </div>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading schedule…</p>
        }
      >
        <MyScheduleTabs />
      </Suspense>
    </div>
  );
};

export default MySchedulePage;
