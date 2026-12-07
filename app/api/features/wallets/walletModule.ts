import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import { walletListQuerySchema, type WalletListQuery } from "@/schema/financeSchema";
import { Hono } from "hono";
import { walletService } from "./walletService";

const app = new Hono();

app.get("/mine", requiresAuth, async (c) => {
  return c.json(await walletService.mine());
});

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: walletListQuerySchema,
    data: c.req.query(),
  })) as WalletListQuery;
  return c.json(await walletService.list(query));
});

export default app;
