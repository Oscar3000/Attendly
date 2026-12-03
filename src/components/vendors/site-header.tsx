import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The header of Attendly's public pages outside the landing page (T-807): the logo, the vendor
 * directory, and log in / sign up, or the visitor's events when signed in. Sits on ink
 */
export function SiteHeader({
  signedIn,
  current,
}: {
  signedIn: boolean;
  current?: "vendors" | undefined;
}) {
  return (
    <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 py-6">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center font-display text-[26px] font-extrabold tracking-tight"
      >
        attendly
      </Link>
      <nav aria-label="Main" className="flex items-center gap-2 text-[15px] font-medium">
        <Link
          href="/vendors"
          aria-current={current === "vendors" ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center px-3.5",
            current === "vendors" && "underline underline-offset-[6px]",
          )}
        >
          Vendors
        </Link>
        {signedIn ? (
          <Link href="/dashboard" className={buttonClasses({ variant: "light", size: "sm" })}>
            Your events
          </Link>
        ) : (
          <>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center px-3.5 whitespace-nowrap"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className={buttonClasses({
                variant: "light",
                size: "sm",
                className: "whitespace-nowrap",
              })}
            >
              Sign up
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
