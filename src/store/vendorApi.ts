/**
 * Vendor endpoints (Phase 8), injected into invitationApi so they share its cache and base URL
 * Used by /dashboard/vendor/new (T-803)
 */
import type { VendorCategory } from "@/lib/vendor-categories";
import type { VendorBusinessKind } from "@/lib/vendor-countries";
import type { CreateEventForm } from "./eventInvitationApi";
import { invitationApi } from "./invitationApi";

export interface CreateVendorForm {
  businessName: string;
  businessKind: VendorBusinessKind;
  category: VendorCategory | "";
  country: string;
  region: string;
  description: string;
  eventTypes: CreateEventForm["type"][];
  acceptTerms: boolean;
}

export const vendorApi = invitationApi.injectEndpoints({
  endpoints: (builder) => ({
    createVendor: builder.mutation<{ vendor: { id: string; slug: string } }, CreateVendorForm>({
      query: (body) => ({ url: "vendor", method: "POST", body }),
    }),
  }),
});

export const { useCreateVendorMutation } = vendorApi;
