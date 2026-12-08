import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  assignBodySchema,
  assignmentIdSchema,
  assignmentListQuerySchema,
  assignmentSummaryParamsSchema,
  decisionBodySchema,
  setProxyRateSchema,
  shiftIdParamSchema,
  type AssignBody,
  type AssignmentListQuery,
  type DecisionBody,
  type SetProxyRateInput,
} from "@/schema/assignmentSchema";
import { Hono } from "hono";
import { assignmentService } from "./assignmentService";

const app = new Hono();

/*
  @route    GET: /assignments
  @access   admin
*/
app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: assignmentListQuerySchema,
    data: c.req.query(),
  })) as AssignmentListQuery;
  return c.json(await assignmentService.list(query));
});

/*
  @route    PATCH: /assignments/:id/approve
  @access   admin
*/
app.patch("/:id/approve", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: decisionBodySchema,
    data: await readJson(c),
  })) as DecisionBody;
  return c.json(await assignmentService.approve(params.id, body));
});

/*
  @route    PATCH: /assignments/:id/reject
  @access   admin
*/
app.patch("/:id/reject", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: decisionBodySchema,
    data: await readJson(c),
  })) as DecisionBody;
  return c.json(await assignmentService.reject(params.id, body));
});

/*
  @route    PATCH: /assignments/:id/cancel
  @access   admin
*/
app.patch("/:id/cancel", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: decisionBodySchema,
    data: await readJson(c),
  })) as DecisionBody;
  return c.json(await assignmentService.cancel(params.id, body));
});

/*
  @route    POST: /assignments/:id/reassign
  @access   admin
*/
app.post("/:id/reassign", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: assignBodySchema,
    data: await readJson(c),
  })) as AssignBody;
  return c.json(await assignmentService.reassign(params.id, body));
});

/*
  @route    PATCH: /assignments/:id/proxy-rate
  @access   admin
*/
app.patch("/:id/proxy-rate", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: setProxyRateSchema,
    data: await readJson(c),
  })) as SetProxyRateInput;
  return c.json(await assignmentService.setProxyRate(params.id, body));
});

export const scheduleAssignmentRoutes = new Hono();

/*
  @route    GET: /schedules/:id/assignment-summary
  @access   admin
*/
scheduleAssignmentRoutes.get("/:id/assignment-summary", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: assignmentSummaryParamsSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await assignmentService.summary(params.id));
});

export const shiftAssignmentRoutes = new Hono();

/*
  @route    POST: /shifts/:shiftId/assignments
  @access   admin
*/
shiftAssignmentRoutes.post("/:shiftId/assignments", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: shiftIdParamSchema,
    data: c.req.param(),
  })) as { shiftId: string };
  const body = (await validateInput({
    type: "form",
    schema: assignBodySchema,
    data: await readJson(c),
  })) as AssignBody;
  return c.json(await assignmentService.directAssign(params.shiftId, body), 201);
});

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return {};
  }
}

export default app;
