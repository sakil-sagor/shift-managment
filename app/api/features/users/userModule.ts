import { paginationQuerySchema } from "@/schema/paginationSchema";
import {
  proxyWorkSummaryQuerySchema,
  userMatrixQuerySchema,
  type ProxyWorkSummaryQuery,
  type UserMatrixQuery,
} from "@/schema/userSchema";
import { requiresAdmin, requiresAuth } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import { Hono } from "hono";
import { object, string } from "yup";
import { userService } from "./userService";

const app = new Hono();

/*
  @route    GET: /users
  @access   private
  @desc     Get all users
*/
app.get("/", requiresAdmin, async (c) => {
  const validatedQuery = await validateInput({
    type: "query",
    schema: paginationQuerySchema,
    data: c.req.query(),
  });

  const result = await userService.getUsers(validatedQuery);
  return c.json(result);
});

/*
  @route    GET: /users/suggestions
  @access   private
  @desc     Get user suggestions for search
*/
app.get("/suggestions", requiresAdmin, async (c) => {
  const validatedQuery = await validateInput({
    type: "query",
    schema: object({
      search: string().required("Search query is required"),
      limit: string().optional(),
    }),
    data: c.req.query(),
  });

  const result = await userService.getUserSuggestions(validatedQuery);
  return c.json(result);
});

/*
  @route    GET: /users/me
  @access   private
  @desc     Get current user profile
*/
app.get("/me", requiresAuth, async (c) => {
  const result = await userService.getCurrentUser();
  return c.json(result);
});

/*
  @route    PUT: /users/me
  @access   private
  @desc     Update current user profile
*/
app.put("/me", requiresAuth, async (c) => {
  const body = await c.req.json();
  const result = await userService.updateCurrentUser(body);
  return c.json(result);
});

/*
  @route    GET: /users/me/work-summary
  @access   private (proxy_worker)
  @desc     Proxy worker self work/earnings summary for a date range
*/
app.get("/me/work-summary", requiresAuth, async (c) => {
  const validatedQuery = (await validateInput({
    type: "query",
    schema: proxyWorkSummaryQuerySchema,
    data: c.req.query(),
  })) as ProxyWorkSummaryQuery;

  const result = await userService.getProxyWorkSummary(validatedQuery);
  return c.json(result);
});

/*
  @route    GET: /users/leaderboard
  @access   private
  @desc     Get leaderboard data
*/
// app.get("/leaderboard", async (c) => {
//   const validatedQuery = await validateInput({
//     type: "query",
//     schema: paginationQuerySchema,
//     data: c.req.query(),
//   });

//   const result = await userService.getLeaderboard(validatedQuery);
//   return c.json(result);
// });

/*
  @route    GET: /users/:id/matrix
  @access   private (admin)
  @desc     Per-user completed/upcoming shift matrix
*/
app.get("/:id/matrix", requiresAdmin, async (c) => {
  const validatedParam = await validateInput({
    type: "param",
    schema: object({
      id: string().required(),
    }),
    data: c.req.param(),
  });

  const validatedQuery = (await validateInput({
    type: "query",
    schema: userMatrixQuerySchema,
    data: c.req.query(),
  })) as UserMatrixQuery;

  const result = await userService.getUserMatrix(
    validatedParam.id,
    validatedQuery,
  );
  return c.json(result);
});

/*
  @route    GET: /users/:id
  @access   private
  @desc     Get user by id
*/
app.get("/:id", requiresAdmin, async (c) => {
  const validatedParam = await validateInput({
    type: "param",
    schema: object({
      id: string().required(),
    }),
    data: c.req.param(),
  });

  const result = await userService.getUser(validatedParam.id);
  return c.json(result);
});

export default app;
