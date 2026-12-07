import "dotenv/config";
import prisma from "../lib/prisma";
import { allocateLargestRemainder, allocateReportCents, proxyPayCents } from "../lib/finance-money";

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
  const exact = allocateReportCents(10000, {
    rentalShareBps: 2500,
    reserveShareBps: 700,
    maintenanceShareBps: 500,
    remainingShareBps: 6300,
  });
  assert(exact.rentalCents === 2500 && exact.reserveCents === 700 && exact.maintenanceCents === 500 && exact.remainingCents === 6300, "exact split");
  const remainder = allocateReportCents(1, {
    rentalShareBps: 2500,
    reserveShareBps: 700,
    maintenanceShareBps: 500,
    remainingShareBps: 6300,
  });
  assert(
    remainder.rentalCents + remainder.reserveCents + remainder.maintenanceCents + remainder.remainingCents === 1,
    "remainder does not reconcile",
  );
  assert(remainder.remainingCents === 1, "remainder did not stay on remaining");
  const ids = ["b", "a", "c"];
  const shares = allocateLargestRemainder(100n, ids.map((id) => ({ id, weight: 1n })));
  assert((shares.get("a") ?? 0n) === 34n, "largest remainder tie should favor the earliest id");
  assert((shares.get("b") ?? 0n) === 33n && (shares.get("c") ?? 0n) === 33n, "largest remainder shares");
  assert(proxyPayCents(1000, 90) === 1500, "proxy pay");
  assert(proxyPayCents(100, 59) === 98, "proxy pay truncates");
  let rejected = false;
  try {
    allocateReportCents(100, {
      rentalShareBps: 2500,
      reserveShareBps: 700,
      maintenanceShareBps: 500,
      remainingShareBps: 6301,
    });
  } catch {
    rejected = true;
  }
  assert(rejected, "basis points over 10000 were accepted");
}

