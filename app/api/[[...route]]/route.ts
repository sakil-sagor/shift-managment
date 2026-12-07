import { errorHandler } from "@/app/api/lib/errorHandler";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { handle } from "hono/vercel";
import assignmentModule, {
  scheduleAssignmentRoutes,
  shiftAssignmentRoutes,
} from "../features/assignments/assignmentModule";
import authModule from "../features/auth/authModule";
import glovoAccountModule from "../features/glovo-accounts/glovoAccountModule";
import memberModule from "../features/members/memberModule";
import memberShiftModule from "../features/member-shifts/memberShiftModule";
import proxyWorkerModule from "../features/proxy-workers/proxyWorkerModule";
import scheduleModule from "../features/schedules/scheduleModule";
import workReportModule from "../features/work-reports/workReportModule";
import financialRuleModule from "../features/financial-rules/financialRuleModule";
import financialPeriodModule from "../features/financial-periods/financialPeriodModule";
import fundModule, { ledgerModule } from "../features/funds/fundModule";
import walletModule from "../features/wallets/walletModule";
import settlementModule from "../features/settlements/settlementModule";
import proxyPaymentModule, { proxyRateModule } from "../features/proxy-payments/proxyPaymentModule";
import expenseModule from "../features/expenses/expenseModule";
import auditLogModule from "../features/audit-logs/auditLogModule";
import dashboardModule from "../features/dashboard/dashboardModule";
import signUploadModule from "../features/sign-upload/signUploadModule";
import userModule from "../features/users/userModule";

// Hono init
const app = new Hono().basePath("/api");

// Logger
app.use(logger());

// Secure headers
app.use(secureHeaders());

// Cors config
app.use(cors());

// Routes
app.route("/auth", authModule);
app.route("/users", userModule);
app.route("/glovo-accounts", glovoAccountModule);
app.route("/members", memberModule);
app.route("/schedules", scheduleModule);
app.route("/schedules", scheduleAssignmentRoutes);
app.route("/assignments", assignmentModule);
app.route("/shifts", shiftAssignmentRoutes);
app.route("/member-shifts", memberShiftModule);
app.route("/proxy-workers", proxyWorkerModule);
app.route("/work-reports", workReportModule);
app.route("/financial-rules", financialRuleModule);
app.route("/financial-periods", financialPeriodModule);
app.route("/funds", fundModule);
app.route("/ledger", ledgerModule);
app.route("/wallets", walletModule);
app.route("/settlements", settlementModule);
app.route("/proxy-payments", proxyPaymentModule);
app.route("/proxy-worker-rates", proxyRateModule);
app.route("/expenses", expenseModule);
app.route("/audit-logs", auditLogModule);
app.route("/dashboard", dashboardModule);

app.route("/sign-upload", signUploadModule);

// Not found
app.notFound((c) => {
  return c.json(
    {
      message: `${c.req.path} Not Found`,
    },
    404,
  );
});

// Error Handler
app.onError(errorHandler);

export const GET = handle(app);
export const POST = handle(app);
export const PUT = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
