/**
 * An event's vendors (T-812), injected into invitationApi so they share its cache. Tags carry
 * the event id, so a change refetches only that event's list
 */
import type { VendorCategory } from "@/lib/vendor-categories";
import { invitationApi } from "./invitationApi";

export interface AttachedVendorInfo {
  id: string;
  role: string | null;
  status: "INVITED" | "ACCEPTED" | "DECLINED";
  // Once the host can review them for this event (T-817b): not yet, or already done
  review: "open" | "done" | null;
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    category: VendorCategory;
    country: string;
    region: string;
    coverImageId: string | null;
  };
}

// A directory card from GET /api/vendors (T-807)
export interface DirectoryVendor {
  id: string;
  slug: string;
  businessName: string;
  category: VendorCategory;
  country: string;
  region: string;
  coverImageUrl: string | null;
}

const tag = (eventId: string) => ({ type: "EventVendors" as const, id: eventId });

export const eventVendorApi = invitationApi.injectEndpoints({
  endpoints: (builder) => ({
    getEventVendors: builder.query<{ vendors: AttachedVendorInfo[] }, string>({
      query: (eventId) => `events/${eventId}/vendors`,
      providesTags: (_result, _error, eventId) => [tag(eventId)],
    }),
    // The public directory, searched by text (the first page)
    searchVendors: builder.query<{ vendors: DirectoryVendor[] }, string>({
      query: (q) => `vendors?q=${encodeURIComponent(q)}`,
    }),
    attachEventVendor: builder.mutation<
      { vendor: AttachedVendorInfo },
      { eventId: string; slug: string; role?: string }
    >({
      query: ({ eventId, ...body }) => ({ url: `events/${eventId}/vendors`, method: "POST", body }),
      invalidatesTags: (_result, _error, { eventId }) => [tag(eventId)],
    }),
    setEventVendorRole: builder.mutation<
      { vendor: AttachedVendorInfo },
      { eventId: string; id: string; role: string }
    >({
      query: ({ eventId, id, role }) => ({
        url: `events/${eventId}/vendors/${id}`,
        method: "PATCH",
        body: { role },
      }),
      invalidatesTags: (_result, _error, { eventId }) => [tag(eventId)],
    }),
    detachEventVendor: builder.mutation<void, { eventId: string; id: string }>({
      query: ({ eventId, id }) => ({ url: `events/${eventId}/vendors/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, { eventId }) => [tag(eventId)],
    }),
  }),
});

export const {
  useGetEventVendorsQuery,
  useSearchVendorsQuery,
  useAttachEventVendorMutation,
  useSetEventVendorRoleMutation,
  useDetachEventVendorMutation,
} = eventVendorApi;
