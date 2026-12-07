import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createExpenseSchema,
  expenseListQuerySchema,
  financeIdSchema,
  type CreateExpenseInput,
  type ExpenseListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { expenseService } from "./expenseService";

const app = new Hono();

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: expenseListQuerySchema,
    data: c.req.query(),
  })) as ExpenseListQuery;
  return c.json(await expenseService.list(query));
});

app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createExpenseSchema,
    data: await c.req.json(),
  })) as CreateExpenseInput;
  return c.json(await expenseService.create(body), 201);
});

app.post("/:id/reverse", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await expenseService.reverse(params.id));
});

export default app;
