import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createProxyWorkerSchema,
  proxyWorkerIdSchema,
  proxyWorkerListQuerySchema,
  proxyWorkerStatusSchema,
  updateProxyWorkerSchema,
  type CreateProxyWorkerInput,
  type ProxyWorkerListQuery,
  type ProxyWorkerStatusInput,
  type UpdateProxyWorkerInput,
} from "@/schema/proxyWorkerSchema";
import { Hono } from "hono";
import { proxyWorkerService } from "./proxyWorkerService";

const app = new Hono();

/*
  @route    GET: /proxy-workers
  @access   admin
*/
app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: proxyWorkerListQuerySchema,
    data: c.req.query(),
  })) as ProxyWorkerListQuery;
  return c.json(await proxyWorkerService.list(query));
});

/*
  @route    POST: /proxy-workers
  @access   admin
*/
app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createProxyWorkerSchema,
    data: await c.req.json(),
  })) as CreateProxyWorkerInput;
  return c.json(await proxyWorkerService.create(body), 201);
});

/*
  @route    PATCH: /proxy-workers/:id/status
  @access   admin
*/
app.patch("/:id/status", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: proxyWorkerIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: proxyWorkerStatusSchema,
    data: await c.req.json(),
  })) as ProxyWorkerStatusInput;
  return c.json(await proxyWorkerService.setStatus(params.id, body));
});

/*
  @route    PATCH: /proxy-workers/:id
  @access   admin
*/
app.patch("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: proxyWorkerIdSchema,
    data: c.req.param(),
  })) as { id: string };
  const body = (await validateInput({
    type: "form",
    schema: updateProxyWorkerSchema,
    data: await c.req.json(),
  })) as UpdateProxyWorkerInput;
  return c.json(await proxyWorkerService.update(params.id, body));
});

export default app;
