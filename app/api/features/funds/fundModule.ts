import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createMemberFundSchema,
  memberFundListQuerySchema,
  type CreateMemberFundInput,
  type MemberFundListQuery,
} from "@/schema/memberFundSchema";
import { Hono } from "hono";
import { fundService } from "./fundService";

const funds = new Hono();

funds.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: memberFundListQuerySchema,
    data: c.req.query(),
  })) as MemberFundListQuery;
  return c.json(await fundService.list(query));
});

funds.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createMemberFundSchema,
    data: await c.req.json(),
  })) as CreateMemberFundInput;
  return c.json(await fundService.create(body), 201);
});

export default funds;
