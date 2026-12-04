# Vendor data model (T-801)

**Status:** decided, 2026-12-03. Two values (marked _pending adviser_) are defaults until the compliance adviser confirms them; changing them touches config and copy, not the schema.

This settles what T-802 builds and what T-803 to T-813 can rely on: categories, geography, verification documents and their retention, and how prices are shown. The Phase 8 scope decisions in `docs/TICKETS.md` (a vendor is a `User` with a `VendorProfile`, publishing requires verification, and so on) still hold; this doc doesn't repeat them.

## Summary

| Question           | Decision                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Categories         | Fixed `VendorCategory` enum, one primary + up to two secondary, free-text `specialty`                |
| Country            | ISO 3166-1 alpha-2, only from a supported-country table; Nigeria (`NG`) is the only entry at launch  |
| Region             | ISO 3166-2 code from that country's list (`NG-LA`), required                                         |
| Service area       | Free text, optional, up to 120 characters                                                            |
| Verification       | Per country and business kind, from the same table                                                   |
| Document retention | Deleted 30 days after approval or rejection, at once when the account is deleted (_pending adviser_) |
| Pricing            | Optional price band 1–4, relative to the category; no amounts in v1                                  |

## 1. Categories

A fixed Postgres enum, so filters, placement sales and URLs stay clean. The long tail goes in `OTHER` plus `specialty`.

| Enum value         | Label                   | URL value          |
| ------------------ | ----------------------- | ------------------ |
| `PHOTOGRAPHY`      | Photography             | `photography`      |
| `VIDEOGRAPHY`      | Videography             | `videography`      |
| `CATERING`         | Catering                | `catering`         |
| `VENUE`            | Venues                  | `venues`           |
| `DJ_MUSIC`         | DJs & music             | `dj-music`         |
| `LIVE_BAND`        | Live bands              | `live-bands`       |
| `PLANNING`         | Planning & coordination | `planning`         |
| `DECOR_FLORALS`    | Decor & florals         | `decor-florals`    |
| `CAKE_DESSERTS`    | Cakes & desserts        | `cakes-desserts`   |
| `MAKEUP_HAIR`      | Makeup & hair           | `makeup-hair`      |
| `ATTIRE_TAILORING` | Attire & tailoring      | `attire-tailoring` |
| `ASO_EBI_FABRICS`  | Aso ebi & fabrics       | `aso-ebi-fabrics`  |
| `TRANSPORT`        | Transport               | `transport`        |
| `MC_HOST`          | MCs & hosts             | `mc-hosts`         |
| `RENTALS`          | Rentals                 | `rentals`          |
| `SECURITY_USHERS`  | Security & ushers       | `security-ushers`  |
| `OTHER`            | Other                   | `other`            |

- Labels and URL values live in `src/lib/vendor-categories.ts` (T-802), in this order, which is also the order of dropdowns and filters. The directory never shows an enum value.
- A vendor picks **one primary category** and **up to two secondary** ones. Secondary categories can't repeat the primary or each other. The directory matches a category filter against all three; the primary is shown on cards.
- **Placements** (T-809, T-814a) can be bought in the primary or a secondary category, never in `OTHER`: a homepage tab called "Other" sells nothing. `OTHER` vendors still appear in the directory.
- `specialty` is optional free text, up to 60 characters ("Small-chops", "Drone footage"). It's searched by `?q=` and shown under the category; it is never a filter.
- **Adding a category** is a migration (`ALTER TYPE ... ADD VALUE`) plus a row in the table. Removing or renaming one is not done; relabel instead. Expect a few additions once the directory has real vendors, and decide them from `OTHER` specialties.
- **Event types served** reuse the existing `EventType` enum (wedding, birthday, corporate, other). At least one is required, so the directory's `?eventType=` filter has something to match.

## 2. Geography

### Country

`country` is an ISO 3166-1 alpha-2 code, uppercase (`NG`). **Vendors can only pick a supported country**, one with an entry in a `VENDOR_COUNTRIES` table in `src/lib/vendor-countries.ts`:

```ts
{
  code: "NG",
  currency: "NGN",
  regionLabel: "State",
  regions: [{ code: "NG-AB", name: "Abia" }, /* ... */ { code: "NG-FC", name: "Federal Capital Territory" }],
  businessKinds: { REGISTERED: {...}, SOLE_TRADER: {...} }, // section 3
}
```

