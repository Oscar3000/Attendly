/**
 * The operator console's sections, in navigation order (T-702). A section is added here by the
 * ticket that builds it, never stubbed: Users (T-703), Vendors and Verifications (T-806, T-813),
 * Placements (T-809), Reports (T-707), Staff (T-704), Audit (T-705)
 */
import type { OperatorPermission } from "@/lib/operator-roles";

export interface ConsoleSection {
  href: string;
  label: string;
  // Left out of the nav for roles without it; the section's pages check it themselves too
  permission?: OperatorPermission;
}

export const CONSOLE_SECTIONS: ConsoleSection[] = [
  { href: "/dashboard/operator", label: "Overview" },
  { href: "/dashboard/operator/users", label: "Users", permission: { user: ["list"] } },
  { href: "/dashboard/operator/vendors", label: "Vendors", permission: { vendor: ["read"] } },
  {
    href: "/dashboard/operator/verifications",
    label: "Verifications",
    // Identity documents: only the operators who decide see them (T-806)
    permission: { vendor: ["verify"] },
  },
  {
    href: "/dashboard/operator/placements",
    label: "Placements",
    permission: { placement: ["read"] },
  },
  { href: "/dashboard/operator/reports", label: "Reports", permission: { report: ["read"] } },
  { href: "/dashboard/operator/staff", label: "Staff", permission: { staff: ["manage"] } },
  { href: "/dashboard/operator/audit", label: "Audit", permission: { audit: ["read"] } },
];
