"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { eurosToCents, formatEuros } from "@/app/dashboard/work-reports/work-reports-ui";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  Form,
  FormControl,
  FormField,
  FormFieldset,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { PaginatedData } from "@/lib/dataTypes";
import {
  createMemberFundFormSchema,
  type CreateMemberFundFormValues,
  type MemberFundEntry,
} from "@/schema/memberFundSchema";
import type { Member } from "@/schema/memberSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

const selectClassName =
  "border-input bg-background h-9 w-full min-w-0 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]";

function currentMonthValue(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${now.getFullYear()}-${month}`;
}

const emptyForm: CreateMemberFundFormValues = {
  memberProfileId: "",
  amountEuros: "",
  month: currentMonthValue(),
};

function invalidateFundQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith("/api/funds");
    },
  });
}

export function FundsTable() {
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });

  const listUrl = `/api/funds?page=${pagination.pageIndex}&limit=${pagination.pageSize}`;
  const listQuery = useQuery<PaginatedData<MemberFundEntry>>({
    queryKey: [listUrl],
    queryFn: () => requestJson<PaginatedData<MemberFundEntry>>(listUrl),
  });

  const membersQuery = useQuery<PaginatedData<Member>>({
    queryKey: ["/api/members?page=1&limit=100"],
    queryFn: () => requestJson<PaginatedData<Member>>("/api/members?page=1&limit=100"),
  });

  const activeMembers = useMemo(
    () => (membersQuery.data?.data ?? []).filter((member) => member.status === "active"),
    [membersQuery.data?.data],
  );

  const form = useForm<CreateMemberFundFormValues>({
    resolver: yupResolver(createMemberFundFormSchema),
    defaultValues: emptyForm,
  });

  const createEntry = useMutation({
    mutationFn: (values: CreateMemberFundFormValues) => {
      const amountCents = eurosToCents(values.amountEuros);
      if (amountCents === null || amountCents <= 0) {
        throw new Error("Enter a valid amount in euros, for example 10.00.");
      }

      return requestJson<MemberFundEntry>("/api/funds", {
        method: "POST",
        body: JSON.stringify({
          memberProfileId: values.memberProfileId,
          amountCents,
          month: values.month,
        }),
      });
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("Funds added");
      form.reset({ ...emptyForm, month: currentMonthValue() });
      await invalidateFundQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const columns: ColumnDef<MemberFundEntry>[] = [
    { accessorKey: "memberName", header: "Member" },
    {
      accessorKey: "amountCents",
      header: "Amount",
      cell: ({ row }) => formatEuros(row.original.amountCents),
    },
    { accessorKey: "month", header: "Month" },
    {
      accessorKey: "createdAt",
      header: "Added",
      cell: ({ row }) => row.original.createdAt.slice(0, 16).replace("T", " "),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium">Member funds</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record funds received from members by month.
        </p>
      </div>

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((values) => createEntry.mutate(values))}
          className="rounded-lg border bg-card p-4"
        >
          <FormFieldset disabled={createEntry.isPending}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                control={form.control}
                name="memberProfileId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Member</FormLabel>
                    <FormControl>
                      <select {...field} className={selectClassName} value={field.value ?? ""}>
                        <option value="">Select member</option>
                        {activeMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                      </select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="amountEuros"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Amount (EUR)</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="decimal" placeholder="10.00" value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="month"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Month</FormLabel>
                    <FormControl>
                      <Input {...field} type="month" value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex items-end">
                <Button type="submit" className="w-full sm:w-auto" isLoading={createEntry.isPending}>
                  Add funds
                </Button>
              </div>
            </div>
          </FormFieldset>
        </form>
      </Form>

      {membersQuery.isError ? (
        <p className="text-sm text-destructive">{membersQuery.error.message}</p>
      ) : null}

      <DataTable
        columns={columns}
        data={
          listQuery.data ?? {
            data: [],
            meta: { page: pagination.pageIndex, limit: pagination.pageSize, total: 0 },
          }
        }
        isPending={listQuery.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
      {listQuery.isError ? (
        <p className="text-sm text-destructive">{listQuery.error.message}</p>
      ) : null}
    </div>
  );
}
