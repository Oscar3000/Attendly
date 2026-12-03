/**
 * The vendor dashboard's sections (T-803). Each later ticket flips its section to ready when its
 * page lands; until then the nav shows it as coming soon rather than linking to a 404
 */
export interface VendorSection {
  label: string;
  href: string;
  ready: boolean;
}

export const VENDOR_SECTIONS: VendorSection[] = [
  { label: "Home", href: "/dashboard/vendor", ready: true },
  { label: "Profile", href: "/dashboard/vendor/profile", ready: false }, // T-804
  { label: "Verification", href: "/dashboard/vendor/verification", ready: false }, // T-806
  { label: "Calendar", href: "/dashboard/vendor/calendar", ready: false }, // T-810
  { label: "Inquiries", href: "/dashboard/vendor/inquiries", ready: false }, // T-811
];
