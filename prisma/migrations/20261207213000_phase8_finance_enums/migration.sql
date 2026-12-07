-- Phase 8 enum values only. Do not apply without explicit approval.
-- PostgreSQL cannot use a new enum value in the same transaction that adds it.
-- The ledger function changes are in the following migration.

ALTER TYPE "FundKind" ADD VALUE IF NOT EXISTS 'rental';
ALTER TYPE "FundKind" ADD VALUE IF NOT EXISTS 'remaining';

ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'rental_allocation';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'remaining_allocation';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'remaining_distribution_debit';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'rental_allocation_reversal';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'reserve_allocation_reversal';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'maintenance_allocation_reversal';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'remaining_allocation_reversal';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'remaining_distribution_reversal';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'profit_distribution_reversal';
