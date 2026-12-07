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
import { formatDate } from "@/lib/date-format";
import { PaginatedData } from "@/lib/dataTypes";
import {
  createMemberFormSchema,
  updateMemberFormSchema,
  type CreateMemberFormValues,
  type CreateMemberInput,
  type Member,
  type UpdateMemberFormValues,
  type UpdateMemberInput,
} from "@/schema/memberSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { Eye, MoreVertical, Pencil, Plus, Power, PowerOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { membersQueryPrefix, requestJson } from "./members-api";

const emptyCreateForm: CreateMemberFormValues = {
  name: "",
  email: "",
  password: "",
  phone: "",
  notes: "",
};

const emptyEditForm: UpdateMemberFormValues = {
  name: "",
  phone: "",
  notes: "",
};

function invalidateMemberQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.startsWith(membersQueryPrefix);
    },
  });
}

function toOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export const MembersTable = () => {
  const [createOpen, setCreateOpen] = useState(false);
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [statusMember, setStatusMember] = useState<Member | null>(null);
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

  const url = `${membersQueryPrefix}?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch.trim()
      ? `&search=${encodeURIComponent(debouncedSearch.trim())}`
      : ""
  }`;

  const { isPending, isError, error, data } = useQuery<PaginatedData<Member>>({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<Member>>(url),
  });

  const tableData: PaginatedData<Member> = data ?? {
    data: [],
    meta: {
      page: pagination.pageIndex,
      limit: pagination.pageSize,
      total: 0,
    },
  };

  const createForm = useForm<CreateMemberFormValues>({
    resolver: yupResolver(createMemberFormSchema),
    defaultValues: emptyCreateForm,
  });

  const editForm = useForm<UpdateMemberFormValues>({
    resolver: yupResolver(updateMemberFormSchema),
    defaultValues: emptyEditForm,
  });

  useEffect(() => {
    if (!editMember) {
      return;
    }

    editForm.reset({
      name: editMember.name,
      phone: editMember.phone ?? "",
      notes: editMember.notes ?? "",
    });
  }, [editMember, editForm]);

  const createMutation = useMutation({
    mutationFn: (values: CreateMemberInput) =>
      requestJson<Member>(membersQueryPrefix, {
        method: "POST",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Member created");
      setCreateOpen(false);
      createForm.reset(emptyCreateForm);
      await invalidateMemberQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: UpdateMemberInput }) =>
      requestJson<Member>(`${membersQueryPrefix}/${id}`, {
        method: "PUT",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Member updated");
      setEditMember(null);
      editForm.reset(emptyEditForm);
      await invalidateMemberQueries(queryClient);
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
      status: Member["status"];
    }) =>
      requestJson<Member>(`${membersQueryPrefix}/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    retry: 0,
    onSuccess: async (_member, variables) => {
      toast.success(
        variables.status === "active" ? "Member activated" : "Member deactivated",
      );
      setStatusMember(null);
      await invalidateMemberQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const columns: ColumnDef<Member>[] = [
    {
      header: "Name",
      accessorKey: "name",
    },
    {
      header: "Email",
      accessorKey: "email",
    },
    {
      header: "Phone",
      accessorKey: "phone",
      cell: ({ row }) => row.original.phone || "—",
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
      header: "Joined",
      accessorKey: "createdAt",
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const member = row.original;
        const nextStatus = member.status === "active" ? "inactive" : "active";

        return (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem asChild>
                <Link href={`/dashboard/members/${member.id}`}>
                  <Eye />
                  <span>View</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setEditMember(member)}>
                <Pencil />
                <span>Edit</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setStatusMember(member)}>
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

  const handleCreate = (values: CreateMemberFormValues) => {
    createMutation.mutate({
      name: values.name,
      email: values.email,
      password: values.password,
      phone: toOptionalText(values.phone),
      notes: toOptionalText(values.notes),
    });
  };

  const handleEdit = (values: UpdateMemberFormValues) => {
    if (!editMember) {
      return;
    }

    updateMutation.mutate({
      id: editMember.id,
      values: {
        name: values.name,
        phone: toOptionalText(values.phone),
        notes: toOptionalText(values.notes),
      },
    });
  };

  const nextStatus: Member["status"] | null = statusMember
    ? statusMember.status === "active"
      ? "inactive"
      : "active"
    : null;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium">Members</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Rider logins and their member profiles.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus />
          <span>Add member</span>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <Input
            type="search"
            placeholder="Search name, email, phone..."
            value={search}
            onChange={handleSearchChange}
            className="w-full max-w-md"
          />
        </div>

        {isError ? (
          <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load members"}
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
          createForm.reset(emptyCreateForm);
        }}
        title="Add member"
        isPending={createMutation.isPending}
      >
        <Form {...createForm}>
          <form onSubmit={createForm.handleSubmit(handleCreate)}>
            <FormFieldset disabled={createMutation.isPending}>
              <CreateMemberFields form={createForm} />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setCreateOpen(false);
                    createForm.reset(emptyCreateForm);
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
        isOpen={editMember !== null}
        onClose={() => {
          setEditMember(null);
          editForm.reset(emptyEditForm);
        }}
        title="Edit member"
        isPending={updateMutation.isPending}
      >
        <Form {...editForm}>
          <form onSubmit={editForm.handleSubmit(handleEdit)}>
            <FormFieldset disabled={updateMutation.isPending}>
              {editMember ? (
                <p className="text-sm text-muted-foreground">{editMember.email}</p>
              ) : null}
              <EditMemberFields form={editForm} />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setEditMember(null);
                    editForm.reset(emptyEditForm);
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
        isOpen={statusMember !== null}
        onClose={() => setStatusMember(null)}
        title={nextStatus === "active" ? "Activate member" : "Deactivate member"}
        isPending={statusMutation.isPending}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          {nextStatus === "active"
            ? `Activate ${statusMember?.name ?? "this member"}?`
            : `Deactivate ${statusMember?.name ?? "this member"}? The login stays active. This only changes the member profile status.`}
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStatusMember(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={nextStatus === "inactive" ? "destructive" : "default"}
            isLoading={statusMutation.isPending}
            onClick={() => {
              if (!statusMember || !nextStatus) {
                return;
              }

              statusMutation.mutate({
                id: statusMember.id,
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

function CreateMemberFields({
  form,
}: {
  form: ReturnType<typeof useForm<CreateMemberFormValues>>;
}) {
  return (
    <>
      <FormField
        control={form.control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Name</FormLabel>
            <FormControl>
              <Input placeholder="Name" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="email"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Email</FormLabel>
            <FormControl>
              <Input type="email" autoComplete="off" {...field} />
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
            <FormLabel>Password</FormLabel>
            <FormControl>
              <Input type="password" autoComplete="new-password" {...field} />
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
              <Input placeholder="Optional" {...field} />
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

function EditMemberFields({
  form,
}: {
  form: ReturnType<typeof useForm<UpdateMemberFormValues>>;
}) {
  return (
    <>
      <FormField
        control={form.control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Name</FormLabel>
            <FormControl>
              <Input placeholder="Name" {...field} />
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
              <Input placeholder="Optional" {...field} />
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
