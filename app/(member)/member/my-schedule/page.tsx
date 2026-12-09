import { MyScheduleTabs } from "@/app/(member)/member/my-schedule/my-schedule-tabs";
import { Suspense } from "react";

const MySchedulePage = () => {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="space-y-1 border-b pb-5">
        <h1 className="text-2xl font-semibold tracking-tight">My Schedule</h1>
        <p className="text-sm text-muted-foreground">
          Manage your shifts and track your assignments.
        </p>
      </header>

      <section aria-label="Schedule tabs" className="space-y-4">
        <Suspense
          fallback={
            <p className="text-sm text-muted-foreground">Loading schedule…</p>
          }
        >
          <MyScheduleTabs />
        </Suspense>
      </section>
    </div>
  );
};

export default MySchedulePage;
