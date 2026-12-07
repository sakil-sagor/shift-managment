import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createSettlementSchema,
  financeIdSchema,
  settlementListQuerySchema,
  type CreateSettlementInput,
  type SettlementListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { settlementService } from "./settlementService";

const app = new Hono();

app.get("/mine", requiresAuth, async (c) => {
  return c.json(await settlementService.mine());
});

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: settlementListQuerySchema,
    data: c.req.query(),
  })) as SettlementListQuery;
  return c.json(await settlementService.list(query));
});

app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createSettlementSchema,
    data: await c.req.json(),
  })) as CreateSettlementInput;
  return c.json(await settlementService.create(body), 201);
});

app.post("/:id/post", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await settlementService.post(params.id));
});

app.post("/:id/void", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await settlementService.void(params.id));
});

export default app;
