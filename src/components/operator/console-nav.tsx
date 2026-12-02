"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface ConsoleNavProps {
  // Only the sections the operator's role may open
  sections: { href: string; label: string }[];
}

/**
 * The console's section list: a column beside the page on wide screens, a scrolling strip on
 * phones. A section stays current on its sub-pages (a user's page is under Users)
 */
export function ConsoleNav({ sections }: ConsoleNavProps) {
  const pathname = usePathname();
  // The longest match, so Overview (/dashboard/operator) isn't current on every section
  const current = sections
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav
      aria-label="Console"
      className="-mx-6 flex gap-0.5 overflow-x-auto px-6 md:sticky md:top-6 md:mx-0 md:flex-col md:px-0"
    >
      {sections.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-xl px-3.5 font-medium whitespace-nowrap",
            href === current && "bg-ink font-semibold text-paper",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
