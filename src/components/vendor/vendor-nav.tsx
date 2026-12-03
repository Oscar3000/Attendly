"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { VENDOR_SECTIONS } from "./vendor-sections";

/**
 * The vendor dashboard's sections, a scrolling strip under the heading. Sections whose page
 * hasn't landed yet show as "soon" instead of linking to a 404
 */
export function VendorNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Vendor" className="-mx-6 flex gap-0.5 overflow-x-auto px-6">
      {VENDOR_SECTIONS.map(({ href, label, ready }) =>
        ready ? (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-xl px-3.5 font-medium whitespace-nowrap",
              pathname === href && "bg-ink font-semibold text-paper",
            )}
          >
            {label}
          </Link>
        ) : (
          <span
            key={href}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 font-medium whitespace-nowrap text-slate"
          >
            {label}
            <span className="font-mono text-[11px] uppercase">soon</span>
          </span>
        ),
      )}
    </nav>
  );
}
