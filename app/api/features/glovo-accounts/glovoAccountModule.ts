import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import { paginationQuerySchema } from "@/schema/paginationSchema";
import {
  createGlovoAccountSchema,
  glovoAccountIdSchema,
  glovoAccountStatusSchema,
  updateGlovoAccountSchema,
  type CreateGlovoAccountInput,
  type GlovoAccountStatusInput,
  type UpdateGlovoAccountInput,
} from "@/schema/glovoAccountSchema";
import type { PaginationQuery } from "@/schema/paginationSchema";
import { Hono } from "hono";
import { glovoAccountService } from "./glovoAccountService";

const app = new Hono();

/*
  @route    GET: /glovo-accounts
  @access   admin
  @desc     List Glovo accounts without credentials
*/
app.get("/", requiresAdmin, async (c) => {
  const validatedQuery = (await validateInput({
    type: "query",
    schema: paginationQuerySchema,
    data: c.req.query(),
  })) as PaginationQuery;

  const result = await glovoAccountService.getAccounts(validatedQuery);
  return c.json(result);
});

/*
  @route    GET: /glovo-accounts/:id
  @access   admin
  @desc     Get one Glovo account without credentials
*/
app.get("/:id", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: glovoAccountIdSchema,
    data: c.req.param(),
  })) as { id: string };

  const result = await glovoAccountService.getAccount(validatedParam.id);
  return c.json(result);
});

/*
  @route    POST: /glovo-accounts
  @access   admin
  @desc     Create a Glovo account and store an encrypted password
*/
app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createGlovoAccountSchema,
    data: await c.req.json(),
  })) as CreateGlovoAccountInput;

  const result = await glovoAccountService.createAccount(body);
  return c.json(result, 201);
});

/*
  @route    PUT: /glovo-accounts/:id
  @access   admin
  @desc     Update account metadata and credentials when a new password is sent
*/
app.put("/:id", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: glovoAccountIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: updateGlovoAccountSchema,
    data: await c.req.json(),
  })) as UpdateGlovoAccountInput;

  const result = await glovoAccountService.updateAccount(
    validatedParam.id,
    body,
  );
  return c.json(result);
});

/*
  @route    PATCH: /glovo-accounts/:id/status
  @access   admin
  @desc     Activate or deactivate a Glovo account
*/
app.patch("/:id/status", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: glovoAccountIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: glovoAccountStatusSchema,
    data: await c.req.json(),
  })) as GlovoAccountStatusInput;

  const result = await glovoAccountService.updateStatus(
    validatedParam.id,
    body,
  );
  return c.json(result);
});

export default app;
