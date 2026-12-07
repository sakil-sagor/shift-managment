import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  calculatePeriodSchema,
  createFinancialPeriodSchema,
  financeIdSchema,
  financialPeriodListQuerySchema,
  type CalculatePeriodInput,
  type CreateFinancialPeriodInput,
  type FinancialPeriodListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { financialPeriodService } from "./financialPeriodService";

const app = new Hono();

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: financialPeriodListQuerySchema,
    data: c.req.query(),
  })) as FinancialPeriodListQuery;
  return c.json(await financialPeriodService.list(query));
});

app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createFinancialPeriodSchema,
    data: await c.req.json(),
  })) as CreateFinancialPeriodInput;
  return c.json(await financialPeriodService.create(body), 201);
});

app.get("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await financialPeriodService.get(params.id));
});

app.post("/:id/calculate", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: calculatePeriodSchema,
    data: await c.req.json().catch(() => ({})),
  })) as CalculatePeriodInput;
  return c.json(await financialPeriodService.calculate(params.id, body));
});

app.post("/:id/reopen", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await financialPeriodService.reopen(params.id));
});

app.post("/:id/post", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await financialPeriodService.post(params.id));
});

app.post("/:id/void", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await financialPeriodService.void(params.id));
});

export default app;
