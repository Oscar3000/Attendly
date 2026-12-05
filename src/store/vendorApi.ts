/**
 * Vendor endpoints (Phase 8), injected into invitationApi so they share its cache and base URL
 * Used by /dashboard/vendor/new (T-803) and /dashboard/vendor/profile (T-804)
 */
import type { VendorStatus } from "@prisma/client";
import type { BookingStatus } from "@/lib/vendor-bookings";
import type { InquiryStatus } from "@/lib/vendor-inquiries";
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

// A review from a vendor's page (T-817): about one of the author's events, or a hire outside
// Attendly with its date and type
export interface ReviewForm {
  rating: number;
  text: string;
  eventVendorId: string;
  eventDate: string;
  eventType: string;
}

// A new calendar feed link (T-816), only ever returned when made
export interface CalendarFeedLink {
  url: string;
  // The same link as webcal:, which opens the calendar app
  webcalUrl: string;
  createdAt: string;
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

// A booking in the vendor's calendar (T-810), times in UTC with the booking's zone
export interface VendorBookingInfo {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venueName: string | null;
  status: BookingStatus;
  notes: string | null;
  eventId: string | null;
  // A host attached the vendor to this event (T-812)
  eventLink: {
    status: "INVITED" | "ACCEPTED" | "DECLINED";
    role: string | null;
    headcount: number | null;
  } | null;
}

// What the booking form sends: times as datetime-local values on `timezone`
export interface BookingForm {
  title: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venueName: string;
  status: BookingStatus;
  notes: string;
}

export interface BookingSaved {
  booking: VendorBookingInfo;
  // Other live bookings the same day: a warning
  sameDay: { id: string; title: string; status: BookingStatus }[];
}

// The inquiry form on a vendor's page (T-811), as sent
export interface InquiryForm {
  name: string;
  email: string;
  phone: string;
  eventDate: string;
  venue: string;
  guests: string;
  message: string;
  eventId: string;
  website: string;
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
    // The calendar (T-810): every write refetches every range on screen
    getVendorBookings: builder.query<
      { bookings: VendorBookingInfo[] },
      { from: string; to: string }
    >({
      query: ({ from, to }) => `vendor/bookings?from=${from}&to=${to}`,
      providesTags: ["VendorBookings"],
    }),
    createVendorBooking: builder.mutation<BookingSaved, BookingForm>({
      query: (body) => ({ url: "vendor/bookings", method: "POST", body }),
      invalidatesTags: ["VendorBookings"],
    }),
    updateVendorBooking: builder.mutation<BookingSaved, BookingForm & { id: string }>({
      query: ({ id, ...body }) => ({
        url: `vendor/bookings/${encodeURIComponent(id)}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["VendorBookings"],
    }),
    deleteVendorBooking: builder.mutation<void, string>({
      query: (id) => ({ url: `vendor/bookings/${encodeURIComponent(id)}`, method: "DELETE" }),
      invalidatesTags: ["VendorBookings"],
    }),
    // Accept or decline a host's event (T-812)
    respondToEventBooking: builder.mutation<{ accepted: boolean }, { id: string; accept: boolean }>(
      {
        query: ({ id, accept }) => ({
          url: `vendor/bookings/${encodeURIComponent(id)}/respond`,
          method: "POST",
          body: { accept },
        }),
        invalidatesTags: ["VendorBookings"],
      },
    ),
    setVendorAvailability: builder.mutation<{ show: boolean }, boolean>({
      query: (show) => ({ url: "vendor/availability", method: "PUT", body: { show } }),
    }),
    // The calendar feed (T-816): a new link replaces the old one
    createCalendarFeed: builder.mutation<CalendarFeedLink, void>({
      query: () => ({ url: "vendor/calendar-feed", method: "POST" }),
    }),
    deleteCalendarFeed: builder.mutation<{ on: false }, void>({
      query: () => ({ url: "vendor/calendar-feed", method: "DELETE" }),
    }),
    // Inquiries (T-811): the public form, and the vendor's inbox
    sendVendorInquiry: builder.mutation<{ sent: true }, { slug: string; inquiry: InquiryForm }>({
      query: ({ slug, inquiry }) => ({
        url: `vendors/${encodeURIComponent(slug)}/inquiries`,
        method: "POST",
        body: inquiry,
      }),
    }),
    // "Report this listing" (T-813)
    reportVendorListing: builder.mutation<
      { sent: true },
      {
        slug: string;
        report: {
          reason: string;
          details: string;
          email: string;
          // Report one of the vendor's reviews instead (T-817d)
          reviewId?: string;
          website: string;
        };
      }
    >({
      query: ({ slug, report }) => ({
        url: `vendors/${encodeURIComponent(slug)}/reports`,
        method: "POST",
        body: report,
      }),
    }),
    // Reviews (T-817): from a vendor's page
    writeVendorReview: builder.mutation<
      { review: { id: string } },
      { slug: string; review: ReviewForm }
    >({
      query: ({ slug, review }) => ({
        url: `vendors/${encodeURIComponent(slug)}/reviews`,
        method: "POST",
        body: review,
      }),
    }),
    replyToReview: builder.mutation<{ review: { id: string } }, { id: string; reply: string }>({
      query: ({ id, reply }) => ({
        url: `vendor/reviews/${id}/reply`,
        method: "POST",
        body: { reply },
      }),
    }),
    setInquiryStatus: builder.mutation<unknown, { id: string; status: InquiryStatus }>({
      query: ({ id, status }) => ({
        url: `vendor/inquiries/${encodeURIComponent(id)}`,
        method: "PATCH",
        body: { status },
      }),
    }),
    addInquiryToCalendar: builder.mutation<{ bookingId: string; created: boolean }, string>({
      query: (id) => ({
        url: `vendor/inquiries/${encodeURIComponent(id)}/booking`,
        method: "POST",
      }),
      invalidatesTags: ["VendorBookings"],
    }),
    // Placement orders (T-814a): order months, or cancel one before paying
    createPlacementOrder: builder.mutation<
      { order: { id: string; reference: string } },
      { category: VendorCategory; months: number; startNextMonth: boolean }
    >({
      query: (body) => ({ url: "vendor/placement-orders", method: "POST", body }),
    }),
    cancelPlacementOrder: builder.mutation<unknown, string>({
      query: (id) => ({
        url: `vendor/placement-orders/${encodeURIComponent(id)}`,
        method: "DELETE",
      }),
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
  useGetVendorBookingsQuery,
  useCreateVendorBookingMutation,
  useUpdateVendorBookingMutation,
  useDeleteVendorBookingMutation,
  useSetVendorAvailabilityMutation,
  useCreateCalendarFeedMutation,
  useDeleteCalendarFeedMutation,
  useRespondToEventBookingMutation,
  useSendVendorInquiryMutation,
  useReportVendorListingMutation,
  useWriteVendorReviewMutation,
  useReplyToReviewMutation,
  useSetInquiryStatusMutation,
  useAddInquiryToCalendarMutation,
  useCreatePlacementOrderMutation,
  useCancelPlacementOrderMutation,
} = vendorApi;
