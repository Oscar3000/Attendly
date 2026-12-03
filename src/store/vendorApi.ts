/**
 * Vendor endpoints (Phase 8), injected into invitationApi so they share its cache and base URL
 * Used by /dashboard/vendor/new (T-803) and /dashboard/vendor/profile (T-804)
 */
import type { VendorStatus } from "@prisma/client";
import type { VendorCategory } from "@/lib/vendor-categories";
import type { VendorBusinessKind, VendorDocumentKind } from "@/lib/vendor-countries";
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

// Every field of the profile editor, as the form holds them (blank = not given)
export interface VendorProfileForm {
  businessName: string;
  businessKind: VendorBusinessKind;
  registrationNumber: string;
  slug: string;
  category: VendorCategory;
  secondaryCategories: VendorCategory[];
  specialty: string;
  description: string;
  country: string;
  region: string;
  serviceArea: string;
  priceBand: 1 | 2 | 3 | 4 | null;
  eventTypes: CreateEventForm["type"][];
  phone: string;
  whatsapp: string;
  website: string;
  instagram: string;
  contactEmail: string;
  showPhonePublicly: boolean;
}

// What the server returns about the caller's own profile (ownVendorProfile())
export interface OwnVendorProfile extends Omit<
  VendorProfileForm,
  | "registrationNumber"
  | "specialty"
  | "serviceArea"
  | "phone"
  | "whatsapp"
  | "website"
  | "instagram"
  | "contactEmail"
  | "priceBand"
> {
  id: string;
  priceBand: number | null;
  status: VendorStatus;
  slugChangedAt: string | null;
  rejectionReason: string | null;
  publishedAt: string | null;
  currency: string;
  registrationNumber: string | null;
  specialty: string | null;
  serviceArea: string | null;
  phone: string | null;
  whatsapp: string | null;
  website: string | null;
  instagram: string | null;
  contactEmail: string | null;
}

// A gallery photo (T-805), cover first
export interface GalleryPhoto {
  id: string;
  url: string;
}

// A verification document (T-806), without its bytes; GET /api/vendor/documents/<id> has them
export interface VendorDocumentInfo {
  id: string;
  kind: VendorDocumentKind;
  contentType: string;
  size: number;
  createdAt: string;
  reviewedAt: string | null;
}

export const vendorApi = invitationApi.injectEndpoints({
  endpoints: (builder) => ({
    createVendor: builder.mutation<{ vendor: { id: string; slug: string } }, CreateVendorForm>({
      query: (body) => ({ url: "vendor", method: "POST", body }),
    }),
    // A 409 with details.requiresReview asks to resend with acknowledgeReview
    updateVendorProfile: builder.mutation<
      { vendor: OwnVendorProfile },
      VendorProfileForm & { acknowledgeReview?: boolean }
    >({
      query: (body) => ({ url: "vendor/profile", method: "PUT", body }),
    }),
    // The gallery (T-805): each call answers with the whole gallery in order
    uploadVendorImage: builder.mutation<{ images: GalleryPhoto[] }, File>({
      query: (file) => {
        const body = new FormData();
        body.set("file", file);
        return { url: "vendor/images", method: "POST", body };
      },
    }),
    reorderVendorImages: builder.mutation<{ images: GalleryPhoto[] }, string[]>({
      query: (ids) => ({ url: "vendor/images", method: "PATCH", body: { ids } }),
    }),
    deleteVendorImage: builder.mutation<{ images: GalleryPhoto[] }, string>({
      query: (id) => ({ url: `vendor/images/${encodeURIComponent(id)}`, method: "DELETE" }),
    }),
    // Verification (T-806): document writes answer with every document, oldest first
    uploadVendorDocument: builder.mutation<
      { documents: VendorDocumentInfo[] },
      { kind: VendorDocumentKind; file: File }
    >({
      query: ({ kind, file }) => {
        const body = new FormData();
        body.set("kind", kind);
        body.set("file", file);
        return { url: "vendor/documents", method: "POST", body };
      },
    }),
    deleteVendorDocument: builder.mutation<{ documents: VendorDocumentInfo[] }, string>({
      query: (id) => ({ url: `vendor/documents/${encodeURIComponent(id)}`, method: "DELETE" }),
    }),
    submitForVerification: builder.mutation<{ vendor: OwnVendorProfile }, void>({
      query: () => ({ url: "vendor/verification", method: "POST" }),
    }),
    setVendorPublished: builder.mutation<{ vendor: OwnVendorProfile }, boolean>({
      query: (published) => ({
        url: "vendor/profile/publish",
        method: published ? "POST" : "DELETE",
      }),
    }),
  }),
});

export const {
  useCreateVendorMutation,
  useUpdateVendorProfileMutation,
  useSetVendorPublishedMutation,
  useUploadVendorImageMutation,
  useReorderVendorImagesMutation,
  useDeleteVendorImageMutation,
  useUploadVendorDocumentMutation,
  useDeleteVendorDocumentMutation,
  useSubmitForVerificationMutation,
} = vendorApi;
