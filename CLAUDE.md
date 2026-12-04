# CLAUDE.md - Attendly

## Project Overview

Attendly is a wedding invitation management system with QR codes, RSVP tracking, and an admin dashboard. Built with Next.js 16 (App Router), TypeScript, PostgreSQL, and Prisma.

## Tech Stack

- **Runtime**: Node.js 22 LTS (`.tool-versions`; `engines` in `package.json`)
- **Framework**: Next.js 16 (App Router, standalone output, React Compiler enabled)
- **Language**: TypeScript 5 (strict mode)
- **Database**: PostgreSQL 16 + Prisma 5.19
- **State**: Redux Toolkit + RTK Query
- **Styling**: Tailwind CSS 4, with design tokens in the `@theme` block of `src/app/globals.css` (ink #16141D, paper #F6F4EF, ember #FF6A3D, lime #CDF25C). Fonts: Instrument Sans, Bricolage Grotesque (`font-display`), DM Mono (`font-mono`)
- **QR Codes**: `qrcode` to generate, `html5-qrcode` to scan at the door
- **Auth**: Better Auth (email + password, optional Google)
- **Deployment**: Docker multi-stage build + Docker Compose

## Commands

```bash
npm run dev              # Dev server
npm run build            # Production build
npm run lint             # ESLint with auto-fix
npm run lint:check       # Lint check only
npm run type-check       # TypeScript check (tsc --noEmit)
npm run format           # Prettier format
npm run format:check     # Format check only
npm test                 # All tests (needs test DB: npm run test:db:up)
npm run test:unit        # Unit tests only, no DB
npm run test:db:up       # Start throwaway test Postgres on :5433
npm run test:db:down     # Stop test Postgres
npm run db:migrate       # Prisma migrate dev
npm run db:studio        # Prisma Studio
npm run db:reset         # Reset database (then runs the seed)
npm run vendors:purge-documents # Delete vendor documents reviewed 30+ days ago (weekly, until T-904's job runner)
npm run db:seed          # Create an account from ADMIN_EMAIL / ADMIN_PASSWORD and/or make OPERATOR_EMAIL an operator owner (script inputs, + app env); idempotent
npm run docker:up        # Docker Compose up
npm run docker:down      # Docker Compose down
npm run docker:logs      # View container logs
```

## Project Structure

```
src/
  app/
    dashboard/                # The user's events (sign-in and email links land here); /admin/* redirects here
    dashboard/operator/       # Operator console (Phase 7): staff only, 404 for anyone else; own header and section nav (CONSOLE_SECTIONS in src/components/operator/)
    dashboard/operator/users/ # Search accounts, one account's page: ban / lift (admin, owner), impersonate (admin, owner); server actions in actions.ts
    dashboard/operator/audit/ # Audit trail viewer (T-705), every role, read-only: filter by operator, target type, action, UTC date range; rows link to their target
    dashboard/operator/vendors/ # Vendors (T-813): every profile, searchable; one vendor's page with suspend / reinstate / revoke verification (owner, admin), audited, and their reviews (T-817c: "New accounts" flag, hide / show again for owner and admin, audited); server actions in actions.ts
    dashboard/operator/verifications/ # Vendor verification queue (T-806, owner and admin): documents inline, approve / reject server actions in actions.ts
    dashboard/operator/placements/ # Vendor placements (T-809): by month, active per category; grant a free month, end or cancel (owner, admin), audited; orders awaiting payment (T-814a): mark paid with the bank's reference, or cancel (owner, admin), audited; server actions in actions.ts
    dashboard/operator/reports/ # Reports queue (T-707), every role: New / Resolved / Dismissed, `?id=` one report, `?vendor=` one vendor's listing and reviews; resolve or dismiss with a staff note, or for a review report hide the review (owner, admin; T-817d) (decideReport in actions.ts), audited, the reporter emailed
    dashboard/operator/staff/ # Staff (owner only): list operators, add by email (an account at once, anyone else by invite), change or remove a role, revoke invites
    dashboard/events/new/     # Create an event (POST /api/events); slug generated from the title
    dashboard/vendor/         # Vendor dashboard (Phase 8): status card, "This month" numbers once published (T-815), and section nav (VENDOR_SECTIONS); requireVendorProfile() sends an account without a profile to new/
    dashboard/vendor/new/     # Become a vendor (T-803): POST /api/vendor creates a DRAFT profile; signed-out visitors go to /signup?next=
    dashboard/vendor/verification/ # Verification (T-806): required documents (POST /api/vendor/documents), Submit for review (POST /api/vendor/verification)
    dashboard/vendor/inquiries/ # Inquiries (T-811): by status, mark replied / archive, add to the calendar
    dashboard/vendor/reviews/ # Reviews (T-817b): every visible review, unanswered first, and the one reply per review
    dashboard/vendor/calendar/ # Calendar (T-810): month grid, next 90 days, add/edit in a side panel, public availability toggle, the subscribe link (T-816)
    dashboard/vendor/promote/ # Promote (T-814a): buy homepage placement months by bank transfer (POST /api/vendor/placement-orders), the transfer instructions, the vendor's placements and orders
    dashboard/vendor/profile/ # Profile editor (T-804): photos (T-805, saved at once), every public field (PUT /api/vendor/profile) and the publish card (POST/DELETE /api/vendor/profile/publish)
    dashboard/events/[eventId]/ # Event dashboard, settings, check-in scanner, door helper links, vendors (T-812; "Write a review" once the event has passed, T-817b), create/edit/bulk/success pages; layout checks ownership (404 otherwise) and shows the public page link
    api/
      auth/login|logout/      # Admin auth endpoints
      events/                 # POST: create an event (any signed-in user becomes its owner)
      vendors/                # Public directory JSON (GET, same query as /vendors), no sign-in; [slug]/reviews POST reviews a listed vendor (T-817a: signed in, verified email, not their own); [slug]/inquiries POST sends a vendor an inquiry (honeypot, per-IP and per-vendor limits); [slug]/reports POST reports a listing (T-813), or with `reviewId` one of its reviews (T-817d), stored for the operator queue and emailed to staff (T-707)
      vendor/                 # The caller's vendor profile (requireVendorProfile): POST creates it (409 if they have one); profile/ PUT edits it, profile/publish/ POST publishes, DELETE unpublishes; images/ POST uploads, PATCH reorders, images/[id] DELETE; documents/ POST, documents/[id] GET / DELETE; verification/ POST submits for review; bookings/ GET (?from=&to=) / POST, bookings/[id] PUT / DELETE, bookings/[id]/respond POST (accept or decline a host's event, T-812); availability/ PUT; calendar-feed/ POST makes (or replaces) the subscribe link, DELETE turns it off (T-816); inquiries/[id] PATCH status, inquiries/[id]/booking POST; reviews/[id]/reply POST, the one reply to a review (T-817b); placement-orders/ POST orders placement months, placement-orders/[id] DELETE cancels one before paying (T-814a)
      events/[eventId]/       # Event-scoped, owner only (requireEventOwner): PUT settings, invitations (+ [id], bulk), metrics, status, check-in, check-ins (+ [checkInId] undo), door-links (+ [linkId]), vendors (+ [id]; T-812)
      door/[token]/check-in/  # A door helper's check-in (link token, no sign-in); same scan() as the host's
      health/                 # Health check
    vendors/                  # Public vendor directory (T-807): filters in the URL (src/lib/vendor-directory.ts), indexable; sitemap.ts and robots.ts sit beside it in app/
    vendors/[slug]/           # A vendor's public page (T-808) + link preview image; unlisted profiles are a 404 except to their owner and operators (a preview)
    e/[slug]/                 # Public event page (no sign-in, noindex) + generated link preview image (opengraph-image.tsx)
    vendor-calendar/[token]/calendar.ics/ # A vendor's calendar feed (T-816): CONFIRMED and TENTATIVE bookings, no sign-in, the token is the credential
    door/[token]/             # A door helper's scanner (T-507): no sign-in, the link is the credential; check-in only
    staff-invite/[token]/     # Accept a staff invite (T-704): sign up or log in with the invited email (`?next=` brings them back), then accept
    e/[slug]/i/[token]/       # A guest's ticket (T-502): the token is the credential; read-only, QR code to show at the entrance; calendar.ics/ for Add to calendar (T-510)
    error.tsx, not-found.tsx  # Error pages; a 404 reads the same for a missing event and someone else's
    privacy/, terms/          # Privacy policy and terms (T-1005), static; facts and versions in src/lib/legal.ts, shell in components/legal/
    login/                    # Email + password login
    signup/                   # Account sign-up (sends a verification email)
    forgot-password/          # Request a password reset email
    reset-password/           # Set a new password from the emailed link (?token= or ?error=)
    account/                  # Account settings: name, email (confirmed by email), password
  components/
    ui/                       # Shared pieces: Button, TextField, StatusChip, TicketCard, SegmentedControl, SidePanel, Toast, ErrorScreen
    admin/                    # Dashboard: app and event headers, events list, guest table, guest and add-guests panels, replies and check-in cards
    auth/                     # AuthCard, PasswordField, Google button
    operator/                 # Operator console: section list (one entry per landed section) and its nav
    vendor/                   # Vendor dashboard: status steps (vendorProgress), section list and nav
    check-in/                 # Door check-in: QrCamera, CheckInFlow (scan, how many) and the full-screen CheckInResult; wording in src/lib/check-in.ts
    events/                   # The event form's values and validation
    home/                     # The public event page: hero, countdown, details cards, colour swatches
    legal/                    # LegalPage: the privacy policy and terms' shell (contents list, linkable sections, draft notice)
    vendors/                  # Public vendor pages: SiteHeader, VendorCardView, VendorGallery, AvailabilityStrip, InquiryForm, VendorReviews + ReviewForm (T-817a), ReportListing
    landing/                  # The product landing page at / (sign-up CTA, or "Your events" when signed in); "Vendors for your day" (LandingVendors, T-809): placed vendors by category tab, or the newest
  lib/
    types.ts                  # TypeScript interfaces
    operator-roles.ts         # Staff roles (owner, admin, support) and their permissions; shared by server and auth client
    vendor-categories.ts      # Vendor categories (label, URL value) and price bands (T-801)
    vendor-countries.ts       # Countries open to vendors: currency, regions (ISO 3166-2), required documents; registration number and phone normalising
    vendor-documents.ts       # Verification documents (T-806): limits, what a submission needs, when documents can change
    vendor-bookings.ts        # Vendor bookings (T-810): statuses, the local days a booking covers, month grids, clashes
    placement-months.ts       # Placement months (T-809): "YYYY-MM" keys, their range on Lagos time, labels
    placement-pricing.ts      # Buying placements (T-814a): the flat monthly price per currency, formatMoney(), orderMonths() (which months an order covers, stacking after what the vendor has)
    vendor-reviews.ts         # Reviews (T-817a): limits, ratingLine(), reviewerName(), event type labels; newAccountReviewIds() (the T-817c flag)
    vendor-reports.ts         # Reporting a listing (T-813): the reasons, limits; the queue's status labels and note limit (T-707)
    vendor-stats.ts           # Vendor numbers (T-815): the stats day (Lagos), totals, isLikelyBot(), isPrefetch()
    vendor-inquiries.ts       # Inquiries (T-811): statuses, limits, the honeypot field, the event picker's shape
    vendor-directory.ts       # The directory's URL: parseDirectoryQuery(), directoryHref()
    vendor-profile.ts         # Vendor profile rules (T-804): limits, slugError(), publishGaps(), which changes need a new review, isProfileComplete()
    reserved-slugs.ts         # Words no event or vendor slug can be (new, api, vendors, ...)
    utils.ts                  # Formatting, QR generation, status helpers
    legal.ts                  # The operator's name, contact email, governing law and the privacy/terms versions (bump on a change of meaning)
    invitation-image.ts       # The downloadable/shareable invitation image (canvas), from the event's details
  server/                     # Server-only code (`import 'server-only'`)
    db/client.ts              # Prisma client singleton
    repositories/             # invitation.repo.ts, event.repo.ts, metrics.repo.ts, image.repo.ts, check-in.repo.ts, door-link.repo.ts, operator-user.repo.ts, operator-audit.repo.ts, staff.repo.ts, platform-metrics.repo.ts, operator-vendor.repo.ts, vendor.repo.ts, vendor-image.repo.ts, vendor-document.repo.ts, vendor-booking.repo.ts, vendor-inquiry.repo.ts, event-vendor.repo.ts, placement.repo.ts, placement-order.repo.ts, report.repo.ts, vendor-review.repo.ts, vendor-stats.repo.ts (all Prisma queries)
    vendors/                  # requireVendorProfile(), createVendor() (slug from the business name, terms version recorded), updateVendorProfile() / publishVendor() / unpublishVendor() (T-804), vendor-documents.ts (documents, submitting, documentResponse()), vendor-review.ts (operators' decisions), vendor-emails.ts, public-vendor.ts (getVendorPage(): what /vendors/[slug] shows, and to whom), vendor-inquiries.ts (sendInquiry(), bookingFromInquiry()), placement-orders.ts (placementBankDetails(), placeOrder(); T-814a), vendor-reviews.ts (writeReview(), reviewFormState(); T-817a; replyToReview(), T-817b; the new-accounts flag email, T-817c), vendor-stats.ts (countVendorStat(); T-815)
    operator/audit.ts         # recordOperatorAction(): the only writer of the operator audit trail
    operator/user-access.ts   # userAccess() (what an operator may do to an account) and getImpersonation()
    operator/staff-emails.ts  # Staff change emails: the person whose role changed and the owner who changed it
    events/event-vendors.ts   # attachVendor(), detachVendor(), respondToEventBooking() (T-812)
    email/send-email.ts       # sendEmail(): Resend when RESEND_API_KEY is set, console log in dev; optional replyTo
    uploads/images.ts         # Every upload: sharp re-encode to WebP, stored in Postgres, served by /uploads/[file]; cover-images.ts (event covers) and vendors/vendor-gallery.ts (T-805) build on it
  store/
    store.ts                  # Redux store config
    invitationApi.ts          # RTK Query API slice
    vendorApi.ts              # Vendor endpoints, injected into invitationApi
    ReduxProvider.tsx          # Provider wrapper
prisma/
  schema.prisma               # DB schema (Invitation model, RsvpStatus enum)
src/middleware.ts              # Account route protection (session cookie present)
```

## Database Schema

- `Invitation` (`invitations`): id (cuid), name, status (PENDING|CONFIRMED|DECLINED|RESCINDED), plusOne, accessToken (unique secret in the guest's ticket link `/e/<slug>/i/<token>`), admittedCount (people let in at the door, at most plusOne + 1; a host setting the status to pending clears it and the invitation's check-ins), respondedAt? (when the status last left pending, by a host or a check-in; cleared by pending; counts Replies on the console Overview), eventId → Event (required, cascade delete), createdAt, updatedAt. The date and venue come from the event. Reads return `ticketUrl` and a QR code made from the token (nothing is stored)
- `Event` (`events`): id (cuid), ownerId → User (cascade delete), slug (unique), type (WEDDING|BIRTHDAY|CORPORATE|OTHER), title, date (UTC) + timezone (IANA), venueName?, venueAddress?, rsvpDeadline?, page content (hostNames?, headline?, tagline?, dressCode?, coverImageUrl?, notes?, and JSON `familyLines` / `colorPalette`, typed in `src/lib/event-content.ts` and `[]` when unset), createdAt, updatedAt
- `CheckIn` (`check_ins`): id (cuid), invitationId → Invitation, eventId → Event (both cascade delete), count, checkedInByUserId? → User or doorLinkId? → DoorLink (both set null), createdAt. One row per admission at the door (T-504)
- `DoorLink` (`door_links`): id (cuid), eventId → Event (cascade delete), name, tokenHash (SHA-256 of the token in `/door/<token>`; the token is shown once), createdAt, revokedAt?, expiresAt. A door helper's check-in link (T-506)
- `OperatorAction` (`operator_actions`): id (cuid), operatorId? → User (set null: the row outlives the account), role (at the time), targetType (USER|VENDOR|PLACEMENT|REVIEW|REPORT|STAFF), targetId, action (e.g. `user.ban`), note?, metadata (Json), createdAt. The operator audit trail (T-702); never deleted
- `StaffInvite` (`staff_invites`): id (cuid), email (lowercased), role, tokenHash (SHA-256 of the token in `/staff-invite/<token>`, shown once), invitedById? → User (set null), createdAt, expiresAt (7 days), acceptedAt?, revokedAt?. An owner's invite for an email with no account (T-704); a new invite for the same email revokes the old one
- `EventImage` (`event_images`): id (uuid), eventId → Event (cascade delete), bytes (re-encoded WebP), contentType, createdAt. Uploaded covers, served at `/uploads/<id>.webp`
- `VendorProfile` (`vendor_profiles`, Phase 8, decided in `docs/decisions/vendors.md`): id (cuid), userId → User (unique, cascade delete), slug (unique, `/vendors/<slug>`; the vendor can change it once, `slugChangedAt?`), businessName, businessKind (REGISTERED|SOLE_TRADER), registrationNumber? (normalised, `RC1234567`), category + secondaryCategories (`VendorCategory`, at most two, never the primary), specialty?, description, country (ISO, from `vendor-countries.ts`), region (ISO 3166-2), serviceArea?, currency (from the country), priceBand? (1–4), eventTypes, phone?/whatsapp? (E.164), website?, instagram?, contactEmail? (never public), showPhonePublicly, termsVersion + termsAcceptedAt (the terms accepted at registration, `LEGAL.termsVersion`), status (DRAFT|PENDING_REVIEW|VERIFIED|PUBLISHED|REJECTED|SUSPENDED), submittedAt? (when it last went to review), rejectionReason? (shown to the vendor), suspensionReason? (T-813, shown to the vendor while suspended), verifiedAt?, verifiedByUserId? → User (set null), publishedAt?, createdAt, updatedAt. Public only when PUBLISHED and the owner isn't banned (`publicVendorWhere()` in `vendor.repo.ts`)
- `VendorBooking` (`vendor_bookings`, T-810): id (cuid), vendorId → VendorProfile (cascade delete), eventId? → Event (set null; T-812), title, startsAt + endsAt (UTC, CHECK end after start) + timezone (IANA), venueName?, status (INQUIRY|TENTATIVE|CONFIRMED|CANCELLED), notes? (private), createdAt, updatedAt. `VendorProfile.showAvailability` (default off) shows CONFIRMED and TENTATIVE days on the public page; `calendarTokenHash?` (SHA-256 of the token in `/vendor-calendar/<token>/calendar.ics`, shown once) and `calendarFeedCreatedAt?` are the subscribe feed (T-816), null while off
- `VendorInquiry` (`vendor_inquiries`, T-811): id (cuid), vendorId → VendorProfile (cascade delete), eventId? → Event and fromUserId? → User (both set null), name, email, phone? (E.164), eventDate? (date only), venue?, guests?, message, status (NEW|REPLIED|ARCHIVED), createdAt, updatedAt. `VendorBooking.inquiryId?` (unique) is the booking added from it
- `EventVendor` (`event_vendors`, T-812): id (cuid), eventId → Event and vendorId → VendorProfile (both cascade delete; unique together), role?, status (INVITED|ACCEPTED|DECLINED), bookingId? → VendorBooking (unique, set null), createdAt, updatedAt. Attaching makes a TENTATIVE booking; the vendor's answer confirms or cancels it. Vendors see an event's title, date, venue and confirmed headcount, never its guests
- `VendorStatsDaily` (`vendor_stats_daily`, T-815): vendorId → VendorProfile (cascade) + day (DATE, Lagos time) as the key, profileViews, homepageImpressions, directoryImpressions. Counted by the pages that show vendors through `countVendorStat()` (`src/server/vendors/vendor-stats.ts`, after the response; not bots, prefetches, the owner or operators). Inquiries are read from `vendor_inquiries`, not stored here
- `VendorReview` (`vendor_reviews`, T-817a): id (cuid), vendorId → VendorProfile and authorUserId → User (both cascade), eventVendorId? → EventVendor (set null; an Attendly booking), rating (1–5, CHECK), text, eventDate? (date only), eventType?, vendorReply? + vendorRepliedAt? (the vendor's one reply, T-817b), hiddenAt? + hiddenReason? (hidden by an operator with `vendorReviewRepo.setHidden()`, T-817c: out of everything public except its author's own view), createdAt, updatedAt. Unique on (vendorId, authorUserId, eventVendorId); one general review per person is checked under a lock in `vendorReviewRepo.create()`. "Verified booking" (ACCEPTED link, event passed) is computed on read, never stored; public reads leave out hidden reviews
- `VendorImage` (`vendor_images`): like `EventImage` plus position (lowest is the cover); served by `/uploads` too; at most 12 and 24 MB per profile (T-805). `VendorDocument` (`vendor_documents`): verification documents (kind, bytes, contentType, reviewedAt?, reviewNote?), private, never served by `/uploads`; unreviewed ones are under review, reviewed ones are deleted after 30 days (`npm run vendors:purge-documents`, T-806). `VendorPlacement` (`vendor_placements`): vendorId, category (never OTHER), startsAt, endsAt, source (MANUAL|PAID), paymentRef?, amountPaid? (minor units), currency?, createdByUserId? → User (set null), orderId? → PlacementOrder (set null). `PlacementOrder` (`placement_orders`, T-814a): vendorId, reference (unique, `ATT-7K3QX2`, quoted on the bank transfer), category, months (1–6), startNextMonth, monthlyPrice + amount (minor units) + currency, status (AWAITING_PAYMENT|PAID|CANCELLED), expiresAt (7 days; a late payment can still be confirmed), paymentRef?, paidAt?, confirmedByUserId? → User (set null), cancelledAt?. Only `fulfilPlacementOrder()` in `placement-order.repo.ts` turns an order into PAID placements (one per month), for the operator's "Mark paid" now and the provider's webhook later (T-814b). Suspending a vendor ends their placements (running end now, upcoming deleted). All cascade with the profile; CHECK constraints in the migration guard price band, secondary categories and placements
- `Report` (`reports`, T-707): id (cuid), reporterUserId? → User (set null), reporterEmail? (lowercased), targetType (`ReportTargetType`: VENDOR) + targetId (no foreign key: a report outlives the listing), reason (a `REPORT_REASONS` value), details, status (NEW|RESOLVED|DISMISSED), resolution? (staff only), decidedAt?, decidedByUserId? → User (set null), createdAt. A CHECK keeps a decided report's note and time. Only `reportRepo.decide()` decides one, with its audit row
- Better Auth tables: `users`, `sessions`, `accounts`, `verifications` (create users through Better Auth, never with Prisma directly). The admin plugin adds `role` ("user", or a staff role; null on older accounts means "user"), `banned`, `banReason`, `banExpires` to `users` and `impersonatedBy` to `sessions`

## Auth Flow

- **Accounts**: Better Auth email + password (`/signup`, `/login`), endpoints at `/api/auth/*`, server instance from `getAuth()` in `src/server/auth/auth.ts`, client in `src/lib/auth-client.ts`
- **Dashboard pages** (`/dashboard/events/[eventId]/*`) and the event API (`/api/events/...`): owning the event is the permission; other accounts get 404, signed-out users go to `/login` (pages) or get 401 (API)
- **Guests and door helpers** have no accounts: a guest's ticket link (`/e/<slug>/i/<token>`) and a door helper's link (`/door/<token>`) carry the credential in the URL. The shared-PIN flow was removed in T-508a
- **Operators** (Attendly staff, Phase 7): Better Auth's `admin` plugin with three roles from `src/lib/operator-roles.ts`: owner (everything, incl. staff and billing), admin (verify, suspend, placements, ban, impersonate) and support (read, resolve reports). Operators can never impersonate each other. The first owner comes from `OPERATOR_EMAIL` in `npm run db:seed`
- **Bans and impersonation** (T-703): a ban sets the plugin's `banned` / `banReason` / `banExpires` and deletes the account's sessions, in one transaction with its audit row (`operatorUserRepo.ban`); the plugin then refuses the account at sign-in with the reason (`bannedUserMessage` in `auth.ts`). Staff and your own account can't be banned or impersonated. Impersonation goes through the plugin (a one-hour session with `impersonatedBy`, the operator's session kept in an `admin_session` cookie); `ImpersonationBanner` shows on the dashboard and account pages with "End now" (`endImpersonation`). Start and end are audited; one that runs out by itself has no end row, and the operator logs in again
- **Staff** (T-704): owners manage roles at `/dashboard/operator/staff` through `staffRepo` (role column written directly, in a serializable transaction with the audit row). There is always at least one owner: demoting or removing the last one is refused. An invite grants its role only to an account with the invited email that opens the link, and never lowers a role the account already has
- Session helpers live in `src/server/auth/current-user.ts`: `getCurrentUser()` and `requireUser()` (401). Route handlers pass `request.headers`; pages and server actions call them without arguments
- **Middleware** is optimistic for accounts: it only checks a Better Auth session cookie is present (`getSessionCookie()`), redirecting to `/login` (pages) or returning 401 (API). It only covers `/dashboard`, `/api/events`, `/api/operator` and `/api/vendor` (not the public `/api/vendors`); a signed-out visit to `/dashboard/vendor/new` goes to `/signup?next=` instead

