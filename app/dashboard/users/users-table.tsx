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
import { signUpSchema } from "@/schema/authSchema";
import { PaginatedData } from "@/lib/dataTypes";
import { User } from "@/schema/userSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import { Ban, Eye, MoreVertical, Plus, Trash } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { InferType } from "yup";

export const UsersTable = () => {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [banModalOpen, setBanModalOpen] = useState(false);
  const [unbanModalOpen, setUnbanModalOpen] = useState(false);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [userId, setUserId] = useState<string | undefined>("");
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 1,
    pageSize: 10,
  });
  // debounce search
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 600);

    return () => clearTimeout(timer);
  }, [search]);

  const queryClient = useQueryClient();

  // Get users data
  const url = `/api/users?page=${pagination.pageIndex}&limit=${pagination.pageSize}${debouncedSearch.trim() ? `&search=${encodeURIComponent(debouncedSearch.trim())}` : ""}`;
  const { isPending: isValidating, data } = useQuery<PaginatedData<User>>({
    queryKey: [url],
  });
  const tableData: PaginatedData<User> = data ?? {
    data: [],
    meta: {
      page: pagination.pageIndex,
      limit: pagination.pageSize,
      total: 0,
    },
  };

  // Add User Form
  const addUserForm = useForm({
    resolver: yupResolver(signUpSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
  });

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPagination({
      pageIndex: 1,
      pageSize: 10,
    });
  };

  // Add User Mutation
  const addUserMutation = useMutation({
    mutationFn: async (values: InferType<typeof signUpSchema>) => {
      const { error, data } = await admin.createUser({
        name: values.name,
        email: values.email,
        password: values.password,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => {
      toast.success("User added successfully");
      setAddUserModalOpen(false);
      addUserForm.reset();
      queryClient.invalidateQueries({ queryKey: [url] });
    },
    onError: (error: Error) => {
      toast.error(error.message);
      setAddUserModalOpen(false);
      addUserForm.reset();
    },
  });

  // Handle Add User
  const handleAddUser = (values: InferType<typeof signUpSchema>) => {
    addUserMutation.mutate(values);
  };

  // Ban Form
  const banForm = useForm({
    defaultValues: {
      banReason: "",
    },
  });

  // Ban User Mutation with Optimistic Update
  const banUserMutation = useMutation({
    mutationFn: async ({
      userId,
      banReason,
    }: {
      userId: string | undefined;
      banReason: string;
    }) => {
      const { error } = await admin.banUser({ userId, banReason });
      if (error) throw new Error(error.message);
    },
    onMutate: async ({ userId }) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [url] });

      // Snapshot previous value
      const previousData = queryClient.getQueryData([url]);

      // Optimistically update to the new value
      queryClient.setQueryData([url], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map((user: User) =>
            user.id === userId ? { ...user, banned: true } : user,
          ),
        };
      });

      return { previousData };
    },
    onSuccess: () => {
      toast.success("User banned successfully");
      setBanModalOpen(false);
      banForm.reset();
    },
    onError: (error: Error, variables, context) => {
      // Rollback on error
      if (context?.previousData) {
        queryClient.setQueryData([url], context.previousData);
      }
      toast.error(error.message);
      setBanModalOpen(false);
      banForm.reset();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [url] });
    },
  });

  // Handle User Ban
  const handleBanUser = () => {
    banUserMutation.mutate({
      userId,
      banReason: banForm.getValues("banReason"),
    });
  };

  // Unban Form
  const unbanForm = useForm();

  // Unban User Mutation with Optimistic Update
  const unbanUserMutation = useMutation({
    mutationFn: async (userId: string | undefined) => {
      const { error } = await admin.unbanUser({ userId });
      if (error) throw new Error(error.message);
    },
    onMutate: async (userId) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [url] });

      // Snapshot previous value
      const previousData = queryClient.getQueryData([url]);

      // Optimistically update to the new value
      queryClient.setQueryData([url], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map((user: User) =>
            user.id === userId ? { ...user, banned: false } : user,
          ),
        };
      });

      return { previousData };
    },
    onSuccess: () => {
      toast.success("User unbanned");
      setUnbanModalOpen(false);
    },
    onError: (error: Error, variables, context) => {
      // Rollback on error
      if (context?.previousData) {
        queryClient.setQueryData([url], context.previousData);
      }
      toast.error(error.message);
      setUnbanModalOpen(false);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [url] });
    },
  });

  const handleUnbanUser = () => {
    unbanUserMutation.mutate(userId);
  };

  // Delete Form
  const deleteForm = useForm();

  // Delete User Mutation with Optimistic Update
  const deleteUserMutation = useMutation({
    mutationFn: async (userId: string | undefined) => {
      const { error, data } = await admin.removeUser({ userId });
      if (error) throw new Error(error.message);
      return data;
    },
    onMutate: async (userId) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [url] });

      // Snapshot previous value
      const previousData = queryClient.getQueryData([url]);

      // Optimistically remove user from list
      queryClient.setQueryData([url], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.filter((user: User) => user.id !== userId),
          totalPages: old.totalPages,
          currentPage: old.currentPage,
        };
      });

      return { previousData };
    },
    onSuccess: (data) => {
      if (data?.success) {
        toast.success("User deleted successfully");
      }
      setDeleteModalOpen(false);
    },
    onError: (error: Error, variables, context) => {
      // Rollback on error
      if (context?.previousData) {
        queryClient.setQueryData([url], context.previousData);
      }
      toast.error(error.message);
      setDeleteModalOpen(false);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [url] });
    },
  });

  // Handle User Deletion
  const handleDeleteUser = () => {
    deleteUserMutation.mutate(userId);
  };

  // Table columns
  const columns: ColumnDef<User>[] = [
    {
      header: "Name",
      accessorKey: "name",
    },
    {
      header: "Email",
      accessorKey: "email",
    },
    // {
    //   header: () => (
    //     <div className="flex items-center justify-center">Email Verified</div>
    //   ),
    //   accessorKey: "emailVerified",
    //   cell: ({ row }) => {
    //     return (
    //       <div className="text-center">
    //         {row.original.emailVerified ? (
    //           <Badge variant="success" size="icon">
    //             <Check className="size-4" />
    //           </Badge>
    //         ) : (
    //           <Badge variant="destructive" size="icon">
    //             <X className="size-4" />
    //           </Badge>
    //         )}
    //       </div>
    //     );
    //   },
    // },
    {
      header: "Role",
      accessorKey: "role",
      cell: ({ row }) => {
        return row.original.role === "admin" ? (
          <Badge variant="success">Admin</Badge>
        ) : (
          <Badge variant="secondary">User</Badge>
        );
      },
    },
    {
      header: "Banned",
      accessorKey: "banned",
      cell: ({ row }) => {
        return row.original.banned ? (
          <Badge variant="destructive">Banned</Badge>
        ) : (
          <Badge variant="secondary">Not Banned</Badge>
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
        const { id, banned } = row.original;

        return (
          <>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger>
                <MoreVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/users/${id}`}>
                    <Eye />
                    <span>View</span>
                  </Link>
                </DropdownMenuItem>
                {/* <DropdownMenuItem>
                  <Pencil />
                  <span>Edit</span>
                </DropdownMenuItem> */}
                {banned ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setUserId(id);
                      setUnbanModalOpen(true);
                    }}
                  >
                    <Ban />
                    <span>Unban</span>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setUserId(id);
                      setBanModalOpen(true);
                    }}
                  >
                    <Ban />
                    <span>Ban</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setUserId(id);
                    setDeleteModalOpen(true);
                  }}
                >
                  <Trash />
                  <span>Delete</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        );
      },
    },
  ];

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium">Users</h1>
        <Button onClick={() => setAddUserModalOpen(true)}>
          <Plus />
          <span>Add User</span>
        </Button>
      </div>
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-center justify-between gap-4 pb-6">
          <Input
            type="search"
            placeholder="Search name, email..."
            value={search}
            onChange={handleSearchChange}
            className="max-w-xs"
          />
        </div>
        <DataTable
          data={tableData}
          columns={columns}
          isPending={isValidating}
          pagination={pagination}
          onPaginationChange={setPagination}
        />
      </div>

      {/* User Creation Modal */}
      <Modal
        isOpen={addUserModalOpen}
        onClose={() => setAddUserModalOpen(false)}
        title="Add User"
        isPending={addUserMutation.isPending}
      >
        <Form {...addUserForm}>
          <form onSubmit={addUserForm.handleSubmit(handleAddUser)}>
            <FormFieldset disabled={addUserMutation.isPending}>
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
                      <Input placeholder="Email" {...field} />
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
                      <Input placeholder="Password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  onClick={() => {
                    setAddUserModalOpen(false);
                    addUserForm.reset();
                  }}
                  variant="secondary"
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

      {/* Ban User Modal */}
      <Modal
        isOpen={banModalOpen}
        onClose={() => setBanModalOpen(false)}
        title="Ban User"
        isPending={banUserMutation.isPending}
      >
        <Form {...banForm}>
          <form onSubmit={banForm.handleSubmit(handleBanUser)}>
            <FormFieldset disabled={banUserMutation.isPending}>
              <p className="mb-5 text-muted-foreground">
                This will prevent the user from logging in and using the
                application.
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
                  onClick={() => {
                    setBanModalOpen(false);
                    banForm.reset();
                  }}
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  isLoading={banUserMutation.isPending}
                >
                  Continue
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      {/* Unban User Modal */}
      <Modal
        isOpen={unbanModalOpen}
        onClose={() => setUnbanModalOpen(false)}
        title="Unban User"
        isPending={unbanUserMutation.isPending}
      >
        <Form {...unbanForm}>
          <form onSubmit={unbanForm.handleSubmit(handleUnbanUser)}>
            <FormFieldset disabled={unbanUserMutation.isPending}>
              <p className="mb-5 text-muted-foreground">
                This will allow the user to log in and use the application
                again.
              </p>
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  onClick={() => setUnbanModalOpen(false)}
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  isLoading={unbanUserMutation.isPending}
                >
                  Continue
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>

      {/* Delete User Modal */}
      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Delete User"
        isPending={deleteUserMutation.isPending}
      >
        <Form {...deleteForm}>
          <form onSubmit={deleteForm.handleSubmit(handleDeleteUser)}>
            <FormFieldset disabled={deleteUserMutation.isPending}>
              <p className="text-muted-foreground">
                This action cannot be undone. This will permanently delete the
                user and remove associated data.
              </p>
              <div className="flex justify-end gap-3 py-5">
                <Button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  variant="secondary"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  isLoading={deleteUserMutation.isPending}
                >
                  Continue
                </Button>
              </div>
            </FormFieldset>
          </form>
        </Form>
      </Modal>
    </>
  );
};
