import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  fundListQuerySchema,
  ledgerListQuerySchema,
  type FundListQuery,
  type LedgerListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { fundService } from "./fundService";

const funds = new Hono();
const ledger = new Hono();

funds.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: fundListQuerySchema,
    data: c.req.query(),
  })) as FundListQuery;
  return c.json(await fundService.list(query));
});

ledger.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: ledgerListQuerySchema,
    data: c.req.query(),
  })) as LedgerListQuery;
  return c.json(await fundService.ledger(query));
});

export default funds;
export { ledger as ledgerModule };
