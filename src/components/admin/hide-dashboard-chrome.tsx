"use client";

import { usePathname } from "next/navigation";

/**
 * Leaves the dashboard's headers out of two kinds of page:
 * - The host's door scanner: a full-screen page, so the camera is in view on a phone and a
 *   result fills the screen. The scanner links back to the dashboard
 * - The operator console (T-702), which has its own header
 */
export function HideDashboardChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hidden =
    /^\/dashboard\/events\/[^/]+\/check-in/.test(pathname) ||
    /^\/dashboard\/operator(\/|$)/.test(pathname);
  return hidden ? null : children;
}
