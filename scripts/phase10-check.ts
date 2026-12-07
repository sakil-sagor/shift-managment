import "dotenv/config";
import prisma from "../lib/prisma";
import { madridMonthRange, madridToday, madridWeekRange, madridLocalToUtc } from "../lib/madrid-time";

const baseUrl = process.env.PHASE10_BASE_URL ?? "http://localhost:3000";
const password = "12345678";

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

function asRecord(body: unknown, label: string): Record<string, unknown> {
  assert(body !== null && typeof body === "object" && !Array.isArray(body), `${label} was not an object`);
  return body as Record<string, unknown>;
}

function containsSecret(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => containsSecret(item));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).some(([key, nested]) => {
      const normalized = key.toLowerCase();
      return (
        normalized === "loginusername" ||
        normalized === "credentialciphertext" ||
        normalized === "password" ||
        containsSecret(nested)
      );
    });
  }
  return false;
}

async function signIn(email: string): Promise<string> {
  const result = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert(result.status === 200, `sign-in ${email} ${result.status} ${messageOf(result.body)}`);
  assert(result.cookie.length > 0, `sign-in ${email} did not set a cookie`);
  return result.cookie;
}

async function main() {
  const today = madridToday();
  const week = madridWeekRange(today);
  const month = madridMonthRange(today);
  assert(week.from <= today && today <= week.to, "today is outside the Madrid week");
  assert(madridWeekRange("2026-12-07").from === "2026-12-07", "7 Dec 2026 week did not start Monday");
  assert(madridWeekRange("2026-12-07").to === "2026-12-13", "7 Dec 2026 week did not end Sunday");
  assert(month.from.endsWith("-01"), "month range did not start on the first");

  const adminPath = `/api/dashboard/admin?from=${today}&to=${today}`;
  const memberPath = `/api/dashboard/member?from=${today}&to=${today}`;

  const anonAdmin = await request(adminPath);
  const anonMember = await request(memberPath);
  assert(anonAdmin.status === 401, `anon admin ${anonAdmin.status}`);
  assert(anonMember.status === 401, `anon member ${anonMember.status}`);

  const reversed = await request("/api/dashboard/admin?from=2026-12-10&to=2026-12-01");
  assert(reversed.status === 401, `reversed without session ${reversed.status}`);

  const adminCookie = await signIn("admin@gmail.com");
  const reversedAdmin = await request("/api/dashboard/admin?from=2026-12-10&to=2026-12-01", {
    cookie: adminCookie,
  });
  assert(reversedAdmin.status === 400, `reversed range ${reversedAdmin.status} ${messageOf(reversedAdmin.body)}`);

  const adminOnMember = await request(memberPath, { cookie: adminCookie });
  assert(adminOnMember.status === 403, `admin on member ${adminOnMember.status}`);

  const adminDash = await request(adminPath, { cookie: adminCookie });
  assert(adminDash.status === 200, `admin dashboard ${adminDash.status} ${messageOf(adminDash.body)}`);
  const adminBody = asRecord(adminDash.body, "admin dashboard");
  assert(!containsSecret(adminBody), "admin dashboard contained a secret field");
  const finance = asRecord(adminBody.finance, "finance");
  const rental = asRecord(finance.rental, "rental");
  const remaining = asRecord(finance.remaining, "remaining");
  const posted = asRecord(finance.posted, "posted");
  const enums = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
    SELECT e.enumlabel
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'FundKind'
  `;
  const labels = new Set(enums.map((row) => row.enumlabel));
  assert(rental.available === labels.has("rental"), "rental availability did not match FundKind");
  assert(remaining.available === labels.has("remaining"), "remaining availability did not match FundKind");
  if (!labels.has("rental")) {
    assert(rental.cachedBalanceCents === null, "unavailable rental balance was not null");
  }
  for (const key of ["grossEarningsCents", "rentalCents", "reserveCents", "maintenanceCents", "remainingCents"]) {
    assert(typeof posted[key] === "number", `posted ${key} was not a number`);
  }
  const operations = asRecord(adminBody.operations, "operations");
  assert(typeof operations.scheduledShifts === "number", "scheduled shifts missing");
  assert(typeof operations.inProgressShifts === "number", "in progress shifts missing");

  const performance = await request(`/api/work-reports/performance?from=${today}&to=${today}`, {
    cookie: adminCookie,
  });
  assert(performance.status === 200, `performance ${performance.status}`);
  const work = asRecord(adminBody.work, "work");
  assert(
    JSON.stringify(work.performance) === JSON.stringify(performance.body),
    "dashboard performance did not match the work-report performance API",
  );

  const memberEmail = "phase10-dashboard@example.com";
  let memberCookie = "";
  const existing = await prisma.users.findUnique({ where: { email: memberEmail }, select: { id: true } });
  if (!existing) {
    const created = await request("/api/members", {
      method: "POST",
      cookie: adminCookie,
      body: JSON.stringify({
        name: "Phase 10 Dashboard",
        email: memberEmail,
        password,
        phone: null,
        notes: "Phase 10 dashboard check",
      }),
    });
    assert(created.status === 201, `create member ${created.status} ${messageOf(created.body)}`);
  }
  memberCookie = await signIn(memberEmail);
  const memberOnAdmin = await request(adminPath, { cookie: memberCookie });
  assert(memberOnAdmin.status === 403, `member on admin ${memberOnAdmin.status}`);
  const memberDash = await request(memberPath, { cookie: memberCookie });
  assert(memberDash.status === 200, `member dashboard ${memberDash.status} ${messageOf(memberDash.body)}`);
  const memberBody = asRecord(memberDash.body, "member dashboard");
  assert(!containsSecret(memberBody), "member dashboard contained a secret field");
  const wallet = asRecord(memberBody.wallet, "wallet");
  assert(typeof wallet.cachedBalanceCents === "number", "wallet balance missing");

  const roleEmail = "phase10-role-user@example.com";
  const signedUp = await request("/api/auth/sign-up/email", {
    method: "POST",
    body: JSON.stringify({ name: "Phase 10 User", email: roleEmail, password }),
  });
  assert(signedUp.status === 200, `sign-up role user ${signedUp.status} ${messageOf(signedUp.body)}`);
  assert(signedUp.cookie.length > 0, "sign-up did not set a cookie");
  const userDash = await request(memberPath, { cookie: signedUp.cookie });
  assert(userDash.status === 404, `role user on member ${userDash.status} ${messageOf(userDash.body)}`);
  const roleUser = await prisma.users.findUnique({ where: { email: roleEmail }, select: { id: true } });
  assert(roleUser !== null, "role user was not stored");
  await prisma.sessions.deleteMany({ where: { userId: roleUser.id } });
  await prisma.accounts.deleteMany({ where: { userId: roleUser.id } });
  await prisma.users.delete({ where: { id: roleUser.id } });

  const before = asRecord(
    (await request(adminPath, { cookie: adminCookie })).body,
    "before",
  ).operations as Record<string, number>;
  const admin = await prisma.users.findUnique({
    where: { email: "admin@gmail.com" },
    select: { id: true },
  });
  const profile = await prisma.member_profiles.findFirst({
    where: { user: { email: memberEmail } },
    select: { id: true },
  });
  assert(admin !== null && profile !== null, "admin or member profile missing");

  const now = new Date();
  const wall = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const [hourText, minuteText] = wall.split(":");
  const minutes = Number(hourText) * 60 + Number(minuteText);
  const futureStart = minutes + 20;
  const canSeparate = futureStart + 40 < 24 * 60;
  if (!canSeparate) {
    console.log("Skipped live shift split because Madrid is too close to midnight.");
  } else {
    const pad = (value: number) => String(value).padStart(2, "0");
    const clock = (total: number) => `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
    const futureStarts = madridLocalToUtc(today, clock(futureStart));
    const futureEnds = madridLocalToUtc(today, clock(futureStart + 30));
    const activeStarts = madridLocalToUtc(today, "00:10");
    const activeEnds = madridLocalToUtc(today, clock(minutes + 10));
    assert(activeStarts < now && activeEnds > now, "in-progress window does not contain now");
    assert(futureStarts > now, "future shift already started");

    const futureAccount = await prisma.glovo_accounts.create({
      data: { label: "Phase 10 future", status: "active" },
    });
    const activeAccount = await prisma.glovo_accounts.create({
      data: { label: "Phase 10 active", status: "active" },
    });
    const weekRow = await prisma.schedule_weeks.create({
      data: { weekStart: new Date(`${today}T00:00:00.000Z`), status: "published", createdByUserId: admin.id },
    });
    try {
      const futureShift = await prisma.shifts.create({
        data: {
          scheduleWeekId: weekRow.id,
          glovoAccountId: futureAccount.id,
          startsAt: futureStarts,
          endsAt: futureEnds,
          status: "scheduled",
        },
      });
      const activeShift = await prisma.shifts.create({
        data: {
          scheduleWeekId: weekRow.id,
          glovoAccountId: activeAccount.id,
          startsAt: activeStarts,
          endsAt: activeEnds,
          status: "scheduled",
        },
      });
      await prisma.shift_assignments.create({
        data: {
          shiftId: activeShift.id,
          memberProfileId: profile.id,
          assigneeKey: `member:${profile.id}`,
          glovoAccountId: activeAccount.id,
          startsAt: activeStarts,
          endsAt: activeEnds,
          status: "approved",
        },
      });
      const afterBody = asRecord((await request(adminPath, { cookie: adminCookie })).body, "after");
      const after = afterBody.operations as Record<string, number>;
      assert(
        after.scheduledShifts === before.scheduledShifts + 2,
        `scheduled ${before.scheduledShifts} -> ${after.scheduledShifts}`,
      );
      assert(
        after.inProgressShifts === before.inProgressShifts + 1,
        `in progress ${before.inProgressShifts} -> ${after.inProgressShifts}`,
      );
      const memberAfter = asRecord((await request(memberPath, { cookie: memberCookie })).body, "member after");
      const upcoming = memberAfter.upcomingShifts;
      assert(Array.isArray(upcoming), "upcoming shifts missing");
      assert(
        upcoming.every((row) => {
          const card = row as Record<string, unknown>;
          return card.glovoAccountLabel !== "Phase 10 active";
        }),
        "in-progress shift was listed as upcoming",
      );
      void futureShift;
    } finally {
      await prisma.shift_assignments.deleteMany({
        where: { glovoAccountId: { in: [futureAccount.id, activeAccount.id] } },
      });
      await prisma.shifts.deleteMany({
        where: { glovoAccountId: { in: [futureAccount.id, activeAccount.id] } },
      });
      await prisma.schedule_weeks.delete({ where: { id: weekRow.id } });
      await prisma.glovo_accounts.deleteMany({
        where: { id: { in: [futureAccount.id, activeAccount.id] } },
      });
    }
  }

  console.log("phase 10 dashboard checks passed");
  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  await prisma.$disconnect();
  process.exit(1);
});
