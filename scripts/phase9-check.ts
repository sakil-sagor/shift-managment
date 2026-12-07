import "dotenv/config";
import prisma from "../lib/prisma";

const baseUrl = process.env.PHASE9_BASE_URL ?? "http://localhost:3000";
const password = "12345678";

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

function rowsOf(body: unknown, label: string): Json[] {
  const data = asRecord(body, label).data;
  assert(Array.isArray(data), `${label} data was not a list`);
  return data as Json[];
}

async function signIn(email: string, userPassword: string): Promise<string> {
  const result = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password: userPassword }),
  });
  assert(result.status === 200, `sign-in ${email} ${result.status} ${messageOf(result.body)}`);
  return result.cookie;
}

function madridToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function freeMonday(): Promise<string> {
  const candidates = [
    "2026-03-02",
    "2026-03-09",
    "2026-03-16",
    "2026-04-06",
    "2026-04-13",
    "2026-04-20",
    "2026-05-04",
    "2026-05-11",
    "2026-05-18",
    "2026-06-01",
    "2026-06-08",
    "2026-06-15",
    "2026-07-06",
    "2026-07-13",
    "2026-08-03",
    "2026-08-10",
    "2026-08-17",
  ];

  for (const day of candidates) {
    const existing = await prisma.schedule_weeks.findUnique({
      where: { weekStart: new Date(`${day}T00:00:00.000Z`) },
      select: { id: true },
    });
    if (!existing) {
      return day;
    }
  }

  throw new CheckError("no free Monday remains for the audit check");
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

async function countAction(entityId: string, action: string): Promise<number> {
  return prisma.audit_logs.count({ where: { entityId, action } });
}

async function main() {
  const stamp = Date.now().toString();
  const email = `phase9-member-${stamp}@example.com`;
  const name = `Phase 9 ${stamp}`;
  const adminCookie = await signIn("admin@gmail.com", password);
  const admin = await prisma.users.findUnique({
    where: { email: "admin@gmail.com" },
    select: { id: true },
  });
  assert(Boolean(admin?.id), "seeded admin was not found");
  const adminId = admin?.id ?? "";

  const unauthenticated = await request("/api/audit-logs");
  assert(unauthenticated.status === 401, `unauthenticated list ${unauthenticated.status}`);

  const created = await request("/api/members", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ name, email, password, phone: "600000000", notes: "phase 9" }),
  });
  assert(created.status === 201, `member create ${created.status} ${messageOf(created.body)}`);
  const createdBody = asRecord(created.body, "member");
  const memberId = String(createdBody.id);
  assert(!("password" in createdBody), "member response included a password field");
  assert(!JSON.stringify(createdBody).includes(password), "member response included the password");
  assert((await countAction(memberId, "member.create")) === 1, "member create did not write one audit row");

  const updated = await request(`/api/members/${memberId}`, {
    method: "PUT",
    cookie: adminCookie,
    body: JSON.stringify({ notes: "phase 9 updated" }),
  });
  assert(updated.status === 200, `member update ${updated.status} ${messageOf(updated.body)}`);
  assert((await countAction(memberId, "member.update")) === 1, "member update did not write one audit row");

  const unchanged = await request(`/api/members/${memberId}`, {
    method: "PUT",
    cookie: adminCookie,
    body: JSON.stringify({ notes: "phase 9 updated" }),
  });
  assert(unchanged.status === 200, `unchanged member ${unchanged.status}`);
  assert((await countAction(memberId, "member.update")) === 1, "unchanged member profile wrote another audit row");

  const noopActive = await request(`/api/members/${memberId}/status`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ status: "active" }),
  });
  assert(noopActive.status === 200, `noop activate ${noopActive.status}`);
  assert((await countAction(memberId, "member.activate")) === 0, "noop activation wrote an audit row");

  const memberCookie = await signIn(email, password);
  const memberList = await request("/api/audit-logs", { cookie: memberCookie });
  assert(memberList.status === 403, `member list ${memberList.status}`);

  const account = await prisma.glovo_accounts.create({
    data: { label: `Phase 9 ${stamp}` },
    select: { id: true, label: true },
  });
  const otherAccount = await prisma.glovo_accounts.create({
    data: { label: `Phase 9 other ${stamp}` },
    select: { id: true },
  });
  const monday = await freeMonday();
  const tuesday = addDays(monday, 1);
  const week = await request("/api/schedules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ weekStart: monday }),
  });
  assert(week.status === 201, `week ${week.status} ${messageOf(week.body)}`);
  const scheduleId = String(asRecord(week.body, "week").id);

  async function addShift(date: string) {
    const shift = await request(`/api/schedules/${scheduleId}/shifts`, {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ glovoAccountId: account.id, date, startTime: "09:00", endTime: "12:00" }),
    });
    assert(shift.status === 201, `shift ${date} ${shift.status} ${messageOf(shift.body)}`);
    return String(asRecord(shift.body, "shift").id);
  }

  const acceptShiftId = await addShift(monday);
  const rejectShiftId = await addShift(tuesday);
  const published = await request(`/api/schedules/${scheduleId}/publish`, {
    method: "PATCH",
    cookie: adminCookie,
  });
  assert(published.status === 200, `publish ${published.status} ${messageOf(published.body)}`);

  async function requestShift(shiftId: string) {
    const result = await request(`/api/member-shifts/shifts/${shiftId}/requests`, {
      method: "POST",
      cookie: memberCookie,
    });
    assert(result.status === 201, `request ${result.status} ${messageOf(result.body)}`);
    return String(asRecord(result.body, "request").id);
  }

  const acceptAssignmentId = await requestShift(acceptShiftId);
  const rejectAssignmentId = await requestShift(rejectShiftId);
  const approved = await request(`/api/assignments/${acceptAssignmentId}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(approved.status === 200, `approve ${approved.status} ${messageOf(approved.body)}`);
  assert((await countAction(acceptAssignmentId, "assignment.approve")) === 1, "approval did not write one audit row");
  const approvedAgain = await request(`/api/assignments/${acceptAssignmentId}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(approvedAgain.status === 409, `second approve ${approvedAgain.status}`);
  assert((await countAction(acceptAssignmentId, "assignment.approve")) === 1, "second approve wrote another audit row");

  const rejectedAssignment = await request(`/api/assignments/${rejectAssignmentId}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(rejectedAssignment.status === 200, `second assignment ${rejectedAssignment.status} ${messageOf(rejectedAssignment.body)}`);

  async function submit(assignmentId: string) {
    const result = await request("/api/work-reports/mine", {
      method: "POST",
      cookie: memberCookie,
      body: JSON.stringify({
        shiftAssignmentId: assignmentId,
        startTime: "09:00",
        endTime: "12:00",
        minutesWorked: 120,
        completedOrders: 3,
        cancelledOrders: 0,
        grossEarningsCents: 1000,
      }),
    });
    assert(result.status === 201, `submit ${result.status} ${messageOf(result.body)}`);
    return String(asRecord(result.body, "report").id);
  }

  const acceptedReportId = await submit(acceptAssignmentId);
  const rejectedReportId = await submit(rejectAssignmentId);
  const accepted = await request(`/api/work-reports/${acceptedReportId}/accept`, {
    method: "PATCH",
    cookie: adminCookie,
  });
  assert(accepted.status === 200, `accept ${accepted.status} ${messageOf(accepted.body)}`);
  assert((await countAction(acceptedReportId, "work_report.accept")) === 1, "accept did not write one audit row");
  const rejected = await request(`/api/work-reports/${rejectedReportId}/reject`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ reviewNote: "Hours do not match the shift" }),
  });
  assert(rejected.status === 200, `reject ${rejected.status} ${messageOf(rejected.body)}`);
  assert((await countAction(rejectedReportId, "work_report.reject")) === 1, "reject did not write one audit row");

  const rule = await request("/api/financial-rules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: account.id,
      name: `Phase 9 ${stamp}`,
      rentalShareBps: 2500,
      reserveShareBps: 700,
      maintenanceShareBps: 500,
      remainingShareBps: 6300,
      effectiveFrom: "2026-01-01",
    }),
  });
  assert(rule.status === 201, `rule ${rule.status} ${messageOf(rule.body)}`);
  const ruleId = String(asRecord(rule.body, "rule").id);
  assert((await countAction(ruleId, "financial_rule.create")) === 1, "rule create did not write one audit row");

  const expense = await request("/api/expenses", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: account.id,
      category: "supplies",
      description: `Phase 9 ${stamp}`,
      amountCents: 500,
      incurredOn: monday,
    }),
  });
  assert(expense.status === 201, `expense ${expense.status} ${messageOf(expense.body)}`);
  const expenseId = String(asRecord(expense.body, "expense").id);
  assert((await countAction(expenseId, "expense.create")) === 1, "expense create did not write one audit row");

  const period = await request("/api/financial-periods", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId: account.id,
      startDate: monday,
      endDate: monday,
      distributionMethod: "equal",
    }),
  });
  assert(period.status === 201, `period ${period.status} ${messageOf(period.body)}`);
  const periodId = String(asRecord(period.body, "period").id);
  const calculated = await request(`/api/financial-periods/${periodId}/calculate`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(calculated.status === 200, `calculate ${calculated.status} ${messageOf(calculated.body)}`);
  const posted = await request(`/api/financial-periods/${periodId}/post`, {
    method: "POST",
    cookie: adminCookie,
  });
  assert(posted.status === 409, `period post ${posted.status} ${messageOf(posted.body)}`);
  assert(
    messageOf(posted.body).includes("Apply the Phase 8 ledger migration"),
    `period post was not blocked by the unapplied migration: ${messageOf(posted.body)}`,
  );
  assert((await countAction(periodId, "financial_period.post")) === 0, "blocked period post committed an audit row");
  console.log("period post and void remain blocked until the Phase 8 migrations are applied");

  const listed = await request(`/api/audit-logs?search=${encodeURIComponent(memberId)}&limit=1&page=1`, {
    cookie: adminCookie,
  });
  assert(listed.status === 200, `admin list ${listed.status} ${messageOf(listed.body)}`);
  const listedBody = asRecord(listed.body, "list");
  const pageOne = rowsOf(listed.body, "page 1");
  const meta = asRecord(listedBody.meta, "meta");
  assert(Number(meta.total) >= 2, `pagination total ${String(meta.total)}`);
  assert(pageOne.length === 1, "page size was ignored");
  const pageTwo = await request(`/api/audit-logs?search=${encodeURIComponent(memberId)}&limit=1&page=2`, {
    cookie: adminCookie,
  });
  const second = rowsOf(pageTwo.body, "page 2");
  assert(second.length === 1 && second[0]?.id !== pageOne[0]?.id, "page 2 repeated page 1");

  const byAction = await request(
    `/api/audit-logs?action=member.create&entityType=member_profiles&actorUserId=${adminId}&search=${encodeURIComponent(memberId)}`,
    { cookie: adminCookie },
  );
  const actionRows = rowsOf(byAction.body, "action filter");
  assert(actionRows.length === 1 && actionRows[0]?.entityId === memberId, "action, entity, or actor filter missed the member");

  const byAccount = await request(
    `/api/audit-logs?glovoAccountId=${account.id}&action=assignment.approve&limit=100`,
    { cookie: adminCookie },
  );
  assert(
    rowsOf(byAccount.body, "account filter").some((row) => row.entityId === acceptAssignmentId),
    "Glovo account filter missed the approval",
  );
  const otherAccountRows = await request(
    `/api/audit-logs?glovoAccountId=${otherAccount.id}&action=assignment.approve&search=${encodeURIComponent(acceptAssignmentId)}`,
    { cookie: adminCookie },
  );
  assert(rowsOf(otherAccountRows.body, "other account").length === 0, "another Glovo account matched the approval");

  const today = madridToday();
  const todayRows = await request(
    `/api/audit-logs?from=${today}&to=${today}&search=${encodeURIComponent(memberId)}&limit=100`,
    { cookie: adminCookie },
  );
  assert(Number(asRecord(asRecord(todayRows.body, "today").meta, "today meta").total) >= 2, "today's range missed the member");
  const oldRows = await request(
    `/api/audit-logs?from=2020-01-01&to=2020-01-02&search=${encodeURIComponent(memberId)}`,
    { cookie: adminCookie },
  );
  assert(Number(asRecord(asRecord(oldRows.body, "old").meta, "old meta").total) === 0, "an old date range matched today's member");

  const auditId = String(actionRows[0]?.id);
  const detail = await request(`/api/audit-logs/${auditId}`, { cookie: adminCookie });
  assert(detail.status === 200, `detail ${detail.status} ${messageOf(detail.body)}`);
  const detailText = JSON.stringify(detail.body);
  assert(!detailText.includes(password), "audit detail included the member password");
  assert(!detailText.toLowerCase().includes("credentialciphertext"), "audit detail included ciphertext");
  assert(!detailText.includes('"password"'), "audit detail included a password key");
  const approvalDetail = await request(
    `/api/audit-logs?action=assignment.approve&search=${encodeURIComponent(acceptAssignmentId)}&limit=1`,
    { cookie: adminCookie },
  );
  const approvalId = String(rowsOf(approvalDetail.body, "approval list")[0]?.id);
  const approval = await request(`/api/audit-logs/${approvalId}`, { cookie: adminCookie });
  const approvalBody = asRecord(approval.body, "approval detail");
  const approvalAfter = asRecord(approvalBody.after, "approval after");
  assert(approvalAfter.glovoAccountId === account.id, "approval metadata omitted the Glovo account");
  assert(approvalAfter.shiftId === acceptShiftId, "approval metadata omitted the shift");

  const put = await request(`/api/audit-logs/${auditId}`, {
    method: "PUT",
    cookie: adminCookie,
    body: JSON.stringify({ action: "tampered" }),
  });
  const deleted = await request(`/api/audit-logs/${auditId}`, { method: "DELETE", cookie: adminCookie });
  assert(put.status !== 200 && put.status !== 201, `audit put ${put.status}`);
  assert(deleted.status !== 200 && deleted.status !== 204, `audit delete ${deleted.status}`);
  const stillThere = await prisma.audit_logs.findUnique({ where: { id: auditId }, select: { action: true } });
  assert(stillThere?.action === "member.create", "the API changed an audit row");

  let updateBlocked = false;
  try {
    await prisma.audit_logs.update({ where: { id: auditId }, data: { action: "tampered" } });
  } catch (error) {
    updateBlocked = error instanceof Error && error.message.includes("append-only");
  }
  assert(updateBlocked, "audit update was allowed");

  let deleteBlocked = false;
  try {
    await prisma.audit_logs.delete({ where: { id: auditId } });
  } catch (error) {
    deleteBlocked = error instanceof Error && error.message.includes("append-only");
  }
  assert(deleteBlocked, "audit delete was allowed");

  const profile = await prisma.member_profiles.findUniqueOrThrow({
    where: { id: memberId },
    select: { notes: true },
  });
  let rolledBack = false;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.member_profiles.update({
        where: { id: memberId },
        data: { notes: `rollback-${stamp}` },
      });
      await tx.audit_logs.create({
        data: {
          actorUserId: adminId,
          action: "phase9.rollback",
          entityType: "member_profiles",
          entityId: memberId,
          after: { password: "must-not-store" },
        },
      });
    });
  } catch (error) {
    rolledBack = error instanceof Error && error.message.toLowerCase().includes("credential material");
  }
  assert(rolledBack, "an audit payload with a password was stored");
  const restored = await prisma.member_profiles.findUniqueOrThrow({
    where: { id: memberId },
    select: { notes: true },
  });
  assert(restored.notes === profile.notes, "the business change survived a failed audit insert");
  assert((await countAction(memberId, "phase9.rollback")) === 0, "the rejected audit row was committed");

  const deactivated = await request(`/api/members/${memberId}/status`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ status: "inactive" }),
  });
  assert(deactivated.status === 200, `deactivate ${deactivated.status}`);
  assert((await countAction(memberId, "member.deactivate")) === 1, "deactivation did not write one audit row");
  const deactivatedAgain = await request(`/api/members/${memberId}/status`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({ status: "inactive" }),
  });
  assert(deactivatedAgain.status === 200, `second deactivate ${deactivatedAgain.status}`);
  assert((await countAction(memberId, "member.deactivate")) === 1, "repeating deactivation wrote another audit row");

  console.log("phase9 checks passed");
  console.log("period post remains blocked by the unapplied Phase 8 migrations");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
