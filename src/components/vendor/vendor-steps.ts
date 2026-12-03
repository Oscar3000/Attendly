/**
 * The steps on the vendor dashboard's status card (T-803): where a profile is on its way to
 * going live, from its status (transitions in docs/decisions/vendors.md)
 */
import type { VendorStatus } from "@prisma/client";

export const VENDOR_STEPS = [
  "Complete your profile",
  "Submit for verification",
  "Under review",
  "Verified, publish when ready",
  "Live",
] as const;

export interface VendorProgress {
  // Index into VENDOR_STEPS of the step the vendor is on; every earlier step is done.
  // VENDOR_STEPS.length when everything is done (live)
  current: number;
  // One line under the steps: what happens now
  message: string;
  // SUSPENDED and REJECTED need attention: the card says so before the steps
  tone: "normal" | "attention";
}

export function vendorProgress(status: VendorStatus): VendorProgress {
  switch (status) {
    case "DRAFT":
      return {
        current: 0,
        message: "Add your contacts, photos and the details hosts look for.",
        tone: "normal",
      };
    case "REJECTED":
      return {
        current: 1,
        message: "We couldn't verify your business. Fix what we asked for and submit again.",
        tone: "attention",
      };
    case "PENDING_REVIEW":
      return {
        current: 2,
        message: "We're checking your documents. We'll email you when it's done.",
        tone: "normal",
      };
    case "VERIFIED":
      return {
        current: 3,
        message: "You're verified. Publish your profile when it's ready for hosts to see.",
        tone: "normal",
      };
    case "PUBLISHED":
      return {
        current: VENDOR_STEPS.length,
        message: "Your profile is live in the vendor directory.",
        tone: "normal",
      };
    case "SUSPENDED":
      return {
        current: 3,
        message: "Your listing is suspended and hidden from hosts. Contact us to find out why.",
        tone: "attention",
      };
  }
}
