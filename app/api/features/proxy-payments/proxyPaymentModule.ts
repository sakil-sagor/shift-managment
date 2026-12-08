import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createProxyPaymentSchema,
  createProxyRateSchema,
  financeIdSchema,
  proxyPaymentListQuerySchema,
  proxyRateListQuerySchema,
  type CreateProxyPaymentInput,
  type CreateProxyRateInput,
  type ProxyPaymentListQuery,
  type ProxyRateListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { proxyPaymentService } from "./proxyPaymentService";

const payments = new Hono();
const rates = new Hono();

rates.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: proxyRateListQuerySchema,
    data: c.req.query(),
  })) as ProxyRateListQuery;
  return c.json(await proxyPaymentService.listRates(query));
});

rates.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createProxyRateSchema,
    data: await c.req.json(),
  })) as CreateProxyRateInput;
  return c.json(await proxyPaymentService.createRate(body), 201);
});

payments.get("/outstanding", requiresAdmin, async (c) => {
  return c.json(await proxyPaymentService.outstanding());
});

payments.get("/summary", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: proxyPaymentListQuerySchema,
    data: c.req.query(),
  })) as ProxyPaymentListQuery;
  return c.json(await proxyPaymentService.summary(query));
});

payments.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: proxyPaymentListQuerySchema,
    data: c.req.query(),
  })) as ProxyPaymentListQuery;
  return c.json(await proxyPaymentService.list(query));
});

payments.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createProxyPaymentSchema,
    data: await c.req.json(),
  })) as CreateProxyPaymentInput;
  return c.json(await proxyPaymentService.create(body), 201);
});

payments.get("/:id/events", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await proxyPaymentService.events(params.id));
});

payments.post("/:id/pay", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await proxyPaymentService.pay(params.id));
});

payments.post("/:id/void", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: financeIdSchema,
    data: c.req.param(),
  })) as { id: string };
  return c.json(await proxyPaymentService.void(params.id));
});

export default payments;
export { rates as proxyRateModule };
