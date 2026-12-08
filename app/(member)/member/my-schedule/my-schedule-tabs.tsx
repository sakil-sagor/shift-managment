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
    <Tabs value={activeTab} onValueChange={onTabChange}>
      <TabsList className="grid h-auto w-full grid-cols-2">
        <TabsTrigger value={TAB_ALL} className="px-2 py-2 text-xs sm:text-sm">
          All Schedule
        </TabsTrigger>
        <TabsTrigger value={TAB_MINE} className="px-2 py-2 text-xs sm:text-sm">
          My Assign Schedule
        </TabsTrigger>
      </TabsList>

      <TabsContent value={TAB_ALL} className="mt-6 space-y-4">
        <p className="text-sm text-muted-foreground">
          Browse published weeks and request available shifts.
        </p>
        <MemberWeeks />
      </TabsContent>

      <TabsContent value={TAB_MINE} className="mt-6 space-y-4">
        <p className="text-sm text-muted-foreground">
          Your requested and approved assignments. Pending requests can be
          cancelled.
        </p>
        <MyAssignments />
      </TabsContent>
    </Tabs>
  );
}
