import { requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  assignmentIdSchema,
  memberAssignmentListQuerySchema,
  memberWeekListQuerySchema,
  shiftIdParamSchema,
  weekIdSchema,
  type MemberAssignmentListQuery,
  type MemberWeekListQuery,
} from "@/schema/assignmentSchema";
import { Hono } from "hono";
import { memberShiftService } from "./memberShiftService";

const app = new Hono();

/*
  @route    GET: /member-shifts/weeks
  @access   member
*/
app.get("/weeks", requiresAuth, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: memberWeekListQuerySchema,
    data: c.req.query(),
  })) as MemberWeekListQuery;
  return c.json(await memberShiftService.listWeeks(query));
});

/*
  @route    GET: /member-shifts/weeks/:id
  @access   member
*/
app.get("/weeks/:id", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: weekIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await memberShiftService.getWeek(params.id));
});

/*
  @route    GET: /member-shifts/assignments
  @access   member
*/
app.get("/assignments", requiresAuth, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: memberAssignmentListQuerySchema,
    data: c.req.query(),
  })) as MemberAssignmentListQuery;
  return c.json(await memberShiftService.listAssignments(query));
});

/*
  @route    POST: /member-shifts/shifts/:shiftId/requests
  @access   active member
*/
app.post("/shifts/:shiftId/requests", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: shiftIdParamSchema,
    data: c.req.param(),
  })) as { shiftId: string };
  return c.json(await memberShiftService.request(params.shiftId), 201);
});

/*
  @route    PATCH: /member-shifts/assignments/:id/cancel
  @access   member
*/
app.patch("/assignments/:id/cancel", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await memberShiftService.cancel(params.id));
});

/*
  @route    GET: /member-shifts/assignments/:id/glovo-pass
  @access   member (approved assignment owner)
*/
app.get("/assignments/:id/glovo-pass", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await memberShiftService.revealGlovoPass(params.id));
});

export default app;
