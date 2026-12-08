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
import { admin } from "@/lib/auth-client";
import { formatDate } from "@/lib/date-format";
import { PaginatedData } from "@/lib/dataTypes";
import { signUpSchema } from "@/schema/authSchema";
import {
  updateMemberFormSchema,
  type UpdateMemberFormValues,
  type UpdateMemberInput,
} from "@/schema/memberSchema";
import type { PeoplePerson, PeopleRole } from "@/schema/peopleSchema";
import {
  updateProxyWorkerSchema,
  type UpdateProxyWorkerInput,
} from "@/schema/proxyWorkerSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import {
  Ban,
  Eye,
  MoreVertical,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Shield,
  Trash,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { InferType } from "yup";
import {
  invalidatePeopleQueries,
  peopleQueryPrefix,
  requestJson,
} from "./people-api";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const roleLabels: Record<PeopleRole, string> = {
  user: "Normal User",
  member: "Member",
  proxy_worker: "Proxy Worker",
  admin: "Admin",
};

function roleBadgeVariant(
  role: PeopleRole,
): "default" | "secondary" | "success" | "outline" {
  if (role === "admin") {
    return "success";
  }
  if (role === "member") {
    return "default";
  }
  if (role === "proxy_worker") {
    return "outline";
  }
  return "secondary";
}

function toOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

type EditMemberState = {
  person: PeoplePerson;
  values: UpdateMemberFormValues;
};

type EditProxyState = {
  person: PeoplePerson;
  values: InferType<typeof updateProxyWorkerSchema> & {
    displayName: string;
    phone: string;
    notes: string;
  };
};