The reason for the table: an operator can only verify documents they know how to check, so a country goes live when its document rules are written down, not before. At launch the table has Nigeria alone, and the dropdown shows it first (and only). Someone outside Nigeria sees "Attendly isn't open to vendors in your country yet" with the contact email, rather than a form they can't finish.

**Adding a country** is one table entry (currency, region list, document rules) after the compliance adviser has approved its document rules. No migration. Country names come from `Intl.DisplayNames`, not hard-coded strings.

`currency` (ISO 4217) is set from the country when the profile is created or its country changes. Vendors don't choose it. It's stored on the profile so a future priceFrom amount (section 4) or placement price has its currency next to it.

### Region

`region` is required and holds an **ISO 3166-2 code from the country's list**, for Nigeria the 36 states plus the FCT (`NG-LA` for Lagos, `NG-FC` for Abuja). This is stricter than the "free text checked against a list" in the ticket: since every supported country must have a list, storing the code gives clean filter URLs (`?region=NG-LA`) and lets us rename a display name without a data migration. The label above the field comes from the table ("State" for Nigeria).

### Service area

`serviceArea` is optional free text, up to 120 characters ("Lagos, Ogun and destination weddings"). It's shown on the profile and searched by `?q=`, never filtered on. Radius or city-level search is a later ticket and would add coordinates, not replace `region`.

## 3. Verification

A vendor uploads documents, an operator checks them (T-806), and only a verified profile can publish. The rules are per country and per business kind, read from `VENDOR_COUNTRIES` by both the vendor's verification page and the operator queue.

### Nigeria

| Business kind | Registration number                                                                                   | Documents                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `REGISTERED`  | Required: an RC (company), BN (business name) or IT (incorporated trustees) number, e.g. `RC 1234567` | CAC certificate or CAC status report (`CAC_CERTIFICATE`)                                                                                    |
| `SOLE_TRADER` | None                                                                                                  | One government ID (`GOVERNMENT_ID`): NIN slip, driver's licence, international passport or voter's card; and a selfie holding it (`SELFIE`) |

- **Registration number** is stored normalised: uppercase, no spaces (`RC1234567`), validated as `^(RC|BN|IT)\d{1,8}$` after normalising. The operator checks it on CAC's public search and that the registered name matches `businessName` (or is clearly the same business). This check is what makes the certificate hard to fake, so the review screen in T-806 shows the number with the documents.
- **We don't store ID numbers.** No NIN, licence or passport number field: the operator reads the document, compares the selfie, and the document is deleted (below). Storing the number would add a sensitive field we'd have to protect forever, for no gain.
- **Selfie holding the ID** rather than a bare selfie, so the operator can match the face to the document in one picture. _Pending adviser:_ whether a sole trader needs anything more (for example a utility bill), which would be a new document kind and a table change, not a schema change beyond the enum.
- `OTHER` documents are allowed as a supplement (a letter, a second page) but never satisfy a requirement on their own.
- A document kind is "provided" when at least one document of that kind has been uploaded since the last rejection. The vendor can submit for review once every required kind is provided.

### Storage and access

- Documents are bytes in Postgres (`vendor_documents`), like covers, but **never served by `/uploads`**. The owner reads them at `/api/vendor/documents/[id]` and operators at `/api/operator/vendors/[id]/documents/[docId]`.
- Limits: JPEG, PNG, WebP or PDF; 5 MB per file; at most 6 documents per profile at a time (uploading a 7th asks the vendor to delete one).
- Images are re-encoded with `sharp` (which strips EXIF data such as location). PDFs are checked for the `%PDF-` header and kept as uploaded.
- Every document response sends `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`, so a hostile PDF can't run script in our origin; PDFs are sent with `Content-Disposition: attachment`.
- Virus scanning is a noted follow-up (T-806), not built in v1.

### Retention _(pending adviser)_

Documents exist to let an operator make one decision. After that they're a liability, and the NDPA's data minimisation and storage limitation principles point the same way. Default rules:

