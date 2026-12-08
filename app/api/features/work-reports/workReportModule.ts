import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { AppValidationError } from "@api/lib/errorHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  adminReportListQuerySchema,
  createMemberWorkReportSchema,
  createWorkReportSchema,
  memberPerformanceQuerySchema,
  memberReportListQuerySchema,
  performanceQuerySchema,
  rejectWorkReportSchema,
  updateMemberWorkReportSchema,
  updateWorkReportSchema,
  workReportIdSchema,
  type AdminReportListQuery,
  type CreateMemberWorkReportInput,
  type CreateWorkReportInput,
  type MemberPerformanceQuery,
  type MemberReportListQuery,
  type PerformanceQuery,
  type RejectWorkReportInput,
  type UpdateMemberWorkReportInput,
  type UpdateWorkReportInput,
} from "@/schema/workReportSchema";
import { Hono } from "hono";
import { workReportService } from "./workReportService";

const app = new Hono();

function rejectShiftDateFields(body: unknown) {
  if (!body || typeof body !== "object") {
    return;
  }

  if ("date" in body || "endDate" in body) {
    throw new AppValidationError(
      "form",
      "The report date comes from the assigned shift.",
      "date" in body ? "date" : "endDate",
    );
  }
}

/*
  @route    GET: /work-reports/mine
  @access   member
*/
app.get("/mine", requiresAuth, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: memberReportListQuerySchema,
    data: c.req.query(),
  })) as MemberReportListQuery;
  return c.json(await workReportService.listMine(query));
});

/*
  @route    GET: /work-reports/mine/eligible
  @access   member
*/
app.get("/mine/eligible", requiresAuth, async (c) => {
  return c.json(await workReportService.listEligible());
});

/*
  @route    GET: /work-reports/mine/performance
  @access   member
*/
app.get("/mine/performance", requiresAuth, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: memberPerformanceQuerySchema,
    data: c.req.query(),
  })) as MemberPerformanceQuery;
  return c.json(await workReportService.performanceMine(query));
});

/*
  @route    GET: /work-reports/mine/:id
  @access   member
*/
app.get("/mine/:id", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await workReportService.getMine(params.id));
});

/*
  @route    POST: /work-reports/mine
  @access   member
*/
app.post("/mine", requiresAuth, async (c) => {
  const raw: unknown = await c.req.json();
  rejectShiftDateFields(raw);
  const body = (await validateInput({
    type: "form",
    schema: createMemberWorkReportSchema,
    data: raw,
  })) as CreateMemberWorkReportInput;
  return c.json(await workReportService.createMine(body), 201);
});

/*
  @route    PUT: /work-reports/mine/:id
  @access   member
*/
app.put("/mine/:id", requiresAuth, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const raw: unknown = await c.req.json();
  rejectShiftDateFields(raw);
  const body = (await validateInput({
    type: "form",
    schema: updateMemberWorkReportSchema,
    data: raw,
  })) as UpdateMemberWorkReportInput;
  return c.json(await workReportService.updateMine(params.id, body));
});

/*
  @route    GET: /work-reports/performance
  @access   admin
*/
app.get("/performance", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: performanceQuerySchema,
    data: c.req.query(),
  })) as PerformanceQuery;
  return c.json(await workReportService.performance(query));
});

/*
  @route    GET: /work-reports
  @access   admin
*/
app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: adminReportListQuerySchema,
    data: c.req.query(),
  })) as AdminReportListQuery;
  return c.json(await workReportService.list(query));
});

/*
  @route    PATCH: /work-reports/:id/submit
  @access   admin
*/
app.patch("/:id/submit", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const raw: unknown = await c.req.json();
  rejectShiftDateFields(raw);
  const body = (await validateInput({
    type: "form",
    schema: updateWorkReportSchema,
    data: raw,
  })) as UpdateWorkReportInput;
  return c.json(await workReportService.submitProxy(params.id, body));
});

/*
  @route    PATCH: /work-reports/:id/accept
  @access   admin
*/
app.patch("/:id/accept", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await workReportService.accept(params.id));
});

/*
  @route    PATCH: /work-reports/:id/reject
  @access   admin
*/
app.patch("/:id/reject", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: rejectWorkReportSchema,
    data: await c.req.json(),
  })) as RejectWorkReportInput;
  return c.json(await workReportService.reject(params.id, body.reviewNote));
});

/*
  @route    GET: /work-reports/:id
  @access   admin
*/
app.get("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await workReportService.get(params.id));
});

/*
  @route    PUT: /work-reports/:id
  @access   admin
*/
app.put("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: workReportIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const raw: unknown = await c.req.json();
  rejectShiftDateFields(raw);
  const body = (await validateInput({
    type: "form",
    schema: updateWorkReportSchema,
    data: raw,
  })) as UpdateWorkReportInput;
  return c.json(await workReportService.updateProxy(params.id, body));
});

export default app;
