export type PostAuthPath = "/profile" | "/member" | "/dashboard";

export function homePathForRole(
  role: string | null | undefined,
): PostAuthPath {
  if (role === "admin") {
    return "/dashboard";
  }

  if (role === "member") {
    return "/member";
  }

  return "/profile";
}
