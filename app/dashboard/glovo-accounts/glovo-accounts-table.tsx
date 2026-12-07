"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { formatDate, formatDateTime } from "@/lib/date-format";
import { PaginatedData } from "@/lib/dataTypes";
import {
  createGlovoAccountFormSchema,
  updateGlovoAccountFormSchema,
  type CreateGlovoAccountInput,
  type GlovoAccount,
  type GlovoAccountFormValues,
  type UpdateGlovoAccountInput,
} from "@/schema/glovoAccountSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { MoreVertical, Pencil, Plus, Power, PowerOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

const accountsQueryPrefix = "/api/glovo-accounts";

const emptyAccountForm: GlovoAccountFormValues = {
  label: "",
  loginUsername: "",
  externalCourierId: "",
  notes: "",
  password: "",
};

function readErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    if ("message" in body && typeof body.message === "string") {
      return body.message;
    }

    if (
      "validationError" in body &&
      body.validationError &&
      typeof body.validationError === "object" &&
      "message" in body.validationError &&
      typeof body.validationError.message === "string"
    ) {
      return body.validationError.message;
    }
  }

  return `Request failed (${status})`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(readErrorMessage(body, response.status));
  }

  return body as T;
}

function invalidateAccountQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(accountsQueryPrefix);
    },
  });
}

function toOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export const GlovoAccountsTable = () => {
  const [createOpen, setCreateOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<GlovoAccount | null>(null);
  const [statusAccount, setStatusAccount] = useState<GlovoAccount | null>(null);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const queryClient = useQueryClient();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 600);

    return () => clearTimeout(timer);
  }, [search]);

  const url = `${accountsQueryPrefix}?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch.trim()
      ? `&search=${encodeURIComponent(debouncedSearch.trim())}`
      : ""
  }`;

  const { isPending, isError, error, data } = useQuery<PaginatedData<GlovoAccount>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<GlovoAccount>>(url),
  });

  const tableData: PaginatedData<GlovoAccount> = data ?? {
    data: [],
    meta: {
      page: pagination.pageIndex,
      limit: pagination.pageSize,
      total: 0,
    },
  };

  const createForm = useForm<GlovoAccountFormValues>({
    resolver: yupResolver(createGlovoAccountFormSchema),
    defaultValues: emptyAccountForm,
  });

  const editForm = useForm<GlovoAccountFormValues>({
    resolver: yupResolver(updateGlovoAccountFormSchema),
    defaultValues: emptyAccountForm,
  });

  useEffect(() => {
    if (!editAccount) {
      return;
    }

    editForm.reset({
      label: editAccount.label,
      loginUsername: editAccount.loginUsername ?? "",
      externalCourierId: editAccount.externalCourierId ?? "",
      notes: editAccount.notes ?? "",
      password: "",
    });
  }, [editAccount, editForm]);

  const createMutation = useMutation({
    mutationFn: (values: CreateGlovoAccountInput) =>
      requestJson<GlovoAccount>(accountsQueryPrefix, {
        method: "POST",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Glovo account created");
      setCreateOpen(false);
      createForm.reset(emptyAccountForm);
      await invalidateAccountQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: string;
      values: UpdateGlovoAccountInput;
    }) =>
      requestJson<GlovoAccount>(`${accountsQueryPrefix}/${id}`, {
        method: "PUT",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Glovo account updated");
      setEditAccount(null);
      editForm.reset(emptyAccountForm);
      await invalidateAccountQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: GlovoAccount["status"];
    }) =>
      requestJson<GlovoAccount>(`${accountsQueryPrefix}/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    retry: 0,
    onSuccess: async (_account, variables) => {
      toast.success(
        variables.status === "active"
          ? "Glovo account activated"
          : "Glovo account deactivated",
      );
      setStatusAccount(null);
      await invalidateAccountQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const columns: ColumnDef<GlovoAccount>[] = [
    {
      header: "Account label",
      accessorKey: "label",
    },
    {
      header: "External courier ID",
      accessorKey: "externalCourierId",
      cell: ({ row }) => row.original.externalCourierId || "—",
    },
    {
      header: "Login username",
      accessorKey: "loginUsername",
      cell: ({ row }) => row.original.loginUsername || "—",
    },
    {
      header: "Status",
      accessorKey: "status",
      cell: ({ row }) =>
        row.original.status === "active" ? (
          <Badge variant="success">Active</Badge>
        ) : (
          <Badge variant="secondary">Inactive</Badge>
        ),
    },
    {
      header: "Credential updated",
      accessorKey: "credentialUpdatedAt",
      cell: ({ row }) => formatDateTime(row.original.credentialUpdatedAt),
    },
    {
      header: "Created",
      accessorKey: "createdAt",
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const account = row.original;
        const nextStatus = account.status === "active" ? "inactive" : "active";

        return (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onClick={() => setEditAccount(account)}>
                <Pencil />
                <span>Edit</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setStatusAccount(account)}>
                {nextStatus === "active" ? <Power /> : <PowerOff />}
                <span>{nextStatus === "active" ? "Activate" : "Deactivate"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(event.target.value);
    setPagination({ pageIndex: 1, pageSize: pagination.pageSize });
  };

  const handleCreate = (values: GlovoAccountFormValues) => {
    createMutation.mutate({
      label: values.label,
      loginUsername: values.loginUsername,
      password: values.password,
      externalCourierId: toOptionalText(values.externalCourierId),
      notes: toOptionalText(values.notes),
    });
  };

  const handleEdit = (values: GlovoAccountFormValues) => {
    if (!editAccount) {
      return;
    }

    const payload: UpdateGlovoAccountInput = {
      label: values.label,
      loginUsername: values.loginUsername,
      externalCourierId: toOptionalText(values.externalCourierId),
      notes: toOptionalText(values.notes),
    };

    if (values.password.length > 0) {
      payload.password = values.password;
    }

    updateMutation.mutate({ id: editAccount.id, values: payload });
  };

  const nextStatus: GlovoAccount["status"] | null = statusAccount
    ? statusAccount.status === "active"
      ? "inactive"
      : "active"
    : null;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium">Glovo accounts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Company courier accounts. Passwords are stored encrypted and are
            not shown here.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus />
          <span>Add account</span>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <Input
            type="search"
            placeholder="Search label, courier ID, username..."
            value={search}
            onChange={handleSearchChange}
            className="w-full max-w-md"
          />
        </div>

        {isError ? (
          <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error
              ? error.message
              : "Could not load Glovo accounts"}
          </p>
        ) : null}

        <DataTable
          data={tableData}
          columns={columns}
          isPending={isPending}
          pagination={pagination}
          onPaginationChange={setPagination}
        />
      </div>

      <Modal
        isOpen={createOpen}
        onClose={() => {
          setCreateOpen(false);
          createForm.reset(emptyAccountForm);
        }}
        title="Add Glovo account"
        isPending={createMutation.isPending}
      >
        <Form {...createForm}>
          <form onSubmit={createForm.handleSubmit(handleCreate)}>
            <FormFieldset disabled={createMutation.isPending}>
              <AccountFields form={createForm} passwordRequired />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setCreateOpen(false);
                    createForm.reset(emptyAccountForm);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={createMutation.isPending}>
                  Create
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={editAccount !== null}
        onClose={() => {
          setEditAccount(null);
          editForm.reset(emptyAccountForm);
        }}
        title="Edit Glovo account"
        isPending={updateMutation.isPending}
      >
        <Form {...editForm}>
          <form onSubmit={editForm.handleSubmit(handleEdit)}>
            <FormFieldset disabled={updateMutation.isPending}>
              <AccountFields form={editForm} passwordRequired={false} />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditAccount(null);
                    editForm.reset(emptyAccountForm);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={updateMutation.isPending}>
                  Save
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={statusAccount !== null}
        onClose={() => setStatusAccount(null)}
        title={
          nextStatus === "active" ? "Activate account" : "Deactivate account"
        }
        isPending={statusMutation.isPending}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          {nextStatus === "active"
            ? `Activate ${statusAccount?.label ?? "this account"}?`
            : `Deactivate ${statusAccount?.label ?? "this account"}? It stays in the list and can be activated again.`}
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStatusAccount(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={nextStatus === "inactive" ? "destructive" : "default"}
            isLoading={statusMutation.isPending}
            onClick={() => {
              if (!statusAccount || !nextStatus) {
                return;
              }

              statusMutation.mutate({
                id: statusAccount.id,
                status: nextStatus,
              });
            }}
          >
            {nextStatus === "active" ? "Activate" : "Deactivate"}
          </Button>
        </div>
      </Modal>
    </>
  );
};

function AccountFields({
  form,
  passwordRequired,
}: {
  form: ReturnType<typeof useForm<GlovoAccountFormValues>>;
  passwordRequired: boolean;
}) {
  return (
    <>
      <FormField
        control={form.control}
        name="label"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Account label</FormLabel>
            <FormControl>
              <Input placeholder="Morning bike 1" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="externalCourierId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>External courier ID</FormLabel>
            <FormControl>
              <Input placeholder="Optional" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="loginUsername"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Login username</FormLabel>
            <FormControl>
              <Input autoComplete="username" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="password"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {passwordRequired ? "Password" : "New password"}
            </FormLabel>
            <FormControl>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder={
                  passwordRequired
                    ? "Password"
                    : "Leave blank to keep the current password"
                }
                {...field}
              />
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
              <Textarea placeholder="Optional" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
