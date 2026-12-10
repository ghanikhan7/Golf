"use client";

import { useState } from "react";
import Link from "next/link";
import { Compass, Menu, X } from "lucide-react";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Discover", href: "/#discover" },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "Experiences", href: "/#experiences" },
  { label: "About", href: "/#about" },
];

export function PublicNavbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#1B3154]/80 bg-[#0B1628]/95 text-[#F7F4EE] backdrop-blur-md">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#B89652]/60 bg-[#11223D] text-[#B89652]">
            <Compass className="h-4.5 w-4.5" />
          </span>
          <div>
            <span className="font-editorial block text-xl font-semibold tracking-wider text-[#FDFCF9]">
              SQUEEZ
            </span>
            <span className="block text-[9px] font-medium tracking-[0.24em] text-[#B89652] uppercase">
              Golf Trips
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Public Navigation">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="text-xs font-medium tracking-wider text-[#CBD5E1] uppercase transition-colors hover:text-[#B89652]"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/login"
            className="rounded-lg px-3.5 py-2 text-xs font-semibold tracking-wide text-[#F7F4EE] transition-colors hover:bg-[#11223D]"
          >
            Login
          </Link>
          <Link
            href="/signup"
            className="rounded-lg bg-[#B89652] px-4 py-2 text-xs font-semibold tracking-wide text-[#0B1628] transition-colors hover:bg-[#C6A562]"
          >
            Get Started
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle public navigation"
          className="rounded-lg border border-[#1B3154] p-2 text-[#F7F4EE] md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-[#1B3154] bg-[#0B1628] px-4 py-4 md:hidden">
          <div className="flex flex-col space-y-3">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setOpen(false)}
                className="text-sm font-medium text-[#CBD5E1] hover:text-[#B89652]"
              >
                {link.label}
              </Link>
            ))}
            <div className="flex gap-3 border-t border-[#1B3154] pt-3">
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg border border-[#2C4770] px-4 py-2 text-center text-sm font-medium text-[#F7F4EE]"
              >
                Login
              </Link>
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="flex-1 rounded-lg bg-[#B89652] px-4 py-2 text-center text-sm font-semibold text-[#0B1628]"
              >
                Get Started
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
