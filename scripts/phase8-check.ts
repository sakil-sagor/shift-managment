import "dotenv/config";
import prisma from "../lib/prisma";
import { proxyPayCents } from "../lib/finance-money";

const baseUrl = process.env.PHASE8_BASE_URL ?? "http://localhost:3000";

type Json = Record<string, unknown>;

class CheckError extends Error {}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new CheckError(message);
  }
}

function cookieHeader(response: Response): string {
  const list = response.headers.getSetCookie?.() ?? [];
  return list.map((cookie) => cookie.split(";")[0] ?? "").filter(Boolean).join("; ");
}

async function request(
  path: string,
  init: RequestInit & { cookie?: string } = {},
): Promise<{ status: number; body: unknown; cookie: string }> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  headers.set("origin", baseUrl);
  if (init.body) {
    headers.set("content-type", "application/json");
  }
  if (init.cookie) {
    headers.set("cookie", init.cookie);
  }
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  const body: unknown = await response.json().catch(() => null);
  const nextCookie = cookieHeader(response);
  return { status: response.status, body, cookie: nextCookie || init.cookie || "" };
}

function messageOf(body: unknown): string {
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
    return body.message;
  }
  return JSON.stringify(body);
}

function asRecord(body: unknown, label: string): Json {
  assert(body !== null && typeof body === "object", `${label} was not an object`);
  return body as Json;
}

async function signIn(email: string, password: string): Promise<string> {
  const result = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert(result.status === 200, `sign-in ${email} ${result.status} ${messageOf(result.body)}`);
  return result.cookie;
}

function assertMoney() {
  assert(proxyPayCents(1000, 90) === 1500, "proxy pay");
  assert(proxyPayCents(100, 59) === 98, "proxy pay truncates");
}

