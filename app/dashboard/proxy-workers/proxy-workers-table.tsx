"use client";

import { requestJson } from "@/app/dashboard/schedules/schedules-api";
import { Badge } from "@/components/ui/badge";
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
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import type { PaginatedData } from "@/lib/dataTypes";
import {
  createProxyWorkerSchema,
  type ProxyWorker,
} from "@/schema/proxyWorkerSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { InferType } from "yup";

type CreateValues = InferType<typeof createProxyWorkerSchema>;

const emptyForm: CreateValues = {
  displayName: "",
  phone: "",
  notes: "",
};

function invalidateProxyQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith("/api/proxy-workers");
    },
  });
}

export function ProxyWorkersTable() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 600);
    return () => clearTimeout(timer);
  }, [search]);

  const url = `/api/proxy-workers?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch.trim() ? `&search=${encodeURIComponent(debouncedSearch.trim())}` : ""
  }`;
  const query = useQuery<PaginatedData<ProxyWorker>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<ProxyWorker>>(url),
  });
  const form = useForm<CreateValues>({
    resolver: yupResolver(createProxyWorkerSchema),
    defaultValues: emptyForm,
  });
  const createWorker = useMutation({
    mutationFn: (values: CreateValues) =>
      requestJson<ProxyWorker>("/api/proxy-workers", {
        method: "POST",
        body: JSON.stringify({
          displayName: values.displayName,
          phone: values.phone || null,
          notes: values.notes || null,
        }),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Proxy worker added");
      setOpen(false);
      form.reset(emptyForm);
      await invalidateProxyQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
  const setStatus = useMutation({
    mutationFn: (worker: ProxyWorker) =>
      requestJson(`/api/proxy-workers/${worker.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: worker.status === "active" ? "inactive" : "active",
        }),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Proxy worker updated");
      await invalidateProxyQueries(queryClient);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const columns: ColumnDef<ProxyWorker>[] = [
    { accessorKey: "displayName", header: "Name" },
    {
      accessorKey: "phone",
      header: "Phone",
      cell: ({ row }) => row.original.phone ?? "—",
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.status === "active" ? (
          <Badge variant="success">Active</Badge>
        ) : (
          <Badge variant="outline">Inactive</Badge>
        ),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={setStatus.isPending}
          onClick={() => setStatus.mutate(row.original)}
        >
          {row.original.status === "active" ? "Deactivate" : "Activate"}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium">Proxy workers</h1>
          <p className="text-sm text-muted-foreground">
            External workers have no login. Assign them from a published schedule.
          </p>
        </div>
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus />
          Add proxy worker
        </Button>
      </div>
      <Input
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPagination((current) => ({ ...current, pageIndex: 1 }));
        }}
        placeholder="Search by name"
      />
      <DataTable
        columns={columns}
        data={
          query.data ?? {
            data: [],
            meta: { page: pagination.pageIndex, limit: pagination.pageSize, total: 0 },
          }
        }
        isPending={query.isPending}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
      {query.isError ? (
        <p className="text-sm text-destructive">{query.error.message}</p>
      ) : null}
      <Modal
        title="Add proxy worker"
        isOpen={open}
        isPending={createWorker.isPending}
        onClose={() => setOpen(false)}
      >
        <Form {...form}>
          <form onSubmit={form.handleSubmit((values) => createWorker.mutate(values))}>
            <FormFieldset disabled={createWorker.isPending}>
              <FormField
                control={form.control}
                name="displayName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes</FormLabel>
                    <FormControl>
                      <Textarea {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={createWorker.isPending}>
                  Save
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>
    </div>
  );
}
