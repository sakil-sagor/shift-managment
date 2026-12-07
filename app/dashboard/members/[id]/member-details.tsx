"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/date-format";
import type { Member } from "@/schema/memberSchema";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { membersQueryPrefix, requestJson } from "../members-api";

const MemberDetails = ({ id }: { id: string }) => {
  const router = useRouter();
  const { data, isPending, isError, error } = useQuery<Member>({
    queryKey: [`${membersQueryPrefix}/${id}`],
    queryFn: () => requestJson<Member>(`${membersQueryPrefix}/${id}`),
  });

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Button variant="outline" onClick={() => router.back()}>
          <ArrowLeft />
          <span>Go Back</span>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        {isPending ? (
          <MemberDetailsSkeleton />
        ) : isError ? (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load member"}
          </p>
        ) : data ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-2xl font-medium">{data.name}</h1>
                <Link
                  href={`mailto:${data.email}`}
                  className="text-muted-foreground"
                >
                  {data.email}
                </Link>
                <p className="text-sm text-muted-foreground">
                  Joined {formatDate(data.createdAt)}
                </p>
              </div>
              <MemberStatusBadge status={data.status} />
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <DetailItem label="Phone" value={data.phone || "—"} />
              <DetailItem label="Updated" value={formatDate(data.updatedAt)} />
              <DetailItem label="Notes" value={data.notes || "—"} />
            </dl>
          </div>
        ) : null}
      </div>
    </>
  );
};

function MemberStatusBadge({ status }: { status: Member["status"] }) {
  return status === "active" ? (
    <Badge variant="success">Active</Badge>
  ) : (
    <Badge variant="secondary">Inactive</Badge>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap text-sm">{value}</dd>
    </div>
  );
}

const MemberDetailsSkeleton = () => {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-8 w-48 rounded" />
      <Skeleton className="h-5 w-64 rounded" />
      <Skeleton className="h-5 w-40 rounded" />
    </div>
  );
};

export default MemberDetails;
