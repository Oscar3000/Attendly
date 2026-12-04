/**
 * The RTK Query API slice: base URL and cache tags. Its endpoints are injected from
 * eventInvitationApi.ts (T-308), all scoped to one event
 */
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

export const invitationApi = createApi({
  reducerPath: "invitationApi",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api/",
  }),
  // Event* tags are per event (id = eventId), used by eventInvitationApi.ts
  tagTypes: [
    "Invitation",
    "EventInvitations",
    "EventMetrics",
    "DoorLinks",
    "CheckIns",
    // The vendor calendar (T-810), and an event's vendors (T-812)
    "VendorBookings",
    "EventVendors",
  ],
  endpoints: () => ({}),
});
