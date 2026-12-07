import { Badge } from "@/components/ui/badge";
import type { ScheduleStatus } from "@/schema/scheduleSchema";

export function ScheduleStatusBadge({ status }: { status: ScheduleStatus }) {
  if (status === "published") {
    return <Badge variant="success">Published</Badge>;
  }

  if (status === "closed") {
    return <Badge variant="outline">Closed</Badge>;
  }

  return <Badge variant="secondary">Draft</Badge>;
}
