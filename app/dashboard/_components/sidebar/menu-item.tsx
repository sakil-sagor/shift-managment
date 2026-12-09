import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { memo } from "react";

type MenuItemProps = {
  icon: React.ReactNode;
  title: string;
  url: string;
  matchPrefix?: boolean;
};

function isActivePath(
  pathName: string,
  url: string,
  matchPrefix?: boolean,
): boolean {
  if (pathName === url) {
    return true;
  }

  if (!matchPrefix || url === "/") {
    return false;
  }

  // Highlight My Schedule for week detail routes under /member/weeks
  if (url === "/member/my-schedule") {
    return (
      pathName.startsWith("/member/my-schedule") ||
      pathName.startsWith("/member/weeks")
    );
  }

  return pathName.startsWith(`${url}/`);
}

const MenuItem = ({ icon, title, url, matchPrefix }: MenuItemProps) => {
  const pathName = usePathname();
  const active = isActivePath(pathName, url, matchPrefix);

  return (
    <Link
      href={url}
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-2 transition-colors focus-visible:outline-hidden",
        {
          "bg-primary text-primary-foreground": active,
          "text-secondary-foreground/70 hover:bg-secondary focus-visible:bg-secondary":
            !active,
        },
      )}
    >
      {icon}
      <span>{title}</span>
    </Link>
  );
};

export default memo(MenuItem);