async function main() {
  assertMoney();
  console.log("integer allocation checks passed");

  const stamp = Date.now().toString();
  const password = "12345678";
  const emails = {
    one: `phase8-one-${stamp}@example.com`,
    two: `phase8-two-${stamp}@example.com`,
    inactive: `phase8-off-${stamp}@example.com`,
  };
  const adminCookie = await signIn("admin@gmail.com", password);
  const unauthenticated = await request("/api/financial-rules");
  assert(unauthenticated.status === 401, `unauthenticated rules ${unauthenticated.status}`);

  const accountA = await prisma.glovo_accounts.create({ data: { label: `Phase 8 A ${stamp}` }, select: { id: true } });
  const accountB = await prisma.glovo_accounts.create({ data: { label: `Phase 8 B ${stamp}` }, select: { id: true } });
  const accountC = await prisma.glovo_accounts.create({ data: { label: `Phase 8 C ${stamp}` }, select: { id: true } });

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
  const memberTwo = await member("Phase 8 Two", emails.two);
  const memberOff = await member("Phase 8 Off", emails.inactive);
  const memberCookie = await signIn(emails.one, password);
  const memberRules = await request("/api/financial-rules", { cookie: memberCookie });
  assert(memberRules.status === 403, `member rules ${memberRules.status}`);
  const memberWallets = await request("/api/wallets", { cookie: memberCookie });
  assert(memberWallets.status === 403, `member wallet list ${memberWallets.status}`);
  const ownWallet = await request("/api/wallets/mine", { cookie: memberCookie });
  assert(ownWallet.status === 200, `own wallet ${ownWallet.status} ${messageOf(ownWallet.body)}`);
  const adminMine = await request("/api/wallets/mine", { cookie: adminCookie });
  assert(adminMine.status === 403, `admin mine wallet ${adminMine.status}`);

  async function rule(accountId: string, name: string, bps: number[], effectiveFrom: string) {
    const created = await request("/api/financial-rules", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({
        glovoAccountId: accountId,
        name,
        rentalShareBps: bps[0],
        reserveShareBps: bps[1],
        maintenanceShareBps: bps[2],
        remainingShareBps: bps[3],
        effectiveFrom,
      }),
    });
    assert(created.status === 201, `rule ${name} ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "rule").id);
  }

  const badRule = await request("/api/financial-rules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: accountA.id,
      name: "bad",
      rentalShareBps: 2500,
      reserveShareBps: 700,
      maintenanceShareBps: 500,
      remainingShareBps: 6301,
      effectiveFrom: "2026-01-01",
    }),
  });
  assert(badRule.status === 400, `bad basis points ${badRule.status}`);
  const ruleA = await rule(accountA.id, "A current", [2500, 700, 500, 6300], "2026-01-01");
  await rule(accountA.id, "A later", [0, 0, 0, 10000], "2026-12-01");
  await rule(accountB.id, "B all remaining", [0, 0, 0, 10000], "2026-01-01");
  await rule(accountC.id, "C all remaining", [0, 0, 0, 10000], "2026-01-01");

  const week = await request("/api/schedules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ weekStart: "2026-09-07" }),
  });
  assert(week.status === 201, `week ${week.status} ${messageOf(week.body)}`);
  const scheduleId = String(asRecord(week.body, "week").id);

  async function shift(accountId: string, date: string) {
    const created = await request(`/api/schedules/${scheduleId}/shifts`, {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ glovoAccountId: accountId, date, startTime: "09:00", endTime: "12:00" }),
    });
    assert(created.status === 201, `shift ${date} ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "shift").id);
  }

  async function assign(shiftId: string, memberProfileId: string) {
    const created = await request(`/api/shifts/${shiftId}/assignments`, {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ memberProfileId }),
    });
    assert(created.status === 201, `assign ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "assignment").id);
  }

  const shifts = {
    a1: await shift(accountA.id, "2026-09-07"),
    a2: await shift(accountA.id, "2026-09-08"),
    a3: await shift(accountA.id, "2026-09-09"),
    b1: await shift(accountB.id, "2026-09-10"),
    b2: await shift(accountB.id, "2026-09-11"),
    c1: await shift(accountC.id, "2026-09-12"),
    c2: await shift(accountC.id, "2026-09-13"),
  };
  const published = await request(`/api/schedules/${scheduleId}/publish`, { method: "PATCH", cookie: adminCookie });
  assert(published.status === 200, `publish ${published.status} ${messageOf(published.body)}`);
  const assignments = {
    a1: await assign(shifts.a1, memberOne),
    a2: await assign(shifts.a2, memberTwo),
    a3: await assign(shifts.a3, memberOff),
    b1: await assign(shifts.b1, memberOne),
    b2: await assign(shifts.b2, memberTwo),
    c1: await assign(shifts.c1, memberOne),
    c2: await assign(shifts.c2, memberTwo),
  };

  async function submit(cookie: string, assignmentId: string, gross: number, minutes: number, completed: number) {
    const created = await request("/api/work-reports/mine", {
      method: "POST",
      cookie,
      body: JSON.stringify({
        shiftAssignmentId: assignmentId,
        startTime: "09:00",
        endTime: "12:00",
        minutesWorked: minutes,
        completedOrders: completed,
        cancelledOrders: 0,
        grossEarningsCents: gross,
      }),
    });
    assert(created.status === 201, `submit ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "report").id);
  }

  const twoCookie = await signIn(emails.two, password);
  const offCookie = await signIn(emails.inactive, password);
  const reports = {
    a1: await submit(memberCookie, assignments.a1, 100, 180, 4),
    a2: await submit(twoCookie, assignments.a2, 1, 60, 1),
    a3: await submit(offCookie, assignments.a3, 50, 120, 2),
    b1: await submit(memberCookie, assignments.b1, 3000, 180, 8),
    b2: await submit(twoCookie, assignments.b2, 1000, 60, 3),
    c1: await submit(memberCookie, assignments.c1, 5000, 180, 5),
    c2: await submit(twoCookie, assignments.c2, 5000, 60, 5),
  };

  async function accept(id: string) {
    const result = await request(`/api/work-reports/${id}/accept`, { method: "PATCH", cookie: adminCookie });
    assert(result.status === 200, `accept ${id} ${result.status} ${messageOf(result.body)}`);
  }

  await accept(reports.a1);
  await accept(reports.a2);
  await accept(reports.b1);
  await accept(reports.b2);
  await accept(reports.c1);
  await accept(reports.c2);

  async function period(accountId: string, method: string) {
    const created = await request("/api/financial-periods", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({
        glovoAccountId: accountId,
        startDate: "2026-09-07",
        endDate: "2026-09-13",
        distributionMethod: method,
      }),
    });
    assert(created.status === 201, `period ${method} ${created.status} ${messageOf(created.body)}`);
    return String(asRecord(created.body, "period").id);
  }

  const periodA = await period(accountA.id, "equal");
  const overlap = await request("/api/financial-periods", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: accountA.id,
      startDate: "2026-09-09",
      endDate: "2026-09-10",
      distributionMethod: "equal",
    }),
  });
  assert(overlap.status === 409, `overlap ${overlap.status} ${messageOf(overlap.body)}`);
  const blocked = await request(`/api/financial-periods/${periodA}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(blocked.status === 409, `submitted report block ${blocked.status} ${messageOf(blocked.body)}`);
  await accept(reports.a3);
  const deactivated = await request(`/api/members/${memberOff}/status`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ status: "inactive" }),
  });
  assert(deactivated.status === 200, `deactivate ${deactivated.status} ${messageOf(deactivated.body)}`);

  const calculated = await request(`/api/financial-periods/${periodA}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(calculated.status === 200, `equal calculate ${calculated.status} ${messageOf(calculated.body)}`);
  const equalBody = asRecord(calculated.body, "equal");
  assert(equalBody.remainingPoolCents === 64, `equal pool ${String(equalBody.remainingPoolCents)}`);
  const equalReports = equalBody.reports as Json[];
  const byGross = new Map(equalReports.map((row) => [row.grossEarningsCents, row]));
  assert(asRecord(byGross.get(100), "100").rentalCents === 25, "account A did not use its own rule");
  assert(asRecord(byGross.get(100), "100").financialRuleId === ruleA, "later rule replaced the historical rule");
  assert(asRecord(byGross.get(1), "1").remainingCents === 1, "one cent remainder");
  const equalAllocations = equalBody.allocations as Json[];
  assert(equalAllocations.length === 2, "inactive member received an allocation");
  assert(equalAllocations.every((row) => row.amountCents === 32), "equal split");
  assert(equalAllocations.reduce((sum, row) => sum + Number(row.shareBps), 0) === 10000, "equal basis points");

  const reopened = await request(`/api/financial-periods/${periodA}/reopen`, { method: "POST", cookie: adminCookie });
  assert(reopened.status === 200, `reopen ${reopened.status}`);
  const recalculated = await request(`/api/financial-periods/${periodA}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(recalculated.status === 200, `recalculate ${recalculated.status} ${messageOf(recalculated.body)}`);
  const rentalAfter = asRecord(
    (asRecord(recalculated.body, "recalc").reports as Json[]).find((row) => row.grossEarningsCents === 100),
    "recalc report",
  ).rentalCents;
  assert(rentalAfter === 25, "snapshot was rewritten");
  let immutable = false;
  try {
    await prisma.work_reports.update({ where: { id: reports.a1 }, data: { rentalCents: 26, remainingCents: 62 } });
  } catch (error) {
    immutable = error instanceof Error && error.message.toLowerCase().includes("immutable");
  }
  assert(immutable, "allocation overwrite was allowed");

  const periodB = await period(accountB.id, "hours");
  const hours = await request(`/api/financial-periods/${periodB}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(hours.status === 200, `hours ${hours.status} ${messageOf(hours.body)}`);
  const hourRows = asRecord(hours.body, "hours").allocations as Json[];
  const hourByMinutes = new Map(hourRows.map((row) => [row.approvedMinutes, row.amountCents]));
  assert(hourByMinutes.get(180) === 3000 && hourByMinutes.get(60) === 1000, `hours split ${JSON.stringify(hourRows)}`);
  assert(hourRows.every((row) => row.shareBps === null), "hours stored basis points");

  const periodC = await period(accountC.id, "custom");
  const badCustom = await request(`/api/financial-periods/${periodC}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      allocations: [
        { memberProfileId: memberOne, amountCents: 1 },
        { memberProfileId: memberTwo, amountCents: 1 },
      ],
    }),
  });
  assert(badCustom.status === 400, `bad custom ${badCustom.status}`);
  const custom = await request(`/api/financial-periods/${periodC}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      allocations: [
        { memberProfileId: memberOne, amountCents: 6000 },
        { memberProfileId: memberTwo, amountCents: 4000 },
      ],
    }),
  });
  assert(custom.status === 200, `custom ${custom.status} ${messageOf(custom.body)}`);
  const customRows = asRecord(custom.body, "custom").allocations as Json[];
  assert(
    customRows.reduce((sum, row) => sum + Number(row.amountCents), 0) === 10000,
    "custom total",
  );
  assert(customRows.reduce((sum, row) => sum + Number(row.shareBps), 0) === 10000, "custom basis points");

  const posted = await request(`/api/financial-periods/${periodA}/post`, { method: "POST", cookie: adminCookie });
  if (posted.status === 200) {
    console.log("phase8 ledger migration is applied; period post succeeded");
  } else {
    assert(posted.status === 409, `post ${posted.status} ${messageOf(posted.body)}`);
    assert(
      messageOf(posted.body).includes("Phase 8 ledger migration"),
      `post failed for a different reason: ${messageOf(posted.body)}`,
    );
    console.log(`BLOCKED until migration deploy: ${messageOf(posted.body)}`);
  }

  const admin = await prisma.users.findUniqueOrThrow({ where: { email: "admin@gmail.com" }, select: { id: true } });
  const settlementPeriod = await prisma.financial_periods.create({
    data: {
      glovoAccountId: accountB.id,
      startsAt: new Date("2026-08-01T00:00:00.000Z"),
      endsAt: new Date("2026-08-02T00:00:00.000Z"),
      distributionMethod: "equal",
      createdByUserId: admin.id,
    },
    select: { id: true },
  });
  const wallet = await prisma.wallets.create({
    data: { memberProfileId: memberOne, currency: "EUR", cachedBalanceCents: 0 },
    select: { id: true },
  });
  const allocation = await prisma.financial_distribution_allocations.create({
    data: {
      financialPeriodId: settlementPeriod.id,
      memberProfileId: memberOne,
      amountCents: 1000,
      distributionMethod: "equal",
      shareBps: 10000,
      calculationSnapshot: { source: "phase8-check" },
    },
    select: { id: true },
  });
  const credit = await prisma.ledger_entries.create({
    data: {
      walletId: wallet.id,
      amountCents: 1000,
      entryType: "profit_distribution",
      distributionAllocationId: allocation.id,
      idempotencyKey: `phase8-profit-${stamp}`,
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
      workReportId: reports.a1,
      idempotencyKey: `phase8-reserve-${stamp}`,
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
  const grossAfterExpense = await prisma.work_reports.findUniqueOrThrow({
    where: { id: reports.a1 },
    select: { grossEarningsCents: true },
  });
  assert(grossAfterExpense.grossEarningsCents === 100, "expense changed report gross");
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
