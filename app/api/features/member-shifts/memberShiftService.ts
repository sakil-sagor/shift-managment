import { assignmentService } from "@/app/api/features/assignments/assignmentService";
import type {
  MemberAssignmentListQuery,
  MemberWeekListQuery,
} from "@/schema/assignmentSchema";

export const memberShiftService = {
  listWeeks: (query: MemberWeekListQuery) => assignmentService.listMemberWeeks(query),
  getWeek: (id: string) => assignmentService.getMemberWeek(id),
  listAssignments: (query: MemberAssignmentListQuery) =>
    assignmentService.listOwnAssignments(query),
  request: (shiftId: string) => assignmentService.requestShift(shiftId),
  cancel: (id: string) => assignmentService.cancelOwnRequest(id),
  revealGlovoPass: (id: string) => assignmentService.revealGlovoPass(id),
};
