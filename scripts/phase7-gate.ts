import "dotenv/config";
import prisma from "../lib/prisma";

const baseUrl = process.env.PHASE7_BASE_URL ?? "http://localhost:3000";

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
  return {
    status: response.status,
    body,
    cookie: nextCookie || init.cookie || "",
  };
}

function messageOf(body: unknown): string {
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
    return body.message;
  }

  return JSON.stringify(body);
}

function asRecord(body: unknown, label: string): Json {
  assert(body !== null && typeof body === "object", `${label} body was not an object`);
  return body as Json;
}

async function signIn(email: string, password: string): Promise<string> {
  const result = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert(result.status === 200, `sign-in ${email} returned ${result.status} ${messageOf(result.body)}`);
  assert(result.cookie.length > 0, `sign-in ${email} did not set a cookie`);
  return result.cookie;
}

function reportBody(shiftAssignmentId: string, gross: number | null, completedOrders: number) {
  return {
    shiftAssignmentId,
    startTime: "09:00",
    endTime: "12:00",
    minutesWorked: gross === null ? 60 : 180,
    completedOrders,
    cancelledOrders: gross === null ? 0 : 1,
    grossEarningsCents: gross,
    notes: "gate report",
  };
}

async function shiftOn(
  scheduleId: string,
  glovoAccountId: string,
  date: string,
  adminCookie: string,
): Promise<string> {
  const created = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date,
      startTime: "09:00",
      endTime: "12:00",
    }),
  });
  assert(created.status === 201, `shift ${date} was ${created.status} ${messageOf(created.body)}`);
  return String(asRecord(created.body, "shift").id);
}

async function assignMember(
  shiftId: string,
  memberProfileId: string,
  adminCookie: string,
): Promise<string> {
  const assigned = await request(`/api/shifts/${shiftId}/assignments`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ memberProfileId }),
  });
  assert(assigned.status === 201, `assign ${shiftId} was ${assigned.status} ${messageOf(assigned.body)}`);
  return String(asRecord(assigned.body, "assignment").id);
}

async function expectImmutable(action: () => Promise<unknown>, label: string) {
  let failed = false;

  try {
    await action();
  } catch (error) {
    failed = true;
    const message = error instanceof Error ? error.message : String(error);
    assert(
      message.toLowerCase().includes("immutable"),
      `${label} failed without the immutability error: ${message}`,
    );
  }

  assert(failed, `${label} was allowed`);
}