export const UsersTable = () => {
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<PeopleRole | "">("");
  const [statusFilter, setStatusFilter] = useState<"active" | "banned" | "">("");

  const [addUserOpen, setAddUserOpen] = useState(false);
  const [rolePerson, setRolePerson] = useState<PeoplePerson | null>(null);
  const [nextRole, setNextRole] = useState<PeopleRole>("user");
  const [editMember, setEditMember] = useState<EditMemberState | null>(null);
  const [editProxy, setEditProxy] = useState<EditProxyState | null>(null);
  const [statusPerson, setStatusPerson] = useState<PeoplePerson | null>(null);
  const [banPerson, setBanPerson] = useState<PeoplePerson | null>(null);
  const [unbanPerson, setUnbanPerson] = useState<PeoplePerson | null>(null);
  const [deletePerson, setDeletePerson] = useState<PeoplePerson | null>(null);

  const addUserForm = useForm({
    resolver: yupResolver(signUpSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
  });

  const addUserMutation = useMutation({
    mutationFn: async (values: InferType<typeof signUpSchema>) => {
      const { error, data: created } = await admin.createUser({
        name: values.name,
        email: values.email,
        password: values.password,
        role: "user",
      });
      if (error) {
        throw new Error(error.message);
      }
      return created;
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("User created");
      setAddUserOpen(false);
      addUserForm.reset({ name: "", email: "", password: "" });
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPagination((current) => ({ ...current, pageIndex: 1 }));
    }, 600);
    return () => clearTimeout(timer);
  }, [search]);

  const url = `${peopleQueryPrefix}?page=${pagination.pageIndex}&limit=${pagination.pageSize}${
    debouncedSearch.trim()
      ? `&search=${encodeURIComponent(debouncedSearch.trim())}`
      : ""
  }${roleFilter ? `&role=${roleFilter}` : ""}${
    statusFilter ? `&status=${statusFilter}` : ""
  }`;

  const { isPending, isError, error, data } = useQuery<
    PaginatedData<PeoplePerson>
  >({
    queryKey: [url],
    queryFn: () => requestJson<PaginatedData<PeoplePerson>>(url),
  });

  const tableData: PaginatedData<PeoplePerson> = data ?? {
    data: [],
    meta: {
      page: pagination.pageIndex,
      limit: pagination.pageSize,
      total: 0,
    },
  };

  const banForm = useForm({
    defaultValues: { banReason: "" },
  });

  const editMemberForm = useForm<UpdateMemberFormValues>({
    resolver: yupResolver(updateMemberFormSchema),
    defaultValues: { name: "", phone: "", notes: "" },
  });

  const editProxyForm = useForm({
    resolver: yupResolver(updateProxyWorkerSchema),
    defaultValues: { displayName: "", phone: "", notes: "" },
  });

  useEffect(() => {
    if (!editMember) {
      return;
    }
    editMemberForm.reset(editMember.values);
  }, [editMember, editMemberForm]);

  useEffect(() => {
    if (!editProxy) {
      return;
    }
    editProxyForm.reset(editProxy.values);
  }, [editProxy, editProxyForm]);

  useEffect(() => {
    if (!rolePerson) {
      return;
    }
    setNextRole(rolePerson.role);
  }, [rolePerson]);

  const changeRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: PeopleRole }) =>
      requestJson<PeoplePerson>(`${peopleQueryPrefix}/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Role updated");
      setRolePerson(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: string;
      values: UpdateMemberInput;
    }) =>
      requestJson(`/api/members/${id}`, {
        method: "PUT",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Member updated");
      setEditMember(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const updateProxyMutation = useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: string;
      values: UpdateProxyWorkerInput;
    }) =>
      requestJson(`/api/proxy-workers/${id}`, {
        method: "PATCH",
        body: JSON.stringify(values),
      }),
    retry: 0,
    onSuccess: async () => {
      toast.success("Proxy worker updated");
      setEditProxy(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const profileStatusMutation = useMutation({
    mutationFn: async (person: PeoplePerson) => {
      if (person.memberProfileId && person.role === "member") {
        const next =
          person.memberStatus === "active" ? "inactive" : "active";
        return requestJson(`/api/members/${person.memberProfileId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: next }),
        });
      }

      if (person.proxyWorkerId) {
        const current =
          person.proxyStatus === "active" ? "active" : "inactive";
        const next = current === "active" ? "inactive" : "active";
        return requestJson(`/api/proxy-workers/${person.proxyWorkerId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: next }),
        });
      }

      throw new Error("No profile available to update");
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("Status updated");
      setStatusPerson(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const banMutation = useMutation({
    mutationFn: async ({
      userId,
      banReason,
    }: {
      userId: string;
      banReason: string;
    }) => {
      const { error } = await admin.banUser({ userId, banReason });
      if (error) {
        throw new Error(error.message);
      }
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("User banned");
      setBanPerson(null);
      banForm.reset();
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const unbanMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await admin.unbanUser({ userId });
      if (error) {
        throw new Error(error.message);
      }
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("User unbanned");
      setUnbanPerson(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error, data: result } = await admin.removeUser({ userId });
      if (error) {
        throw new Error(error.message);
      }
      return result;
    },
    retry: 0,
    onSuccess: async () => {
      toast.success("User deleted");
      setDeletePerson(null);
      await invalidatePeopleQueries(queryClient);
    },
    onError: (mutationError: Error) => {
      toast.error(mutationError.message);
    },
  });

  const columns: ColumnDef<PeoplePerson>[] = [
    {
      header: "Name",
      accessorKey: "name",
    },
    {
      header: "Email",
      accessorKey: "email",
      cell: ({ row }) => row.original.email || "—",
    },
    {
      header: "Phone",
      accessorKey: "phone",
      cell: ({ row }) => row.original.phone || "—",
    },
    {
      header: "Role",
      accessorKey: "role",
      cell: ({ row }) => (
        <Badge variant={roleBadgeVariant(row.original.role)}>
          {roleLabels[row.original.role]}
        </Badge>
      ),
    },
    {
      header: "Account Status",
      id: "accountStatus",
      cell: ({ row }) => {
        const person = row.original;
        if (!person.linked) {
          return person.proxyStatus === "active" ? (
            <Badge variant="success">Active</Badge>
          ) : (
            <Badge variant="secondary">Inactive</Badge>
          );
        }

        return person.accountStatus === "banned" ? (
          <Badge variant="destructive">Banned</Badge>
        ) : (
          <Badge variant="success">Active</Badge>
        );
      },
    },
    {
      header: "Created At",
      accessorKey: "createdAt",
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const person = row.original;
        const canChangeRole = person.linked && Boolean(person.userId);
        const canEditMember =
          Boolean(person.memberProfileId) && person.role === "member";
        const canEditProxy = Boolean(person.proxyWorkerId);
        const canToggleProfile =
          (person.role === "member" && Boolean(person.memberProfileId)) ||
          Boolean(person.proxyWorkerId);
        const profileActive =
          person.role === "member"
            ? person.memberStatus === "active"
            : person.proxyStatus === "active";

        return (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {person.linked && person.userId ? (
                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/users/${person.userId}`}>
                    <Eye />
                    <span>View</span>
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {person.memberProfileId ? (
                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/members/${person.memberProfileId}`}>
                    <Eye />
                    <span>View member</span>
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {canChangeRole ? (
                <DropdownMenuItem onClick={() => setRolePerson(person)}>
                  <Shield />
                  <span>Change Role</span>
                </DropdownMenuItem>
              ) : null}
              {canEditMember ? (
                <DropdownMenuItem
                  onClick={() =>
                    setEditMember({
                      person,
                      values: {
                        name: person.name,
                        phone: person.phone ?? "",
                        notes: "",
                      },
                    })
                  }
                >
                  <Pencil />
                  <span>Edit</span>
                </DropdownMenuItem>
              ) : null}
              {canEditProxy ? (
                <DropdownMenuItem
                  onClick={() =>
                    setEditProxy({
                      person,
                      values: {
                        displayName: person.name,
                        phone: person.phone ?? "",
                        notes: "",
                      },
                    })
                  }
                >
                  <Pencil />
                  <span>Edit proxy</span>
                </DropdownMenuItem>
              ) : null}
              {canToggleProfile ? (
                <DropdownMenuItem onClick={() => setStatusPerson(person)}>
                  {profileActive ? <PowerOff /> : <Power />}
                  <span>
                    {profileActive ? "Deactivate profile" : "Activate profile"}
                  </span>
                </DropdownMenuItem>
              ) : null}
              {person.linked && person.userId ? (
                person.accountStatus === "banned" ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setUnbanPerson(person)}
                  >
                    <Ban />
                    <span>Unban</span>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setBanPerson(person)}
                  >
                    <Ban />
                    <span>Ban</span>
                  </DropdownMenuItem>
                )
              ) : null}
              {person.linked && person.userId ? (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDeletePerson(person)}
                >
                  <Trash />
                  <span>Delete</span>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium">People Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Registered accounts and role assignments. New people sign up
            publicly; admins assign roles here.
          </p>
        </div>
        <Button type="button" onClick={() => setAddUserOpen(true)}>
          <Plus />
          <span>Add User</span>
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
          <Input
            type="search"
            placeholder="Search name, email..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full max-w-md"
          />
          <select
            className={selectClassName + " max-w-xs"}
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value as PeopleRole | "");
              setPagination((current) => ({ ...current, pageIndex: 1 }));
            }}
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            <option value="user">Normal User</option>
            <option value="member">Member</option>
            <option value="proxy_worker">Proxy Worker</option>
            <option value="admin">Admin</option>
          </select>
          <select
            className={selectClassName + " max-w-xs"}
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as "active" | "banned" | "");
              setPagination((current) => ({ ...current, pageIndex: 1 }));
            }}
            aria-label="Filter by account status"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="banned">Banned</option>
          </select>
        </div>

        {isError ? (
          <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load people"}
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
        isOpen={addUserOpen}
        onClose={() => {
          setAddUserOpen(false);
          addUserForm.reset({ name: "", email: "", password: "" });
        }}
        title="Add User"
        isPending={addUserMutation.isPending}
      >
        <Form {...addUserForm}>
          <form
            onSubmit={addUserForm.handleSubmit((values) => {
              addUserMutation.mutate(values);
            })}
          >
            <FormFieldset disabled={addUserMutation.isPending}>
              <p className="mb-4 text-sm text-muted-foreground">
                Creates a Normal User account. Assign Member, Proxy Worker, or
                Admin afterward with Change Role.
              </p>
              <FormField
                control={addUserForm.control}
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
                control={addUserForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="Email"
                        autoComplete="off"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={addUserForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder="Password"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setAddUserOpen(false);
                    addUserForm.reset({ name: "", email: "", password: "" });
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={addUserMutation.isPending}>
                  Add
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={rolePerson !== null}
        onClose={() => setRolePerson(null)}
        title="Change Role"
        isPending={changeRoleMutation.isPending}
      >
        <p className="mb-4 text-sm text-muted-foreground">
          Change role for {rolePerson?.name ?? "this person"}. Profiles are
          created or deactivated as needed; history is kept.
        </p>
        <select
          className={selectClassName}
          value={nextRole}
          onChange={(event) => setNextRole(event.target.value as PeopleRole)}
          disabled={changeRoleMutation.isPending}
          aria-label="New role"
        >
          <option value="user">Normal User</option>
          <option value="member">Member</option>
          <option value="proxy_worker">Proxy Worker</option>
          <option value="admin">Admin</option>
        </select>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setRolePerson(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            isLoading={changeRoleMutation.isPending}
            disabled={!rolePerson?.userId || nextRole === rolePerson?.role}
            onClick={() => {
              if (!rolePerson?.userId) {
                return;
              }
              changeRoleMutation.mutate({
                userId: rolePerson.userId,
                role: nextRole,
              });
            }}
          >
            Save role
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={editMember !== null}
        onClose={() => setEditMember(null)}
        title="Edit member"
        isPending={updateMemberMutation.isPending}
      >
        <Form {...editMemberForm}>
          <form
            onSubmit={editMemberForm.handleSubmit((values) => {
              if (!editMember?.person.memberProfileId) {
                return;
              }
              updateMemberMutation.mutate({
                id: editMember.person.memberProfileId,
                values: {
                  name: values.name,
                  phone: toOptionalText(values.phone),
                  notes: toOptionalText(values.notes),
                },
              });
            })}
          >
            <FormFieldset disabled={updateMemberMutation.isPending}>
              {editMember ? (
                <p className="text-sm text-muted-foreground">
                  {editMember.person.email}
                </p>
              ) : null}
              <FormField
                control={editMemberForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={editMemberForm.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={editMemberForm.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes</FormLabel>
                    <FormControl>
                      <Textarea {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditMember(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={updateMemberMutation.isPending}
                >
                  Save
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={editProxy !== null}
        onClose={() => setEditProxy(null)}
        title="Edit proxy worker"
        isPending={updateProxyMutation.isPending}
      >
        <Form {...editProxyForm}>
          <form
            onSubmit={editProxyForm.handleSubmit((values) => {
              if (!editProxy?.person.proxyWorkerId) {
                return;
              }
              updateProxyMutation.mutate({
                id: editProxy.person.proxyWorkerId,
                values: {
                  displayName: values.displayName,
                  phone: values.phone ? values.phone : null,
                  notes: values.notes ? values.notes : null,
                },
              });
            })}
          >
            <FormFieldset disabled={updateProxyMutation.isPending}>
              <FormField
                control={editProxyForm.control}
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
                control={editProxyForm.control}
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
                control={editProxyForm.control}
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
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditProxy(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" isLoading={updateProxyMutation.isPending}>
                  Save
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={statusPerson !== null}
        onClose={() => setStatusPerson(null)}
        title="Update profile status"
        isPending={profileStatusMutation.isPending}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Toggle active status for{" "}
          {statusPerson?.name ?? "this profile"} without deleting history.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStatusPerson(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            isLoading={profileStatusMutation.isPending}
            onClick={() => {
              if (!statusPerson) {
                return;
              }
              profileStatusMutation.mutate(statusPerson);
            }}
          >
            Confirm
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={banPerson !== null}
        onClose={() => {
          setBanPerson(null);
          banForm.reset();
        }}
        title="Ban User"
        isPending={banMutation.isPending}
      >
        <Form {...banForm}>
          <form
            onSubmit={banForm.handleSubmit((values) => {
              if (!banPerson?.userId) {
                return;
              }
              banMutation.mutate({
                userId: banPerson.userId,
                banReason: values.banReason,
              });
            })}
          >
            <FormFieldset disabled={banMutation.isPending}>
              <p className="mb-5 text-muted-foreground">
                This prevents the user from logging in.
              </p>
              <FormField
                control={banForm.control}
                name="banReason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ban Reason</FormLabel>
                    <FormControl>
                      <Textarea placeholder="Enter ban reason" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setBanPerson(null);
                    banForm.reset();
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  isLoading={banMutation.isPending}
                >
                  Continue
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      <Modal
        isOpen={unbanPerson !== null}
        onClose={() => setUnbanPerson(null)}
        title="Unban User"
        isPending={unbanMutation.isPending}
      >
        <p className="mb-5 text-sm text-muted-foreground">
          Allow {unbanPerson?.name ?? "this user"} to sign in again.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setUnbanPerson(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            isLoading={unbanMutation.isPending}
            onClick={() => {
              if (!unbanPerson?.userId) {
                return;
              }
              unbanMutation.mutate(unbanPerson.userId);
            }}
          >
            Continue
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={deletePerson !== null}
        onClose={() => setDeletePerson(null)}
        title="Delete User"
        isPending={deleteMutation.isPending}
      >
        <p className="text-sm text-muted-foreground">
          This permanently deletes the login for{" "}
          {deletePerson?.name ?? "this user"}. Prefer role demotion or ban when
          history must be kept.
        </p>
        <div className="flex justify-end gap-3 py-5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDeletePerson(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            isLoading={deleteMutation.isPending}
            onClick={() => {
              if (!deletePerson?.userId) {
                return;
              }
              deleteMutation.mutate(deletePerson.userId);
            }}
          >
            Continue
          </Button>
        </div>
      </Modal>
    </>
  );
};
