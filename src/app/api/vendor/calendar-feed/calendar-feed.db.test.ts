import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorBookingStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as feedLink from "./route";
import * as feed from "../../../vendor-calendar/[token]/calendar.ics/route";
import VendorCalendarPage from "../../../dashboard/vendor/calendar/page";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/calendar",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

async function signIn(email = "dj@example.com"): Promise<VendorProfile> {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  return vendorRepo.create(user.id, {
    slug: email.split("@")[0]!,
    businessName: "DJ Kaycee",
    businessKind: "SOLE_TRADER",
    category: "DJ_MUSIC",
    country: "NG",
    region: "NG-LA",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
}

const request = (method: string) =>
  new NextRequest("http://localhost/api/vendor/calendar-feed", {
    method,
    headers: browser.cookie ? { cookie: browser.cookie } : {},
  });

async function turnOn(): Promise<{ url: string; webcalUrl: string; token: string }> {
  const response = await feedLink.POST(request("POST"), undefined);
  expect(response.status).toBe(201);
  const body = (await response.json()) as { url: string; webcalUrl: string };
  const token = /\/vendor-calendar\/([^/]+)\/calendar\.ics$/.exec(body.url)![1]!;
  return { ...body, token };
}

const fetchFeed = (token: string) =>
  feed.GET(new Request(`http://localhost/vendor-calendar/${token}/calendar.ics`), {
    params: Promise.resolve({ token }),
  });

const DAY = 24 * 60 * 60 * 1000;
function booking(
  vendorId: string,
  status: VendorBookingStatus,
  title: string,
  startsInDays = 30,
  extra: { notes?: string; venueName?: string } = {},
) {
  const startsAt = new Date(Date.now() + startsInDays * DAY);
  return prisma.vendorBooking.create({
    data: {
      vendorId,
      title,
      status,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 6 * 60 * 60 * 1000),
      timezone: "Africa/Lagos",
      ...extra,
    },
  });
}

describe("the vendor calendar feed (T-816)", () => {
  it("lists confirmed and tentative bookings, not inquiries, cancelled or long-past ones", async () => {
    const profile = await signIn();
    const confirmed = await booking(profile.id, "CONFIRMED", "Ngozi & Dapo", 30, {
      venueName: "The Glasshouse",
      notes: "Bring the second deck",
    });
    await booking(profile.id, "TENTATIVE", "Tola's 30th");
    await booking(profile.id, "INQUIRY", "Maybe a gala");
    await booking(profile.id, "CANCELLED", "Called off");
    await booking(profile.id, "CONFIRMED", "Last spring", -200);
    const { token, url, webcalUrl } = await turnOn();
    expect(webcalUrl).toBe(url.replace(/^https?:/, "webcal:"));

    const response = await fetchFeed(token);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const ics = (await response.text()).replace(/\r\n /g, "");
    expect(ics).toContain("X-WR-CALNAME:DJ Kaycee · Attendly\r\n");
    expect(ics).toContain(`UID:${confirmed.id}@attendly\r\n`);
    expect(ics).toContain("SUMMARY:Ngozi & Dapo\r\n");
    expect(ics).toContain("LOCATION:The Glasshouse\r\n");
    expect(ics).toContain("Bring the second deck");
    expect(ics).toContain("SUMMARY:Tola's 30th (tentative)\r\n");
    expect(ics).toContain("STATUS:TENTATIVE\r\n");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    for (const left of ["Maybe a gala", "Called off", "Last spring"]) {
      expect(ics).not.toContain(left);
    }
  });

  it("stores only a hash of the token, and a new link stops the old one", async () => {
    const profile = await signIn();
    const first = await turnOn();
    const stored = await prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(stored.calendarTokenHash).not.toContain(first.token);
    expect(stored.calendarFeedCreatedAt).not.toBeNull();

    const second = await turnOn();

    expect((await fetchFeed(first.token)).status).toBe(404);
    expect((await fetchFeed(second.token)).status).toBe(200);
  });

  it("is a 404 once turned off, for a made-up token, and while the vendor is banned", async () => {
    const profile = await signIn();
    const { token } = await turnOn();
    await prisma.user.update({ where: { id: profile.userId }, data: { banned: true } });
    expect((await fetchFeed(token)).status).toBe(404);
    await prisma.user.update({ where: { id: profile.userId }, data: { banned: false } });
    expect((await fetchFeed(token)).status).toBe(200);

    const off = await feedLink.DELETE(request("DELETE"), undefined);

    expect(off.status).toBe(200);
    expect((await fetchFeed(token)).status).toBe(404);
    expect((await fetchFeed("made-up")).status).toBe(404);
    const stored = await prisma.vendorProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(stored).toMatchObject({ calendarTokenHash: null, calendarFeedCreatedAt: null });
  });

  it("only ever has the caller's own bookings", async () => {
    const other = await signIn("other@example.com");
    await booking(other.id, "CONFIRMED", "Someone else's gig");
    await signIn();
    const { token } = await turnOn();

    expect(await (await fetchFeed(token)).text()).not.toContain("Someone else's gig");
  });

  it("refuses accounts that are signed out or have no profile", async () => {
    expect((await feedLink.POST(request("POST"), undefined)).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await feedLink.POST(request("POST"), undefined)).status).toBe(404);
    expect((await feedLink.DELETE(request("DELETE"), undefined)).status).toBe(404);
  });

  it("shows on the calendar page whether the feed is on, never the link", async () => {
    await signIn();
    const render = async () =>
      renderToStaticMarkup(createElement(ReduxProvider, null, await VendorCalendarPage()));
    expect(await render()).toContain("Get a subscribe link");

    const { token } = await turnOn();

    const html = await render();
    expect(html).toContain("Your link is on");
    expect(html).toContain("Get a new link");
    expect(html).not.toContain(token);
  });
});
