import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  dashboardRangeQuerySchema,
  type DashboardRangeQuery,
} from "@/schema/dashboardSchema";
import { Hono } from "hono";
import { dashboardService } from "./dashboardService";

const app = new Hono();

/*
  @route    GET: /dashboard/admin
  @access   admin
*/
app.get("/admin", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: dashboardRangeQuerySchema,
    data: c.req.query(),
  })) as DashboardRangeQuery;

  return c.json(await dashboardService.admin(query));
});

/*
  @route    GET: /dashboard/member
  @access   member
*/
app.get("/member", requiresAuth, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: dashboardRangeQuerySchema,
    data: c.req.query(),
  })) as DashboardRangeQuery;

  return c.json(await dashboardService.member(query));
});

export default app;
