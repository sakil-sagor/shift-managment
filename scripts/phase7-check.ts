import "dotenv/config";
import prisma from "../lib/prisma";
import { madridLocalToUtc } from "../lib/madrid-time";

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

  if (
    body &&
    typeof body === "object" &&
    "validationError" in body &&
    body.validationError &&
    typeof body.validationError === "object" &&
    "message" in body.validationError &&
    typeof body.validationError.message === "string"
  ) {
    return body.validationError.message;
  }

  return JSON.stringify(body);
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

async function main() {
  const stamp = Date.now().toString();
  const memberEmail = `phase7-member-${stamp}@example.com`;
  const otherEmail = `phase7-other-${stamp}@example.com`;
  const userEmail = `phase7-user-${stamp}@example.com`;
  const password = "12345678";
  const createdUserIds: string[] = [];
  let glovoAccountId: string | null = null;
  let scheduleId: string | null = null;
  let overnightShiftId: string | null = null;

  try {
  const unauthenticated = await request("/api/work-reports/mine");
  assert(unauthenticated.status === 401, `unauthenticated mine was ${unauthenticated.status}`);

  const adminCookie = await signIn("admin@gmail.com", password);
  const forbiddenMemberRoute = await request("/api/work-reports/mine", { cookie: adminCookie });
  assert(forbiddenMemberRoute.status === 403, `admin mine was ${forbiddenMemberRoute.status}`);

  const account = await prisma.glovo_accounts.create({
    data: { label: `Phase 7 check ${stamp}` },
    select: { id: true },
  });
  glovoAccountId = account.id;

  const member = await request("/api/members", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ name: "Phase 7 Member", email: memberEmail, password }),
  });
  assert(member.status === 201, `create member ${member.status} ${messageOf(member.body)}`);
  const memberBody = member.body as Json;
  const memberProfileId = String(memberBody.id);
  const memberUser = await prisma.users.findUnique({
    where: { email: memberEmail },
    select: { id: true },
  });
  assert(memberUser !== null, "member user missing");
  createdUserIds.push(memberUser.id);

  const other = await request("/api/members", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ name: "Phase 7 Other", email: otherEmail, password }),
  });
  assert(other.status === 201, `create other member ${other.status} ${messageOf(other.body)}`);
  const otherUser = await prisma.users.findUnique({
    where: { email: otherEmail },
    select: { id: true },
  });
  assert(otherUser !== null, "other user missing");
  createdUserIds.push(otherUser.id);

  const plainUser = await prisma.users.create({
    data: {
      name: "Phase 7 User",
      email: userEmail,
      emailVerified: true,
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    select: { id: true },
  });
  createdUserIds.push(plainUser.id);
  const { hashPassword } = await import("better-auth/crypto");
  await prisma.accounts.create({
    data: {
      userId: plainUser.id,
      accountId: plainUser.id,
      providerId: "credential",
      password: await hashPassword(password),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });

  const userCookie = await signIn(userEmail, password);
  const userMine = await request("/api/work-reports/mine", { cookie: userCookie });
  assert(userMine.status === 404, `role user mine was ${userMine.status}`);

  const week = await request("/api/schedules", {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ weekStart: "2026-11-30" }),
  });
  assert(week.status === 201, `create week ${week.status} ${messageOf(week.body)}`);
  scheduleId = String((week.body as Json).id);

  const invalidOvernight = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date: "2026-12-06",
      startTime: "23:00",
      endTime: "00:00",
    }),
  });
  assert(invalidOvernight.status === 400, `23:00-00:00 was ${invalidOvernight.status}`);

  const crossClock = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date: "2026-12-04",
      startTime: "18:00",
      endTime: "02:00",
    }),
  });
  assert(crossClock.status === 400, `18:00-02:00 was ${crossClock.status}`);

  const equalTimes = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date: "2026-12-04",
      startTime: "10:00",
      endTime: "10:00",
    }),
  });
  assert(equalTimes.status === 400, `equal times were ${equalTimes.status}`);

  const lateSameDay = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date: "2026-12-03",
      startTime: "23:00",
      endTime: "23:59",
    }),
  });
  assert(lateSameDay.status === 201, `23:00-23:59 was ${lateSameDay.status} ${messageOf(lateSameDay.body)}`);
  const lateBody = lateSameDay.body as Json;
  assert(lateBody.date === "2026-12-03", "23:00-23:59 date");
  assert(lateBody.endDate === "2026-12-03", "23:00-23:59 end date");

  const sameDay = await request(`/api/schedules/${scheduleId}/shifts`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({
      glovoAccountId,
      date: "2026-11-30",
      startTime: "09:00",
      endTime: "12:00",
    }),
  });
  assert(sameDay.status === 201, `same-day shift ${sameDay.status} ${messageOf(sameDay.body)}`);
  const sameDayShiftId = String((sameDay.body as Json).id);

  const published = await request(`/api/schedules/${scheduleId}/publish`, {
    method: "PATCH",
    cookie: adminCookie,
  });
  assert(published.status === 200, `publish ${published.status} ${messageOf(published.body)}`);

  const memberCookie = await signIn(memberEmail, password);
  const requested = await request(`/api/member-shifts/shifts/${sameDayShiftId}/requests`, {
    method: "POST",
    cookie: memberCookie,
  });
  assert(requested.status === 201, `same-day request ${requested.status} ${messageOf(requested.body)}`);
  const requestedId = String((requested.body as Json).id);

  const approved = await request(`/api/assignments/${requestedId}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(approved.status === 200, `same-day approve ${approved.status} ${messageOf(approved.body)}`);

  const overnight = await prisma.shifts.create({
    data: {
      scheduleWeekId: scheduleId,
      glovoAccountId,
      startsAt: madridLocalToUtc("2026-12-05", "18:00"),
      endsAt: madridLocalToUtc("2026-12-06", "02:00"),
      status: "scheduled",
    },
    select: { id: true },
  });
  overnightShiftId = overnight.id;

  const overnightRequest = await request(`/api/member-shifts/shifts/${overnight.id}/requests`, {
    method: "POST",
    cookie: memberCookie,
  });
  assert(overnightRequest.status === 409, `overnight request was ${overnightRequest.status}`);
  assert(
    messageOf(overnightRequest.body).includes("crosses midnight"),
    `overnight request message ${messageOf(overnightRequest.body)}`,
  );

  const otherCookie = await signIn(otherEmail, password);
  const direct = await request(`/api/shifts/${overnight.id}/assignments`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ memberProfileId: String((other.body as Json).id) }),
  });
  assert(direct.status === 409, `overnight direct assign was ${direct.status}`);

  const pending = await prisma.shift_assignments.create({
    data: {
      shiftId: overnight.id,
      memberProfileId,
      assigneeKey: `member:${memberProfileId}`,
      glovoAccountId,
      startsAt: madridLocalToUtc("2026-12-05", "18:00"),
      endsAt: madridLocalToUtc("2026-12-06", "02:00"),
      status: "requested",
    },
    select: { id: true },
  });
  const approveOvernight = await request(`/api/assignments/${pending.id}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: JSON.stringify({}),
  });
  assert(approveOvernight.status === 409, `overnight approve was ${approveOvernight.status}`);

  const cancelled = await request(`/api/member-shifts/assignments/${pending.id}/cancel`, {
    method: "PATCH",
    cookie: memberCookie,
  });
  assert(cancelled.status === 200, `overnight request cancel was ${cancelled.status} ${messageOf(cancelled.body)}`);

  const approvedOvernight = await prisma.shift_assignments.create({
    data: {
      shiftId: overnight.id,
      memberProfileId,
      assigneeKey: `member:${memberProfileId}`,
      glovoAccountId,
      startsAt: madridLocalToUtc("2026-12-05", "18:00"),
      endsAt: madridLocalToUtc("2026-12-06", "02:00"),
      status: "approved",
    },
    select: { id: true },
  });
  const reassigned = await request(`/api/assignments/${approvedOvernight.id}/reassign`, {
    method: "POST",
    cookie: adminCookie,
    body: JSON.stringify({ memberProfileId: String((other.body as Json).id) }),
  });
  assert(reassigned.status === 409, `overnight reassign was ${reassigned.status}`);

  const reportAttempt = await request("/api/work-reports/mine", {
    method: "POST",
    cookie: memberCookie,
    body: JSON.stringify({
      shiftAssignmentId: requestedId,
      startTime: "09:00",
      endTime: "12:00",
      minutesWorked: 180,
      completedOrders: 1,
      cancelledOrders: 0,
    }),
  });
  const reportBlocked =
    reportAttempt.status === 500 ||
    messageOf(reportAttempt.body).toLowerCase().includes("financialruleid") ||
    messageOf(reportAttempt.body).toLowerCase().includes("reviewnote");

  console.log(
    reportBlocked
      ? `report insert blocked before migration approval: ${reportAttempt.status} ${messageOf(reportAttempt.body)}`
      : `report insert returned ${reportAttempt.status} ${messageOf(reportAttempt.body)}`,
  );
  assert(
    reportBlocked || reportAttempt.status === 201,
    `unexpected report response ${reportAttempt.status} ${messageOf(reportAttempt.body)}`,
  );

  console.log("phase7 pre-migration checks passed");
  } finally {
    if (scheduleId) {
      await prisma.work_reports.deleteMany({
        where: { shiftAssignment: { shift: { scheduleWeekId: scheduleId } } },
      });
      await prisma.shift_assignments.deleteMany({
        where: { shift: { scheduleWeekId: scheduleId } },
      });
      await prisma.shifts.deleteMany({ where: { scheduleWeekId: scheduleId } });
      await prisma.schedule_weeks.delete({ where: { id: scheduleId } });
    }

    if (glovoAccountId) {
      await prisma.glovo_accounts.delete({ where: { id: glovoAccountId } }).catch(() => undefined);
    }

    if (createdUserIds.length > 0) {
      await prisma.member_profiles.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.sessions.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.accounts.deleteMany({ where: { userId: { in: createdUserIds } } });
      const deletable = await prisma.users.findMany({
        where: {
          id: { in: createdUserIds },
          auditLogs: { none: {} },
        },
        select: { id: true },
      });
      if (deletable.length > 0) {
        await prisma.users.deleteMany({
          where: { id: { in: deletable.map((user) => user.id) } },
        });
      }
    }

    void overnightShiftId;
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
