import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  changePeopleRoleSchema,
  peopleListQuerySchema,
  peopleUserIdSchema,
  type ChangePeopleRoleInput,
  type PeopleListQuery,
} from "@/schema/peopleSchema";
import { Hono } from "hono";
import { peopleService } from "./peopleService";

const app = new Hono();

/*
  @route    GET: /people
  @access   admin
  @desc     Unified people list (registered users + orphan proxy workers)
*/
app.get("/", requiresAdmin, async (c) => {
  const validatedQuery = (await validateInput({
    type: "query",
    schema: peopleListQuerySchema,
    data: c.req.query(),
  })) as PeopleListQuery;

  const result = await peopleService.list(validatedQuery);
  return c.json(result);
});

/*
  @route    PATCH: /people/:userId/role
  @access   admin
  @desc     Change a registered user's application role and sync profiles
*/
app.patch("/:userId/role", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: peopleUserIdSchema,
    data: c.req.param(),
  })) as { userId: string };
  const body = (await validateInput({
    type: "form",
    schema: changePeopleRoleSchema,
    data: await c.req.json(),
  })) as ChangePeopleRoleInput;

  const result = await peopleService.changeRole(params.userId, body);
  return c.json(result);
});

export default app;