async function main() {
  const stamp = Date.now().toString();
  const memberEmail = `phase7-gate-${stamp}@example.com`;
  const password = "12345678";
  const createdUserIds: string[] = [];
  let glovoAccountId: string | null = null;
  let scheduleId: string | null = null;

  try {
    const adminCookie = await signIn("admin@gmail.com", password);
    const admin = await prisma.users.findUnique({
      where: { email: "admin@gmail.com" },
      select: { id: true },
    });
    assert(admin !== null, "admin user missing");

    const account = await prisma.glovo_accounts.create({
      data: { label: `Phase 7 gate ${stamp}` },
      select: { id: true },
    });
    glovoAccountId = account.id;

    const member = await request("/api/members", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ name: "Phase 7 Gate", email: memberEmail, password }),
    });
    assert(member.status === 201, `create member ${member.status} ${messageOf(member.body)}`);
    const memberProfileId = String(asRecord(member.body, "member").id);
    const memberUser = await prisma.users.findUnique({
      where: { email: memberEmail },
      select: { id: true },
    });
    assert(memberUser !== null, "member user missing");
    createdUserIds.push(memberUser.id);

    const proxy = await request("/api/proxy-workers", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ displayName: `Phase 7 gate proxy ${stamp}` }),
    });
    assert(proxy.status === 201, `create proxy ${proxy.status} ${messageOf(proxy.body)}`);
    const proxyWorkerId = String(asRecord(proxy.body, "proxy").id);

    const week = await request("/api/schedules", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ weekStart: "2026-11-30" }),
    });
    assert(week.status === 201, `create week ${week.status} ${messageOf(week.body)}`);
    scheduleId = String(asRecord(week.body, "week").id);

    const monday = await shiftOn(scheduleId, glovoAccountId, "2026-11-30", adminCookie);
    const tuesday = await shiftOn(scheduleId, glovoAccountId, "2026-12-01", adminCookie);
    const wednesday = await shiftOn(scheduleId, glovoAccountId, "2026-12-02", adminCookie);
    const thursday = await shiftOn(scheduleId, glovoAccountId, "2026-12-03", adminCookie);
    const friday = await shiftOn(scheduleId, glovoAccountId, "2026-12-04", adminCookie);

    const published = await request(`/api/schedules/${scheduleId}/publish`, {
      method: "PATCH",
      cookie: adminCookie,
    });
    assert(published.status === 200, `publish ${published.status} ${messageOf(published.body)}`);

    const mondayAssignment = await assignMember(monday, memberProfileId, adminCookie);
    const tuesdayAssignment = await assignMember(tuesday, memberProfileId, adminCookie);
    const thursdayAssignment = await assignMember(thursday, memberProfileId, adminCookie);
    const fridayAssignment = await assignMember(friday, memberProfileId, adminCookie);
    const proxyAssignment = await request(`/api/shifts/${wednesday}/assignments`, {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({ proxyWorkerId }),
    });
    assert(
      proxyAssignment.status === 201,
      `proxy assign was ${proxyAssignment.status} ${messageOf(proxyAssignment.body)}`,
    );
    const proxyAssignmentId = String(asRecord(proxyAssignment.body, "proxy assignment").id);

    const memberCookie = await signIn(memberEmail, password);
    const submitted = await request("/api/work-reports/mine", {
      method: "POST",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(mondayAssignment, 10000, 10)),
    });
    assert(submitted.status === 201, `submit was ${submitted.status} ${messageOf(submitted.body)}`);
    const submittedBody = asRecord(submitted.body, "submit");
    const acceptedReportId = String(submittedBody.id);
    assert(submittedBody.status === "submitted", "submit status");
    assert(!("financialRuleId" in submittedBody), "submit exposed financialRuleId");
    assert(!("rentalCents" in submittedBody), "submit exposed allocation cents");

    const edited = await request(`/api/work-reports/mine/${acceptedReportId}`, {
      method: "PUT",
      cookie: memberCookie,
      body: JSON.stringify({ ...reportBody(mondayAssignment, 10000, 12), shiftAssignmentId: undefined }),
    });
    assert(edited.status === 200, `edit was ${edited.status} ${messageOf(edited.body)}`);
    assert(asRecord(edited.body, "edit").completedOrders === 12, "edit did not store completed orders");

    const rejected = await request(`/api/work-reports/${acceptedReportId}/reject`, {
      method: "PATCH",
      cookie: adminCookie,
      body: JSON.stringify({ reviewNote: "Missing photo" }),
    });
    assert(rejected.status === 200, `reject was ${rejected.status} ${messageOf(rejected.body)}`);
    assert(asRecord(rejected.body, "reject").reviewNote === "Missing photo", "reject note was not stored");
    assert(asRecord(rejected.body, "reject").status === "rejected", "reject status");

    const resubmitted = await request(`/api/work-reports/mine/${acceptedReportId}`, {
      method: "PUT",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(mondayAssignment, 10000, 12)),
    });
    assert(resubmitted.status === 200, `resubmit was ${resubmitted.status} ${messageOf(resubmitted.body)}`);
    const resubmittedBody = asRecord(resubmitted.body, "resubmit");
    assert(resubmittedBody.status === "submitted", "resubmit status");
    assert(resubmittedBody.reviewNote === null, "resubmit did not clear the review note");

    const detailAfterResubmit = await request(`/api/work-reports/${acceptedReportId}`, {
      cookie: adminCookie,
    });
    assert(detailAfterResubmit.status === 200, `detail was ${detailAfterResubmit.status}`);
    const revisions = asRecord(detailAfterResubmit.body, "detail").revisions;
    assert(Array.isArray(revisions) && revisions.length >= 2, "revision history was not written");
    const rejectionRevision = revisions.find((revision) => {
      if (!revision || typeof revision !== "object") {
        return false;
      }

      const row = revision as Json;
      return row.status === "rejected" && row.reviewNote === "Missing photo";
    });
    assert(rejectionRevision !== undefined, "rejection revision did not keep reviewNote");

    const accepted = await request(`/api/work-reports/${acceptedReportId}/accept`, {
      method: "PATCH",
      cookie: adminCookie,
    });
    assert(accepted.status === 200, `accept was ${accepted.status} ${messageOf(accepted.body)}`);
    assert(asRecord(accepted.body, "accept").status === "accepted", "accept status");

    const acceptedEdit = await request(`/api/work-reports/mine/${acceptedReportId}`, {
      method: "PUT",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(mondayAssignment, 10000, 13)),
    });
    assert(acceptedEdit.status === 409, `accepted edit was ${acceptedEdit.status}`);

    await expectImmutable(
      () =>
        prisma.work_reports.update({
          where: { id: acceptedReportId },
          data: { notes: "changed after accept" },
        }),
      "accepted notes update",
    );

    const rule = await prisma.financial_rules.create({
      data: {
        glovoAccountId,
        version: 1,
        name: `Phase 7 gate ${stamp}`,
        rentalShareBps: 2500,
        reserveShareBps: 700,
        maintenanceShareBps: 500,
        remainingShareBps: 6300,
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        createdByUserId: admin.id,
      },
      select: { id: true },
    });
    const period = await prisma.financial_periods.create({
      data: {
        glovoAccountId,
        startsAt: new Date("2026-11-30T00:00:00.000Z"),
        endsAt: new Date("2026-12-07T00:00:00.000Z"),
        distributionMethod: "equal",
        createdByUserId: admin.id,
      },
      select: { id: true },
    });

    await prisma.work_reports.update({
      where: { id: acceptedReportId },
      data: {
        financialRuleId: rule.id,
        financialPeriodId: period.id,
        rentalCents: 2500,
        reserveCents: 700,
        maintenanceCents: 500,
        remainingCents: 6300,
      },
    });

    await expectImmutable(
      () =>
        prisma.work_reports.update({
          where: { id: acceptedReportId },
          data: { rentalCents: 2499, remainingCents: 6301 },
        }),
      "allocation overwrite",
    );
    await expectImmutable(
      () =>
        prisma.work_reports.update({
          where: { id: acceptedReportId },
          data: { financialRuleId: null },
        }),
      "financial rule clear",
    );

    const nullGrossSubmitted = await request("/api/work-reports/mine", {
      method: "POST",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(tuesdayAssignment, null, 2)),
    });
    assert(
      nullGrossSubmitted.status === 201,
      `null gross submit was ${nullGrossSubmitted.status} ${messageOf(nullGrossSubmitted.body)}`,
    );
    const nullGrossId = String(asRecord(nullGrossSubmitted.body, "null gross").id);
    const nullGrossAccepted = await request(`/api/work-reports/${nullGrossId}/accept`, {
      method: "PATCH",
      cookie: adminCookie,
    });
    assert(nullGrossAccepted.status === 200, `null gross accept was ${nullGrossAccepted.status}`);
    await expectImmutable(
      () =>
        prisma.work_reports.update({
          where: { id: nullGrossId },
          data: { grossEarningsCents: 100 },
        }),
      "null gross fill after accept",
    );

    const stillSubmitted = await request("/api/work-reports/mine", {
      method: "POST",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(thursdayAssignment, 4000, 4)),
    });
    assert(stillSubmitted.status === 201, `open submit was ${stillSubmitted.status} ${messageOf(stillSubmitted.body)}`);

    const toReject = await request("/api/work-reports/mine", {
      method: "POST",
      cookie: memberCookie,
      body: JSON.stringify(reportBody(fridayAssignment, 4000, 4)),
    });
    assert(toReject.status === 201, `reject-path submit was ${toReject.status}`);
    const rejectedOnlyId = String(asRecord(toReject.body, "reject path").id);
    const rejectedOnly = await request(`/api/work-reports/${rejectedOnlyId}/reject`, {
      method: "PATCH",
      cookie: adminCookie,
      body: JSON.stringify({ reviewNote: "Duplicate" }),
    });
    assert(rejectedOnly.status === 200, `second reject was ${rejectedOnly.status}`);

    const proxyReport = await request("/api/work-reports", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify(reportBody(proxyAssignmentId, 5000, 5)),
    });
    assert(proxyReport.status === 201, `proxy report was ${proxyReport.status} ${messageOf(proxyReport.body)}`);
    const proxyReportId = String(asRecord(proxyReport.body, "proxy report").id);
    const proxyEdited = await request(`/api/work-reports/${proxyReportId}`, {
      method: "PUT",
      cookie: adminCookie,
      body: JSON.stringify(reportBody(proxyAssignmentId, 5000, 6)),
    });
    assert(proxyEdited.status === 200, `proxy edit was ${proxyEdited.status} ${messageOf(proxyEdited.body)}`);
    const proxyAccepted = await request(`/api/work-reports/${proxyReportId}/accept`, {
      method: "PATCH",
      cookie: adminCookie,
    });
    assert(proxyAccepted.status === 200, `proxy accept was ${proxyAccepted.status}`);

    const performance = await request(
      `/api/work-reports/performance?memberProfileId=${memberProfileId}&glovoAccountId=${glovoAccountId}`,
      { cookie: adminCookie },
    );
    assert(performance.status === 200, `performance was ${performance.status} ${messageOf(performance.body)}`);
    const summary = asRecord(performance.body, "performance");
    assert(summary.totalMinutes === 240, `performance minutes ${String(summary.totalMinutes)}`);
    assert(summary.completedOrders === 14, `performance completed ${String(summary.completedOrders)}`);
    assert(summary.cancelledOrders === 1, `performance cancelled ${String(summary.cancelledOrders)}`);
    assert(summary.grossEarningsCents === 10000, `performance gross ${String(summary.grossEarningsCents)}`);
    assert(summary.reportsMissingGross === 1, `performance missing gross ${String(summary.reportsMissingGross)}`);

    const proxyPerformance = await request(
      `/api/work-reports/performance?proxyWorkerId=${proxyWorkerId}&glovoAccountId=${glovoAccountId}`,
      { cookie: adminCookie },
    );
    assert(proxyPerformance.status === 200, `proxy performance was ${proxyPerformance.status}`);
    assert(
      asRecord(proxyPerformance.body, "proxy performance").grossEarningsCents === 5000,
      "proxy performance included the wrong gross",
    );

    console.log("phase7 gate passed");
  } finally {
    if (createdUserIds.length > 0) {
      await prisma.sessions.deleteMany({ where: { userId: { in: createdUserIds } } });
    }

    void scheduleId;
  }
}

main()
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
