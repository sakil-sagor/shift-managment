"use client";

import Topbar from "@/app/(main)/_components/navbar/Topbar";
import type { auth } from "@/lib/auth";
import { signOut } from "@/lib/auth-client";
import { handleSmoothScroll } from "@/lib/smoothScroll";
import { useProgress } from "@bprogress/next";
import { Menu, Phone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type Session = typeof auth.$Infer.Session;

const Navbar = ({ session }: { session: Session }) => {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const { start, stop } = useProgress();
  const router = useRouter();
  // Navigation Links
  const menuList = [
    {
      title: "",
      url: "#home",
    },
    // {
    //   title: "Services",
    //   url: "#services",
    // },

    // {
    //   title: "About Driver",
    //   url: "#about-driver",
    // },
    // {
    //   title: "Pricing",
    //   url: "#pricing",
    // },
    // {
    //   title: "FAQ",
    //   url: "#faq",
    // },
  ];
  const handleSignoutMobile = async () => {
    await signOut({
      fetchOptions: {
        onRequest: () => {
          start();
        },
        onSuccess: () => {
          router.refresh();
          stop();
        },
        onError: (ctx) => {
          toast.error(ctx.error.message);
          stop();
        },
      },
    });
  };

  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
  };

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    // Check if we're on the home page and it's a hash link
    if (pathname === "/" && href.startsWith("#")) {
      e.preventDefault();
      handleSmoothScroll(href);
      closeMobileMenu(); // Close mobile menu if open
    }
  };

  // Handle scroll effect for navbar transparency
  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.scrollY;
      setIsScrolled(scrollTop > 50); // Change navbar style after 50px scroll
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <nav className="sticky top-0 z-20 transition-all duration-300">
      <Topbar />
      <div
        className={` ${
          isScrolled
            ? "bg-black/80 backdrop-blur-sm"
            : "bg-black/90 backdrop-blur-sm"
        }`}
      >
        <div className="container mx-auto px-4 py-2 md:py-4">
          <div className="flex items-center justify-between">
            {/* Logo */}
            <Link href="/" className="flex items-center space-x-3">
              <div className="flex items-center justify-center rounded">
                <Image
                  src="/logo.svg"
                  alt="logo"
                  width={40}
                  height={40}
                  className="w-14"
                />
              </div>
              <span className="text-xl font-semibold text-white">
                CarRide 
              </span>
            </Link>

            {/* Desktop Navigation */}
            <div className="hidden items-center space-x-8 lg:flex">
              {menuList.map((menu, index) => (
                <Link
                  key={index}
                  href={menu.url!}
                  className="text-white transition-colors hover:text-primary"
                  onClick={(e) => handleNavClick(e, menu.url!)}
                >
                  {menu.title}
                </Link>
              ))}
            </div>

            {/* Phone Button */}
            <div className="flex items-center gap-4">
              <Link href="tel:+1-310-756-8533" className="hidden lg:block">
                <button className="flex cursor-pointer items-center space-x-2 rounded-lg bg-primary px-4 py-2 text-white transition-colors hover:bg-primary/90">
                  <Phone className="h-4 w-4" />
                  <span className="inline">+34 631 {`86 64 32`}`</span>
                </button>
              </Link>
              {/* Mobile Menu Button */}
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="p-2 text-white lg:hidden"
              >
                <Menu className="h-6 w-6" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sidebar */}
   
    </nav>
  );
};

export default Navbar;