## Environment Variables

All required variables are validated at startup (`src/instrumentation.ts` -> `src/server/env.ts`); the server exits if any is missing. Read them with `getEnv()`, not `process.env`.

- `DATABASE_URL` - PostgreSQL connection string (required)
- `BETTER_AUTH_SECRET` - Signs session cookies; at least 32 characters (required, generate with `openssl rand -base64 32`)
- `BETTER_AUTH_URL` - Public app URL for Better Auth, e.g. `http://localhost:3000` (required)
- `NEXT_PUBLIC_BASE_URL` - App URL for QR codes (default: http://localhost:3000)
- `RESEND_API_KEY`, `EMAIL_FROM` - Send email through Resend (`EMAIL_FROM` like `Attendly <hello@yourdomain.com>`, on a domain verified in Resend). Optional: without them, development logs emails (with their links) to the console, and production skips them (sign-up still works; verification and password-reset emails aren't sent, and the verify banner is hidden)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` - Google sign-in (OAuth client from Google Cloud; redirect URI `BETTER_AUTH_URL/api/auth/callback/google`). Optional, both or neither: without them the "Continue with Google" button is hidden
- `PLACEMENT_BANK_NAME`, `PLACEMENT_BANK_ACCOUNT_NAME`, `PLACEMENT_BANK_ACCOUNT_NUMBER` - The account vendors pay homepage placements into by transfer (T-814a). Optional, all three or none: without them placements aren't on sale (the promote page says so, the API returns 409)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `OPERATOR_EMAIL` - Only inputs to `npm run db:seed`, not app settings: the account to create (email, password of 8+ characters, optional display name, default `Admin`) and the account to make an operator owner (created by the seed or already signed up). Set `ADMIN_EMAIL`, `OPERATOR_EMAIL` or both

## Key Patterns

- Event times are stored in UTC with an IANA `timezone`; hosts enter wall-clock times. Convert with `zonedTimeToUtc()` (and back to a form value with `utcToZonedLocal()`) and display with `formatEventDateTime()` / `formatEventDate()` / `formatEventTime()` from `src/lib/timezones.ts`; invitations carry `eventTimezone` for this (built on `Intl`, no date library)

- Event-scoped code calls `requireEventOwner(eventId, headers?)` (`src/server/events/require-event-owner.ts`): 401 when signed out, the same 404 for a missing event and someone else's event, and returns `{ user, event }`. Ownership is the only permission; every account has the same powers

- Vendor code calls `requireVendorProfile(headers?)` (`src/server/vendors/require-vendor-profile.ts`), the one place that resolves the caller's profile: with headers 401 signed out and 404 without a profile; without headers (pages) `/login` or `/dashboard/vendor/new`. Returns `{ user, profile }`; there's no way to address another account's profile under `/api/vendor`

- Operator pages, server actions and routes call `requireOperator(permission?, headers?)` (`src/server/auth/require-operator.ts`), e.g. `requireOperator({ vendor: ["verify"] }, request.headers)`: with headers 401 signed out, 404 for a non-operator, 403 without the permission; without headers (pages, actions) `/login` or a 404 page. `getOperator()` returns `{ user, role }` or null for pages that only change what they show. Permission checks never live in components. Console pages go under `/dashboard/operator/*` (each page calls the guard itself, not only the layout; add the section to `CONSOLE_SECTIONS` with its permission), their API under `/api/operator/*`. Every operator write calls `recordOperatorAction(tx, operator, ...)` inside the transaction that makes the change

- App screens use the design tokens (`bg-ink`, `text-slate`, `font-display`) and the components in `src/components/ui/`; add a `Button` variant rather than overriding its colours with `className`. Ember and lime take ink text, never white. Motion is CSS only and stops under `prefers-reduced-motion` (a global rule in `globals.css`). Controls are at least 44px tall
- Server Components by default; `'use client'` for interactive UI
- RTK Query for data fetching with tag-based cache invalidation. Event-scoped hooks (`useGetEventInvitationsQuery`, `useCreateEventInvitationMutation`, ...) live in `src/store/eventInvitationApi.ts`; their tags carry the event id, so a write only refetches that event's data
- Repositories in `src/server/repositories/` hold all Prisma operations; route handlers stay thin
- Invitation and metrics repository functions take `eventId` and only touch that event's invitations; another event's invitation behaves like a missing one
- `utils.ts` has status converters between Prisma enums and app types
- Path alias: `@/*` maps to `./src/*`
- Security headers and the Content Security Policy live in `next.config.ts`. Everything loads from `'self'`; adding an external script, font, image or API means updating the CSP, or the browser blocks it
- The event page's colours and fonts come from theme presets (`src/lib/themes.ts`, `Event.theme`), set as `--event-*` CSS variables at the `/e/[slug]` root; components under `src/components/home/` use `var(--event-*)`, never hex values
- Wording that depends on the event type (wedding vs birthday vs corporate) comes from `copyFor(type)` in `src/lib/event-copy.ts`; don't hard-code "wedding" in guest-facing text
- Pagination defaults: 10 items per page
- Tests: Vitest, colocated as `*.test.ts` (unit) and `*.db.test.ts` (real Postgres, tables truncated before each test)
- `src/app/api/tenant-isolation.db.test.ts` discovers every API route; a new route fails it until it's added to `ROUTE_POLICY` ("victim": must refuse another account's data, "own": works on the caller's data, "operator": every route under `/api/operator/`, must 404 for a plain account, or "not tenant data")
