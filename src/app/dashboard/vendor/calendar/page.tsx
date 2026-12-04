import type { Metadata } from "next";
import { requireVendorProfile } from "@/server/vendors/require-vendor-profile";
import { VendorNav } from "@/components/vendor/vendor-nav";
import { categoryLabel } from "@/lib/vendor-categories";
import { DEFAULT_VENDOR_COUNTRY, regionName, vendorCountry } from "@/lib/vendor-countries";
import { localDate } from "@/lib/vendor-bookings";
import { listTimeZones } from "@/lib/timezones";
import { VendorCalendar } from "./vendor-calendar";

export const metadata: Metadata = { title: "Calendar · Attendly" };

/**
 * The vendor's calendar (T-810): bookings by month and the next 90 days, added by hand so gigs
 * from outside Attendly count too, and a feed to subscribe to from a calendar app (T-816). Any
 * vendor can use it, verified or not
 */
export default async function VendorCalendarPage() {
  const { profile } = await requireVendorProfile();
  const timeZone =
    vendorCountry(profile.country)?.timeZone ?? vendorCountry(DEFAULT_VENDOR_COUNTRY)!.timeZone;

  return (
    <main className="px-6 pt-12 pb-18">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-mono text-[13px] text-slate">
          VENDOR · {categoryLabel(profile.category).toUpperCase()} ·{" "}
          {regionName(profile.country, profile.region).toUpperCase()}
        </p>
        <h1 className="mt-2 font-display text-[clamp(2.75rem,6vw,4.5rem)] leading-none font-extrabold tracking-tight break-words">
          {profile.businessName}
        </h1>
        <div className="mt-6">
          <VendorNav />
        </div>

        <VendorCalendar
          today={localDate(new Date(), timeZone)}
          timeZone={timeZone}
          timeZones={listTimeZones()}
          showAvailability={profile.showAvailability}
          feedCreatedAt={profile.calendarFeedCreatedAt?.toISOString() ?? null}
        />
      </div>
    </main>
  );
}
