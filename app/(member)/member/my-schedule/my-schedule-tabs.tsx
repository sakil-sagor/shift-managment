"use client";

import { MyAssignments } from "@/app/(member)/member/my-assignments";
import { MemberWeeks } from "@/app/(member)/member/member-ui";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

const TAB_ALL = "all";
const TAB_MINE = "mine";

function resolveTab(value: string | null): typeof TAB_ALL | typeof TAB_MINE {
  return value === TAB_MINE ? TAB_MINE : TAB_ALL;
}

export function MyScheduleTabs() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = resolveTab(searchParams.get("tab"));

  const onTabChange = useCallback(
    (value: string) => {
      const tab = resolveTab(value);
      const params = new URLSearchParams(searchParams.toString());
      if (tab === TAB_ALL) {
        params.delete("tab");
      } else {
        params.set("tab", tab);
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  return (
    <Tabs value={activeTab} onValueChange={onTabChange} className="gap-4">
      <TabsList className="grid h-11 w-full grid-cols-2 rounded-xl bg-muted/80 p-1">
        <TabsTrigger
          value={TAB_ALL}
          className="h-9 rounded-lg px-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
        >
          All Schedule
        </TabsTrigger>
        <TabsTrigger
          value={TAB_MINE}
          className="h-9 rounded-lg px-2 text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
        >
          My Assignments
        </TabsTrigger>
      </TabsList>

      <TabsContent value={TAB_ALL} className="mt-0 space-y-4 focus-visible:outline-none">
        <div className="space-y-1">
          <h2 className="text-sm font-medium">Published weeks</h2>
          <p className="text-sm text-muted-foreground">
            Open a week to review shifts and request available slots.
          </p>
        </div>
        <MemberWeeks />
      </TabsContent>

      <TabsContent value={TAB_MINE} className="mt-0 space-y-4 focus-visible:outline-none">
        <div className="space-y-1">
          <h2 className="text-sm font-medium">Your assignments</h2>
          <p className="text-sm text-muted-foreground">
            Track requests and cancel pending ones before they are reviewed.
          </p>
        </div>
        <MyAssignments />
      </TabsContent>
    </Tabs>
  );
}
