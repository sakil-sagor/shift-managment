import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import { paginationQuerySchema } from "@/schema/paginationSchema";
import {
  createMemberSchema,
  memberIdSchema,
  memberStatusSchema,
  updateMemberSchema,
  type CreateMemberInput,
  type MemberStatusInput,
  type UpdateMemberInput,
} from "@/schema/memberSchema";
import type { PaginationQuery } from "@/schema/paginationSchema";
import { Hono } from "hono";
import { memberService } from "./memberService";

const app = new Hono();

/*
  @route    GET: /members
  @access   admin
  @desc     List member profiles
*/
app.get("/", requiresAdmin, async (c) => {
  const validatedQuery = (await validateInput({
    type: "query",
    schema: paginationQuerySchema,
    data: c.req.query(),
  })) as PaginationQuery;

  const result = await memberService.getMembers(validatedQuery);
  return c.json(result);
});

/*
  @route    GET: /members/me
  @access   authenticated
  @desc     Return the signed-in user's own member profile
*/
app.get("/me", requiresAuth, async (c) => {
  const result = await memberService.getCurrentMember();
  return c.json(result);
});

/*
  @route    GET: /members/:id
  @access   admin
  @desc     Get one member profile
*/
app.get("/:id", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: memberIdSchema,
    data: c.req.param(),
  })) as { id: string };

  const result = await memberService.getMember(validatedParam.id);
  return c.json(result);
});

/*
  @route    POST: /members
  @access   admin
  @desc     Create a member login and profile
*/
app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createMemberSchema,
    data: await c.req.json(),
  })) as CreateMemberInput;

  const result = await memberService.createMember(body);
  return c.json(result, 201);
});

/*
  @route    PUT: /members/:id
  @access   admin
  @desc     Update name, phone, and notes
*/
app.put("/:id", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: memberIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: updateMemberSchema,
    data: await c.req.json(),
  })) as UpdateMemberInput;

  const result = await memberService.updateMember(validatedParam.id, body);
  return c.json(result);
});

/*
  @route    PATCH: /members/:id/status
  @access   admin
  @desc     Activate or deactivate a member profile
*/
app.patch("/:id/status", requiresAdmin, async (c) => {
  const validatedParam = (await validateInput({
    type: "param",
    schema: memberIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: memberStatusSchema,
    data: await c.req.json(),
  })) as MemberStatusInput;

  const result = await memberService.updateStatus(validatedParam.id, body);
  return c.json(result);
});

export default app;