async function main() {
  assertMoney();
  console.log("proxy pay checks passed");

  const stamp = Date.now().toString();
  const password = "12345678";
  const emails = {
    one: `phase8-one-${stamp}@example.com`,
    two: `phase8-two-${stamp}@example.com`,
    inactive: `phase8-off-${stamp}@example.com`,
  };
  const adminCookie = await signIn("admin@gmail.com", password);
  const unauthenticated = await request("/api/settlements");
  assert(unauthenticated.status === 401, `unauthenticated settlements ${unauthenticated.status}`);

  const accountA = await prisma.glovo_accounts.create({ data: { label: `Phase 8 A ${stamp}` }, select: { id: true } });

  async function member(name: string, email: string) {
    const created = await request("/api/members", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ name, email, password }),
    });
    assert(created.status === 201, `member ${email} ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "member").id);
  }

  const memberOne = await member("Phase 8 One", emails.one);
  await member("Phase 8 Two", emails.two);
  await member("Phase 8 Off", emails.inactive);
  const memberCookie = await signIn(emails.one, password);
  const twoCookie = await signIn(emails.two, password);

  async function accept(reportId: string) {
    const accepted = await request(`/api/work-reports/${reportId}/accept`, {
      method: "PATCH",
      cookie: adminCookie,
    });
    assert(accepted.status === 200, `accept ${reportId} ${accepted.status} ${messageOf(accepted.body)}`);
  }
  const memberWallets = await request("/api/wallets", { cookie: memberCookie });
  assert(memberWallets.status === 403, `member wallet list ${memberWallets.status}`);
  const ownWallet = await request("/api/wallets/mine", { cookie: memberCookie });
  assert(ownWallet.status === 200, `own wallet ${ownWallet.status} ${messageOf(ownWallet.body)}`);
  const adminMine = await request("/api/wallets/mine", { cookie: adminCookie });
  assert(adminMine.status === 403, `admin mine wallet ${adminMine.status}`);

  // Financial rules and periods were removed; continue with settlement/expense/proxy checks.

  const wallet = await prisma.wallets.create({
    data: { memberProfileId: memberOne, currency: "EUR", cachedBalanceCents: 0 },
    select: { id: true },
  });
  const credit = await prisma.ledger_entries.create({
    data: {
      walletId: wallet.id,
      amountCents: 1000,
      entryType: "profit_distribution",
      idempotencyKey: `phase8-profit-${stamp}`,
      memo: "phase8 settlement seed",
    },
    select: { id: true },
  });
  let appendOnly = false;
  try {
    await prisma.ledger_entries.update({ where: { id: credit.id }, data: { memo: "changed" } });
  } catch (error) {
    appendOnly = error instanceof Error && error.message.toLowerCase().includes("append-only");
  }
  assert(appendOnly, "ledger update was allowed");

  const firstSettlement = await request("/api/settlements", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ walletId: wallet.id, amountCents: 400, method: "cash" }),
  });
  assert(firstSettlement.status === 201, `settlement create ${firstSettlement.status} ${messageOf(firstSettlement.body)}`);
  const firstId = String(asRecord(firstSettlement.body, "settlement").id);
  const postedSettlement = await request(`/api/settlements/${firstId}/post`, { method: "POST", cookie: adminCookie });
  assert(postedSettlement.status === 200, `settlement post ${postedSettlement.status} ${messageOf(postedSettlement.body)}`);
  const over = await request("/api/settlements", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ walletId: wallet.id, amountCents: 700, method: "cash" }),
  });
  assert(over.status === 409, `overpay create ${over.status}`);
  const left = await request("/api/settlements", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ walletId: wallet.id, amountCents: 600, method: "bank" }),
  });
  const right = await request("/api/settlements", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ walletId: wallet.id, amountCents: 600, method: "transfer" }),
  });
  assert(left.status === 201 && right.status === 201, "concurrent settlement records");
  const leftId = String(asRecord(left.body, "left").id);
  const rightId = String(asRecord(right.body, "right").id);
  const raced = await Promise.all([
    request(`/api/settlements/${leftId}/post`, { method: "POST", cookie: adminCookie }),
    request(`/api/settlements/${rightId}/post`, { method: "POST", cookie: adminCookie }),
  ]);
  const successes = raced.filter((result) => result.status === 200).length;
  assert(successes === 1, `concurrent settlement successes ${successes} ${raced.map((result) => result.status).join(",")}`);
  const balance = await prisma.wallets.findUniqueOrThrow({ where: { id: wallet.id }, select: { cachedBalanceCents: true } });
  assert(balance.cachedBalanceCents === 0, `wallet balance ${balance.cachedBalanceCents}`);
  const otherSettlements = await request("/api/settlements/mine", { cookie: twoCookie });
  assert(otherSettlements.status === 200, `other settlements ${otherSettlements.status}`);
  assert((asRecord(otherSettlements.body, "mine").data as unknown[]).length === 0, "member saw another wallet settlement");

  const reserve = await prisma.fund_accounts.create({
    data: { glovoAccountId: accountA.id, kind: "reserve", cachedBalanceCents: 0 },
    select: { id: true },
  });
  await prisma.ledger_entries.create({
    data: {
      fundAccountId: reserve.id,
      amountCents: 5000,
      entryType: "reserve_allocation",
      idempotencyKey: `phase8-reserve-${stamp}`,
      memo: "phase8 reserve seed",
    },
  });
  const expense = await request("/api/expenses", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: accountA.id,
      category: "parts",
      description: "Brake pads",
      amountCents: 1000,
      incurredOn: "2026-09-08",
      fundAccountId: reserve.id,
    }),
  });
  assert(expense.status === 201, `expense ${expense.status} ${messageOf(expense.body)}`);
  const afterExpense = await prisma.fund_accounts.findUniqueOrThrow({
    where: { id: reserve.id },
    select: { cachedBalanceCents: true },
  });
  assert(afterExpense.cachedBalanceCents === 4000, `expense balance ${afterExpense.cachedBalanceCents}`);
  const reversed = await request(`/api/expenses/${String(asRecord(expense.body, "expense").id)}/reverse`, {
    method: "POST",
    cookie: adminCookie,
  });
  assert(reversed.status === 200, `expense reverse ${reversed.status} ${messageOf(reversed.body)}`);
  const restored = await prisma.fund_accounts.findUniqueOrThrow({
    where: { id: reserve.id },
    select: { cachedBalanceCents: true },
  });
  assert(restored.cachedBalanceCents === 5000, `reversed fund ${restored.cachedBalanceCents}`);

  const proxyWeek = await request("/api/schedules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ weekStart: "2026-08-31" }),
  });
  assert(proxyWeek.status === 201, `proxy week ${proxyWeek.status} ${messageOf(proxyWeek.body)}`);
  const proxyScheduleId = String(asRecord(proxyWeek.body, "proxy week").id);
  const proxyShift = await request(`/api/schedules/${proxyScheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: accountA.id,
      date: "2026-08-31",
      startTime: "09:00",
      endTime: "12:00",
    }),
  });
  assert(proxyShift.status === 201, `proxy shift ${proxyShift.status} ${messageOf(proxyShift.body)}`);
  const proxyPublished = await request(`/api/schedules/${proxyScheduleId}/publish`, {
    method: "PATCH",
    cookie: adminCookie,
  });
  assert(proxyPublished.status === 200, `proxy publish ${proxyPublished.status}`);
  const proxyWorker = await request("/api/proxy-workers", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ displayName: `Phase 8 proxy ${stamp}` }),
  });
  assert(proxyWorker.status === 201, `proxy ${proxyWorker.status} ${messageOf(proxyWorker.body)}`);
  const proxyWorkerId = String(asRecord(proxyWorker.body, "proxy").id);
  const rate = await request("/api/proxy-worker-rates", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ proxyWorkerId, hourlyRateCents: 1000, effectiveFrom: "2026-01-01" }),
  });
  assert(rate.status === 201, `rate ${rate.status} ${messageOf(rate.body)}`);
  const rateId = String(asRecord(rate.body, "rate").id);
  const laterRate = await request("/api/proxy-worker-rates", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ proxyWorkerId, hourlyRateCents: 9000, effectiveFrom: "2026-12-01" }),
  });
  assert(laterRate.status === 201, `later rate ${laterRate.status}`);
  let rateFrozen = false;
  try {
    await prisma.proxy_worker_rates.update({ where: { id: rateId }, data: { hourlyRateCents: 1 } });
  } catch (error) {
    rateFrozen = error instanceof Error && error.message.toLowerCase().includes("append-only");
  }
  assert(rateFrozen, "historical proxy rate was overwritten");
  const proxyAssignment = await request(`/api/shifts/${String(asRecord(proxyShift.body, "proxy shift").id)}/assignments`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ proxyWorkerId }),
  });
  assert(proxyAssignment.status === 201, `proxy assign ${proxyAssignment.status} ${messageOf(proxyAssignment.body)}`);
  const proxyReport = await request("/api/work-reports", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      shiftAssignmentId: String(asRecord(proxyAssignment.body, "proxy assignment").id),
      startTime: "09:00",
      endTime: "10:30",
      minutesWorked: 90,
      completedOrders: 2,
      cancelledOrders: 0,
      grossEarningsCents: 2000,
    }),
  });
  assert(proxyReport.status === 201, `proxy report ${proxyReport.status} ${messageOf(proxyReport.body)}`);
  const proxyReportId = String(asRecord(proxyReport.body, "proxy report").id);
  await accept(proxyReportId);
  const payment = await request("/api/proxy-payments", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ workReportId: proxyReportId }),
  });
  assert(payment.status === 201, `proxy payment ${payment.status} ${messageOf(payment.body)}`);
  assert(asRecord(payment.body, "payment").amountCents === 1500, "proxy payment used the wrong rate");
  const duplicate = await request("/api/proxy-payments", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ workReportId: proxyReportId }),
  });
  assert(duplicate.status === 409, `duplicate proxy payment ${duplicate.status}`);
  const outstanding = await request("/api/proxy-payments/outstanding", { cookie: adminCookie });
  assert(outstanding.status === 200, `outstanding ${outstanding.status}`);
  assert(Number(asRecord(outstanding.body, "outstanding").amountCents) >= 1500, "outstanding summary");

  console.log("phase8 checks passed");
}

main()
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