| When                                                              | What happens to the documents                                                                                    |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Approved                                                          | Deleted **30 days** after `verifiedAt` (time to answer a dispute or a report about the listing)                  |
| Rejected                                                          | Deleted 30 days after the rejection (as built in T-806, a resubmission doesn't restart the clock)                |
| Vendor deletes a document before submitting                       | Deleted at once                                                                                                  |
| Account or profile deleted                                        | Deleted at once by the cascade (database backups age out on their own schedule, which the privacy policy states) |
| Re-review (business name or number changed, verification revoked) | The vendor uploads again; the old documents are already gone                                                     |

What stays after deletion is the decision, not the evidence: `verifiedAt`, `verifiedByUserId`, and the audit row (T-702) recording which document kinds were checked and, for a registered business, the registration number. That's enough to show a listing was verified and by whom.

The deletion runs as a scheduled job once T-904 has a job runner. Until then an operator runs `npm run vendors:purge-documents` weekly against the production `DATABASE_URL` (or the equivalent SQL, `DELETE FROM vendor_documents WHERE "reviewedAt" < now() - interval '30 days';`), and the verification queue shows how many documents are overdue (T-806).

The privacy policy gains a "Vendors" section in T-806 that lists the documents, why we collect them and these retention periods; bump `LEGAL.privacyVersion` then.

## 4. Pricing display

`priceBand` is an optional integer 1–4, shown as the currency symbol repeated (₦ to ₦₦₦₦ for Nigeria) with a label: **Budget, Mid-range, Premium, Luxury**.

- **The band is relative to the category**, not an amount. A ₦₦ caterer and a ₦₦ photographer cost different sums, and a fixed naira table per band would be wrong for most categories and out of date within a year of inflation. The vendor picks the band that describes them among vendors of their kind; the help text on the field says so.
- **No `priceFrom` in v1.** Exact prices go stale, vendors dislike publishing them, and a stale "from ₦150,000" does more harm than no number. If vendors ask for it later, it's an optional `priceFromMinor` (integer, minor units) using the profile's `currency`, per the phase's money rule, and needs no other change.
- The directory can filter by band later; v1 only displays it. A profile without a band shows nothing, not "Price on request".

## 5. Profile fields and limits

The rest of T-802's fields, with the limits T-803 and T-804 validate (zod, server side):

| Field               | Rule                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `businessName`      | 2–80 characters                                                                                                                                      |
| `slug`              | From `businessName` with `slugify()` (`src/lib/slug.ts`), unique among vendors only (a separate namespace from `/e/`), a counter suffix on collision |
| `description`       | Up to 2,000 characters; at least 80 to publish                                                                                                       |
| `phone`, `whatsapp` | Stored in E.164 (`+2348012345678`); a Nigerian local number (`0801 234 5678`) is converted on save                                                   |
| `website`           | `https://` URLs only                                                                                                                                 |
| `instagram`         | The handle without `@`, 1–30 characters of `[A-Za-z0-9._]`                                                                                           |
| `contactEmail`      | Optional; inquiries go to it, or to the account email when empty. Never shown publicly                                                               |
| `showPhonePublicly` | Default off                                                                                                                                          |

**Status transitions**, for the record (T-804, T-806 and T-813 implement them):

| From                    | To               | By                                                                                 |
| ----------------------- | ---------------- | ---------------------------------------------------------------------------------- |
| `DRAFT`, `REJECTED`     | `PENDING_REVIEW` | Vendor submits with every required document                                        |
| `PENDING_REVIEW`        | `VERIFIED`       | Operator approves                                                                  |
| `PENDING_REVIEW`        | `REJECTED`       | Operator rejects, with a reason the vendor sees                                    |
| `VERIFIED`              | `PUBLISHED`      | Vendor publishes (description, an image, a contact method)                         |
| `PUBLISHED`             | `VERIFIED`       | Vendor unpublishes                                                                 |
| `VERIFIED`, `PUBLISHED` | `PENDING_REVIEW` | Vendor changes business name or registration number; operator revokes verification |
| Any but `DRAFT`         | `SUSPENDED`      | Operator suspends                                                                  |
| `SUSPENDED`             | `VERIFIED`       | Operator reinstates; the vendor publishes again themselves                         |

Reinstating to `VERIFIED` rather than the previous status means no extra column, and a vendor coming back from a suspension looks over their listing before it goes live.

A banned account (T-703) hides its vendor profile from the directory, the homepage and `/vendors/[slug]` without changing the profile's status, so lifting the ban restores the listing as it was. Public queries filter on the user's `banned` flag.

## Changes to the tickets

- **T-802:** `region` holds an ISO 3166-2 code and is required; `registrationNumber` is stored normalised; `src/lib/vendor-categories.ts` and `src/lib/vendor-countries.ts` (Nigeria only) come with the schema.
- **T-806:** the document limits, response headers and retention rules above; a "Vendors" section in the privacy policy.
- **T-809 / T-814a:** no placements in `OTHER`.
- Open question 1 in Phase 8 is answered with defaults here; the adviser's confirmation is still needed before T-806 ships.
