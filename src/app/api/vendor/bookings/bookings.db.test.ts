import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/server/db/client";
import { localDate, addDays } from "@/lib/vendor-bookings";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as bookings from "./route";
import * as booking from "./[id]/route";
import * as availability from "../availability/route";
import VendorCalendarPage from "../../../dashboard/vendor/calendar/page";
import VendorPage from "../../../vendors/[slug]/page";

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

const LAGOS = "Africa/Lagos";

async function signIn(email = "dj@example.com", slug = "dj-kaycee"): Promise<VendorProfile> {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug,
    businessName: "DJ Kaycee",
    businessKind: "SOLE_TRADER",
    category: "DJ_MUSIC",
    description: "Afrobeats, amapiano and old school.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    instagram: "djkaycee",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, { status: "PUBLISHED", publishedAt: new Date() }))!;
}

const gig = {
  title: "Ngozi & Dapo, white wedding",
  startsAt: "2027-05-22T14:00",
  endsAt: "2027-05-22T23:00",
  timezone: LAGOS,
  venueName: "The Glasshouse",
  status: "CONFIRMED",
  notes: "Bring the second deck",
};

const request = (url: string, method: string, body?: unknown, cookie = browser.cookie) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: cookie ? { cookie } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const create = (body: unknown, cookie?: string) =>
  bookings.POST(request("/api/vendor/bookings", "POST", body, cookie), undefined);
const list = (from: string, to: string, cookie?: string) =>
  bookings.GET(
    request(`/api/vendor/bookings?from=${from}&to=${to}`, "GET", undefined, cookie),
    undefined,
  );
const update = (id: string, body: unknown) =>
  booking.PUT(request(`/api/vendor/bookings/${id}`, "PUT", body), ctx(id));
const remove = (id: string) =>
  booking.DELETE(request(`/api/vendor/bookings/${id}`, "DELETE"), ctx(id));

type Saved = {
  booking: { id: string; startsAt: string; endsAt: string };
  sameDay: { title: string }[];
};

describe("the vendor calendar API", () => {
  it("needs an account with a vendor profile", async () => {
    expect((await create(gig, "")).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await create(gig)).status).toBe(404);
    expect((await list("2027-05-01", "2027-05-31")).status).toBe(404);
  });

  it("stores a booking's wall-clock times in UTC, with its zone", async () => {
    const profile = await signIn();

    const response = await create(gig);

    expect(response.status).toBe(201);
    const { booking: saved } = (await response.json()) as Saved;
    expect(saved).toMatchObject({
      startsAt: "2027-05-22T13:00:00.000Z",
      endsAt: "2027-05-22T22:00:00.000Z",
    });
    expect(await prisma.vendorBooking.findFirstOrThrow()).toMatchObject({
      vendorId: profile.id,
      title: gig.title,
      timezone: LAGOS,
      venueName: "The Glasshouse",
      status: "CONFIRMED",
      notes: "Bring the second deck",
      eventId: null,
    });
  });

  it.each([
    ["an end before the start", { endsAt: "2027-05-22T13:00" }, "endsAt"],
    ["more than two weeks", { endsAt: "2027-06-10T13:00" }, "endsAt"],
    ["an unknown time zone", { timezone: "Mars/Olympus" }, "timezone"],
    ["no title", { title: "  " }, "title"],
    ["an unknown status", { status: "MAYBE" }, "status"],
  ])("refuses %s", async (_case, change, field) => {
    await signIn();
    const response = await create({ ...gig, ...change });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { details: { fieldErrors: Record<string, string[]> } };
    expect(Object.keys(body.details.fieldErrors)).toContain(field);
    expect(await prisma.vendorBooking.count()).toBe(0);
  });

  it("warns about other live bookings the same day, without refusing", async () => {
    await signIn();
    await create({
      ...gig,
      title: "Morning portraits",
      startsAt: "2027-05-22T09:00",
      endsAt: "2027-05-22T11:00",
    });
    await create({ ...gig, title: "Called off", status: "CANCELLED" });

    const response = await create(gig);

    expect(response.status).toBe(201);
    expect(((await response.json()) as Saved).sameDay.map(({ title }) => title)).toEqual([
      "Morning portraits",
    ]);
    expect(await prisma.vendorBooking.count()).toBe(3);
  });

  it("lists the bookings touching a range, and only the caller's", async () => {
    await signIn("other@example.com", "other");
    await create({ ...gig, title: "Someone else's gig" });
    await signIn();
    await create(gig);
    await create({
      ...gig,
      title: "June gig",
      startsAt: "2027-06-05T14:00",
      endsAt: "2027-06-05T20:00",
    });

    const response = await list("2027-05-01", "2027-05-31");

    const { bookings: found } = (await response.json()) as { bookings: { title: string }[] };
    expect(found.map(({ title }) => title)).toEqual([gig.title]);
    expect((await list("2027-01-01", "2027-12-31")).status).toBe(400);
  });

  it("edits and cancels the caller's bookings, and gives another vendor's a 404", async () => {
    await signIn("other@example.com", "other");
    const theirs = ((await (await create(gig)).json()) as Saved).booking.id;
    await signIn();
    const mine = ((await (await create(gig)).json()) as Saved).booking.id;

    expect((await update(mine, { ...gig, status: "CANCELLED", venueName: "" })).status).toBe(200);
    expect(await prisma.vendorBooking.findUniqueOrThrow({ where: { id: mine } })).toMatchObject({
      status: "CANCELLED",
      venueName: null,
    });
    expect((await update(theirs, { ...gig, title: "Hacked" })).status).toBe(404);
    expect((await remove(theirs)).status).toBe(404);
    expect((await prisma.vendorBooking.findUniqueOrThrow({ where: { id: theirs } })).title).toBe(
      gig.title,
    );

    expect((await remove(mine)).status).toBe(204);
    expect(await prisma.vendorBooking.count({ where: { id: mine } })).toBe(0);
  });

  it("keeps a booking when its Attendly event is deleted", async () => {
    const profile = await signIn();
    const host = await prisma.user.create({
      data: { id: crypto.randomUUID(), name: "Host", email: "h@example.com" },
    });
    const event = await prisma.event.create({
      data: {
        ownerId: host.id,
        slug: "e",
        type: "WEDDING",
        title: "Wedding",
        date: new Date("2027-05-22T13:00:00Z"),
        timezone: LAGOS,
      },
    });
    const linked = await prisma.vendorBooking.create({
      data: {
        vendorId: profile.id,
        eventId: event.id,
        title: "Wedding",
        startsAt: new Date("2027-05-22T13:00:00Z"),
        endsAt: new Date("2027-05-22T22:00:00Z"),
        timezone: LAGOS,
      },
    });

    await prisma.event.delete({ where: { id: event.id } });

    expect(
      (await prisma.vendorBooking.findUniqueOrThrow({ where: { id: linked.id } })).eventId,
    ).toBeNull();
  });
});

