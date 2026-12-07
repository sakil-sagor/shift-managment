import { isValidDateOnly } from "@/lib/madrid-time";
import type { PerformanceSummary, MemberWorkReport } from "@/schema/workReportSchema";
import { InferType, object, string } from "yup";

const dateField = string()
  .trim()
  .required("Date is required")
  .test("real-date", "Enter a valid date", (value) => {
    return typeof value === "string" && isValidDateOnly(value);
  });

export const dashboardRangeQuerySchema = object({
  from: dateField,
  to: dateField,
}).test("order", "The start date must be on or before the end date.", (value) => {
  if (!value?.from || !value?.to) {
    return true;
  }

  return value.from <= value.to;
});

export type DashboardRangeQuery = InferType<typeof dashboardRangeQuerySchema>;

export type DashboardRange = {
  from: string;
  to: string;
  timeZone: "Europe/Madrid";
};

export type FundBalance = {
  available: boolean;
  cachedBalanceCents: number | null;
};

export type SettlementTotals = {
  count: number;
  amountCents: number;
};

export type DashboardShiftCard = {
  id: string;
  shiftId: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  glovoAccountLabel: string;
  status: "requested" | "approved";
};

export type MemberActivityRow = {
  memberProfileId: string;
  memberName: string;
  totalMinutes: number;
  completedOrders: number;
};

export type ReviewQueueRow = {
  id: string;
  date: string;
  submittedAt: string;
  glovoAccountLabel: string;
  assigneeKind: "member" | "proxy";
  displayName: string;
  minutesWorked: number;
  completedOrders: number;
};

export type DashboardActivity = {
  id: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  glovoAccountLabel: string | null;
  createdAt: string;
};

export type PostedSnapshotTotals = {
  grossEarningsCents: number;
  rentalCents: number;
  reserveCents: number;
  maintenanceCents: number;
  remainingCents: number;
};

export type DashboardWalletSettlement = {
  id: string;
  amountCents: number;
  status: string;
  method: string;
  externalReference: string | null;
  notes: string | null;
  postedAt: string | null;
  voidedAt: string | null;
  createdAt: string;
};

export type AdminDashboard = {
  range: DashboardRange;
  operations: {
    glovoAccountTotal: number;
    glovoAccountActive: number;
    memberTotal: number;
    memberActive: number;
    scheduledShifts: number;
    inProgressShifts: number;
    pendingShiftRequests: number;
    reportsAwaitingReview: number;
    acceptedReports: number;
  };
  work: {
    performance: PerformanceSummary;
    memberActivity: MemberActivityRow[];
    awaitingReview: ReviewQueueRow[];
  };
  finance: {
    reserve: FundBalance;
    maintenance: FundBalance;
    rental: FundBalance;
    remaining: FundBalance;
    posted: PostedSnapshotTotals;
    calculatedNotPostedCount: number;
    walletBalanceCents: number;
    pendingSettlements: SettlementTotals;
    postedSettlements: SettlementTotals;
    outstandingProxyPayments: SettlementTotals;
  };
  activity: DashboardActivity[];
};

export type MemberDashboard = {
  range: DashboardRange;
  overview: {
    upcomingApprovedCount: number;
    pendingRequestCount: number;
    completedShiftCount: number;
    performance: PerformanceSummary;
  };
  upcomingShifts: DashboardShiftCard[];
  pendingRequests: DashboardShiftCard[];
  recentReports: MemberWorkReport[];
  wallet: {
    walletId: string | null;
    currency: "EUR";
    cachedBalanceCents: number;
    settlements: DashboardWalletSettlement[];
  };
};
