import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createScheduleSchema,
  createShiftSchema,
  scheduleIdSchema,
  scheduleListQuerySchema,
  scheduleShiftParamsSchema,
  updateShiftSchema,
  type CreateScheduleInput,
  type CreateShiftInput,
  type ScheduleListQuery,
  type UpdateShiftInput,
} from "@/schema/scheduleSchema";
import { Hono } from "hono";
import { scheduleService } from "./scheduleService";

const app = new Hono();

/*
  @route    GET: /schedules
  @access   admin
  @desc     List weekly schedules
*/
app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: scheduleListQuerySchema,
    data: c.req.query(),
  })) as ScheduleListQuery;
  const result = await scheduleService.getSchedules(query);
  return c.json(result);
});

/*
  @route    POST: /schedules
  @access   admin
  @desc     Create a draft schedule for a Monday
*/
app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createScheduleSchema,
    data: await c.req.json(),
  })) as CreateScheduleInput;
  const result = await scheduleService.createSchedule(body);
  return c.json(result, 201);
});

/*
  @route    GET: /schedules/:id
  @access   admin
  @desc     Get one schedule and its shifts
*/
app.get("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const result = await scheduleService.getSchedule(params.id);
  return c.json(result);
});

/*
  @route    PATCH: /schedules/:id/publish
  @access   admin
  @desc     Publish a draft schedule
*/
app.patch("/:id/publish", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const result = await scheduleService.publishSchedule(params.id);
  return c.json(result);
});

/*
  @route    PATCH: /schedules/:id/close
  @access   admin
  @desc     Close a published schedule
*/
app.patch("/:id/close", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const result = await scheduleService.closeSchedule(params.id);
  return c.json(result);
});

/*
  @route    DELETE: /schedules/:id
  @access   admin
  @desc     Delete a draft schedule
*/
app.delete("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const result = await scheduleService.deleteSchedule(params.id);
  return c.json(result);
});

/*
  @route    POST: /schedules/:id/shifts
  @access   admin
  @desc     Add a shift to a draft or published schedule
*/
app.post("/:id/shifts", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: createShiftSchema,
    data: await c.req.json(),
  })) as CreateShiftInput;
  const result = await scheduleService.createShift(params.id, body);
  return c.json(result, 201);
});

/*
  @route    PUT: /schedules/:id/shifts/:shiftId
  @access   admin
  @desc     Update a shift on a draft or published schedule
*/
app.put("/:id/shifts/:shiftId", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleShiftParamsSchema,
    data: c.req.param(),
  })) as { id: string; shiftId: string };
  const body = (await validateInput({
    type: "form",
    schema: updateShiftSchema,
    data: await c.req.json(),
  })) as UpdateShiftInput;
  const result = await scheduleService.updateShift(
    params.id,
    params.shiftId,
    body,
  );
  return c.json(result);
});

/*
  @route    DELETE: /schedules/:id/shifts/:shiftId
  @access   admin
  @desc     Delete a shift from a draft or published schedule
*/
app.delete("/:id/shifts/:shiftId", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: scheduleShiftParamsSchema,
    data: c.req.param(),
  })) as { id: string; shiftId: string };
  const result = await scheduleService.deleteShift(params.id, params.shiftId);
  return c.json(result);
});

export default app;