describe("public availability", () => {
  const strip = async () => {
    browser.cookie = "";
    // The root layout provides the store the inquiry form (T-811) uses
    const html = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({ params: Promise.resolve({ slug: "dj-kaycee" }) }),
      ),
    );
    return html.includes("Availability") ? html : null;
  };

  it("is off by default, and then shows taken days only, nothing about the bookings", async () => {
    const profile = await signIn();
    const today = localDate(new Date(), LAGOS);
    const day = (n: number) => addDays(today, n);
    for (const [n, title, status] of [
      [3, "Secret client wedding", "CONFIRMED"],
      [5, "Held for Adaeze", "TENTATIVE"],
      [7, "Someone asked", "INQUIRY"],
      [9, "Called off", "CANCELLED"],
    ] as const) {
      await create({
        ...gig,
        title,
        status,
        startsAt: `${day(n)}T14:00`,
        endsAt: `${day(n)}T20:00`,
      });
    }

    expect(await strip()).toBeNull();

    await vendorRepo.update(profile.id, { showAvailability: true });
    const html = (await strip())!;

    // Every day number the screen-reader sentences call taken
    const taken = new Set(
      [...html.matchAll(/Taken on the ([^<]+)</g)].flatMap(([, days]) =>
        days!.match(/\d+/g)!.map(Number),
      ),
    );
    const dayNumber = (n: number) => Number(day(n).slice(8));
    expect([...taken].sort((a, b) => a - b)).toEqual(
      [dayNumber(3), dayNumber(5)].sort((a, b) => a - b),
    );
    for (const secret of [
      "Secret client wedding",
      "Held for Adaeze",
      "Someone asked",
      "The Glasshouse",
      "second deck",
    ]) {
      expect(html).not.toContain(secret);
    }
  });

  it("is switched by the vendor from the calendar", async () => {
    const profile = await signIn();
    const response = await availability.PUT(
      request("/api/vendor/availability", "PUT", { show: true }),
      undefined,
    );
    expect(await response.json()).toEqual({ show: true });
    expect((await vendorRepo.findById(profile.id))!.showAvailability).toBe(true);
  });
});

describe("the calendar page", () => {
  it("renders for a vendor, with the availability toggle as saved", async () => {
    await signIn();
    const html = renderToStaticMarkup(
      createElement(ReduxProvider, null, await VendorCalendarPage()),
    );
    expect(html).toContain("Add booking");
    expect(html).toContain("Show my availability publicly");
    expect(html).not.toContain("checked");
  });
});
