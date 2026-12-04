import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { Email } from "@/server/email/send-email";
import {
  vendorRepo,
  type VendorProfile,
  type VendorProfileInput,
} from "@/server/repositories/vendor.repo";
import { ReduxProvider } from "@/store/ReduxProvider";
import { sessionCookieFor, stubAuthEnv } from "../../../../../../tests/helpers/auth";
import * as inquiries from "./route";
import * as inquiry from "../../../vendor/inquiries/[id]/route";
import * as inquiryBooking from "../../../vendor/inquiries/[id]/booking/route";
import VendorPage from "../../../../vendors/[slug]/page";
import VendorInquiriesPage from "../../../../dashboard/vendor/inquiries/page";
import { inquiryEventOptions } from "@/server/vendors/vendor-inquiries";

const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/dashboard/vendor/inquiries",
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
const outbox = vi.hoisted(() => [] as Email[]);
vi.mock("@/server/email/send-email", () => ({
  canSendEmail: () => true,
  sendEmail: async (email: Email) => {
    outbox.push(email);
  },
}));

beforeAll(() => {
  stubAuthEnv();
});

// The rate limiters live as long as the module: each test sends from its own address
let ip = "";
beforeEach(() => {
  browser.cookie = "";
  outbox.length = 0;
  ip = `10.0.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
});

// A vendor account and profile, without signing in as it: its session cookie is returned
async function vendor(
  email = "lumen@example.com",
  { status = "PUBLISHED", ...fields }: Partial<VendorProfileInput> & { status?: VendorStatus } = {},
): Promise<{ profile: VendorProfile; cookie: string }> {
  const cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug: email.split("@")[0]!,
    businessName: "Lumen Studios",
    businessKind: "SOLE_TRADER",
    category: "PHOTOGRAPHY",
    description: "Documentary wedding photography.",
    country: "NG",
    region: "NG-LA",
    eventTypes: ["WEDDING"],
    instagram: "lumen",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
    ...fields,
  });
  outbox.length = 0;
  return {
    profile: (await vendorRepo.update(profile.id, { status, publishedAt: new Date() }))!,
    cookie,
  };
}

const valid = {
  name: "Amara Obi",
  email: "Amara@Example.com",
  phone: "0801 234 5678",
  eventDate: "2027-05-24",
  venue: "The Glasshouse",
  guests: "120",
  message: "Hi, are you free on May 24? We'd like two photographers.",
  eventId: "",
  website: "",
};

const send = (slug: string, body: unknown, cookie = browser.cookie) =>
  inquiries.POST(
    new NextRequest(`http://localhost/api/vendors/${slug}/inquiries`, {
      method: "POST",
      headers: { "x-real-ip": ip, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );

const vendorRequest = (url: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { cookie: browser.cookie },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const setStatus = (id: string, status: string) =>
  inquiry.PATCH(vendorRequest(`/api/vendor/inquiries/${id}`, "PATCH", { status }), {
    params: Promise.resolve({ id }),
  });
const addToCalendar = (id: string) =>
  inquiryBooking.POST(vendorRequest(`/api/vendor/inquiries/${id}/booking`, "POST"), {
    params: Promise.resolve({ id }),
  });

const signInAs = async (email: string) => {
  browser.cookie = await sessionCookieFor(email);
  outbox.length = 0;
  return prisma.user.findUniqueOrThrow({ where: { email } });
};

describe("POST /api/vendors/[slug]/inquiries", () => {
  it("saves the inquiry, emails it to the vendor with Reply-To the sender, and sends a receipt", async () => {
    const { profile } = await vendor("lumen@example.com", { contactEmail: "bookings@lumen.ng" });

    const response = await send("lumen", valid);

    expect(response.status).toBe(201);
    expect(await prisma.vendorInquiry.findFirstOrThrow()).toMatchObject({
      vendorId: profile.id,
      fromUserId: null,
      eventId: null,
      name: "Amara Obi",
      email: "amara@example.com",
      phone: "+2348012345678",
      eventDate: new Date("2027-05-24T00:00:00Z"),
      venue: "The Glasshouse",
      guests: 120,
      status: "NEW",
    });
    const [toVendor, receipt] = outbox;
    expect(toVendor).toMatchObject({
      to: "bookings@lumen.ng",
      replyTo: "amara@example.com",
      subject: "New inquiry from Amara Obi",
    });
    expect(toVendor!.text).toContain("two photographers");
    expect(toVendor!.text).toContain("Monday, May 24, 2027");
    expect(receipt).toMatchObject({
      to: "amara@example.com",
      subject: "Your message to Lumen Studios was sent",
    });
    // The receipt never carries the message: no relaying words to an address the sender picks
    expect(receipt!.text).not.toContain("two photographers");
  });

  it("emails the vendor's account address when they set no contact email", async () => {
    await vendor();
    await send("lumen", valid);
    expect(outbox[0]?.to).toBe("lumen@example.com");
  });

  it("pretends to a bot that filled the honeypot, and does nothing", async () => {
    await vendor();
    const response = await send("lumen", { ...valid, website: "http://spam.example" });
    expect(response.status).toBe(201);
    expect(await prisma.vendorInquiry.count()).toBe(0);
    expect(outbox).toEqual([]);
  });

  it("is a 404 for a vendor that isn't listed", async () => {
    await vendor("lumen@example.com", { status: "VERIFIED" });
    expect((await send("lumen", valid)).status).toBe(404);
    expect((await send("nobody", valid)).status).toBe(404);
    expect(await prisma.vendorInquiry.count()).toBe(0);
  });

  it.each([
    ["a short message", { message: "Hi" }, "message"],
    ["a message over the limit", { message: "x".repeat(2001) }, "message"],
    ["no email", { email: "amara" }, "email"],
    ["a phone number that isn't one", { phone: "123" }, "phone"],
    ["no guests", { guests: "0" }, "guests"],
    ["a date that isn't one", { eventDate: "24/05/2027" }, "eventDate"],
  ])("refuses %s", async (_case, change, field) => {
    await vendor();
    const response = await send("lumen", { ...valid, ...change });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { details: { fieldErrors: Record<string, string[]> } };
    expect(Object.keys(body.details.fieldErrors)).toContain(field);
  });

  it("stops one address after 10 inquiries an hour", async () => {
    await vendor();
    for (let n = 0; n < 10; n++) expect((await send("lumen", valid)).status).toBe(201);
    const blocked = await send("lumen", valid);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    expect(await prisma.vendorInquiry.count()).toBe(10);
  });

  it("attaches the signed-in sender's own event, and refuses anyone else's", async () => {
    await vendor();
    const host = await prisma.user.create({
      data: { id: crypto.randomUUID(), name: "Other", email: "other@example.com" },
    });
    const theirs = await prisma.event.create({
      data: {
        ownerId: host.id,
        slug: "theirs",
        type: "WEDDING",
        title: "Not yours",
        date: new Date("2027-05-24T14:00:00Z"),
        timezone: "Africa/Lagos",
      },
    });
    const amara = await signInAs("amara@example.com");
    const mine = await prisma.event.create({
      data: {
        ownerId: amara.id,
        slug: "mine",
        type: "WEDDING",
        title: "Amara & Chike",
        date: new Date("2027-05-24T14:00:00Z"),
        timezone: "Africa/Lagos",
      },
    });

    expect((await send("lumen", { ...valid, eventId: theirs.id })).status).toBe(400);
    expect((await send("lumen", { ...valid, eventId: mine.id }, "")).status).toBe(400);
    expect((await send("lumen", { ...valid, eventId: mine.id })).status).toBe(201);

    expect(await prisma.vendorInquiry.findFirstOrThrow()).toMatchObject({
      eventId: mine.id,
      fromUserId: amara.id,
    });
    expect(outbox[0]!.text).toContain("Event: Amara & Chike");
  });

  it("offers a host their upcoming events with expected guests, never who", async () => {
    const amara = await signInAs("amara@example.com");
    const event = await prisma.event.create({
      data: {
        ownerId: amara.id,
        slug: "mine",
        type: "WEDDING",
        title: "Amara & Chike",
        date: new Date("2027-05-24T14:00:00Z"),
        timezone: "Africa/Lagos",
        venueName: "The Glasshouse",
      },
    });
    await prisma.invitation.createMany({
      data: [
        {
          eventId: event.id,
          name: "A",
          plusOne: 1,
          accessToken: "a".repeat(43),
          status: "CONFIRMED",
        },
        {
          eventId: event.id,
          name: "B",
          plusOne: 0,
          accessToken: "b".repeat(43),
          status: "PENDING",
        },
        {
          eventId: event.id,
          name: "C",
          plusOne: 3,
          accessToken: "c".repeat(43),
          status: "DECLINED",
        },
      ],
    });
    await prisma.event.create({
      data: {
        ownerId: amara.id,
        slug: "past",
        type: "BIRTHDAY",
        title: "Last year",
        date: new Date("2020-01-01T14:00:00Z"),
        timezone: "Africa/Lagos",
      },
    });

    expect(await inquiryEventOptions(amara.id, new Date("2027-01-01T00:00:00Z"))).toEqual([
      {
        id: event.id,
        title: "Amara & Chike",
        date: "2027-05-24",
        venue: "The Glasshouse",
        guests: 3,
      },
    ]);
  });
});

describe("the vendor's inquiries", () => {
  async function received() {
    const { profile, cookie } = await vendor();
    await send("lumen", valid);
    await send("lumen", { ...valid, name: "No Date", eventDate: "" });
    browser.cookie = cookie;
    const [withDate, noDate] = await Promise.all([
      prisma.vendorInquiry.findFirstOrThrow({ where: { name: "Amara Obi" } }),
      prisma.vendorInquiry.findFirstOrThrow({ where: { name: "No Date" } }),
    ]);
    return { profile, withDate, noDate };
  }

  it("moves an inquiry between new, replied and archived", async () => {
    const { withDate } = await received();
    expect((await setStatus(withDate.id, "REPLIED")).status).toBe(200);
    expect(
      (await prisma.vendorInquiry.findUniqueOrThrow({ where: { id: withDate.id } })).status,
    ).toBe("REPLIED");
    expect((await setStatus(withDate.id, "SPAM")).status).toBe(400);
  });

  it("adds an inquiry to the calendar once, on its date, as an inquiry", async () => {
    const { profile, withDate, noDate } = await received();

    const first = await addToCalendar(withDate.id);
    const again = await addToCalendar(withDate.id);

    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect((await again.json()).bookingId).toBe((await first.json()).bookingId);
    expect(await prisma.vendorBooking.findMany()).toEqual([
      expect.objectContaining({
        vendorId: profile.id,
        inquiryId: withDate.id,
        title: "Inquiry from Amara Obi",
        status: "INQUIRY",
        // 10:00 to 18:00 in Lagos
        startsAt: new Date("2027-05-24T09:00:00Z"),
        endsAt: new Date("2027-05-24T17:00:00Z"),
        venueName: "The Glasshouse",
      }),
    ]);
    expect((await addToCalendar(noDate.id)).status).toBe(400);
  });

  it("gives another vendor's inquiry a 404", async () => {
    const { withDate } = await received();
    browser.cookie = (await vendor("other@example.com")).cookie;

    expect((await setStatus(withDate.id, "ARCHIVED")).status).toBe(404);
    expect((await addToCalendar(withDate.id)).status).toBe(404);
    expect(
      (await prisma.vendorInquiry.findUniqueOrThrow({ where: { id: withDate.id } })).status,
    ).toBe("NEW");
  });

  it("lists them by status with counts, newest first", async () => {
    const { withDate } = await received();
    await setStatus(withDate.id, "ARCHIVED");

    const html = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorInquiriesPage({ searchParams: Promise.resolve({}) }),
      ),
    );
    expect(html).toContain("No Date");
    expect(html).not.toContain("Amara Obi");
    expect(html).toMatch(/>New(?:<!-- -->)?\s*<span[^>]*>1</);

    const archived = renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorInquiriesPage({ searchParams: Promise.resolve({ status: "archived" }) }),
      ),
    );
    expect(archived).toContain("Amara Obi");
    expect(archived).toContain("Monday, May 24, 2027");
  });
});

describe("the form on a vendor's page", () => {
  const render = async () =>
    renderToStaticMarkup(
      createElement(
        ReduxProvider,
        null,
        await VendorPage({ params: Promise.resolve({ slug: "lumen" }) }),
      ),
    );

  it("is there on a listed page, with the honeypot hidden", async () => {
    await vendor();
    const html = await render();
    expect(html).toContain("Ask about your date");
    expect(html).toContain('name="website"');
    expect(html).toContain('href="#contact"');
  });

  it("isn't on a preview", async () => {
    browser.cookie = (await vendor("lumen@example.com", { status: "VERIFIED" })).cookie;
    const html = await render();
    expect(html).not.toContain("Ask about your date");
    expect(html).toContain("The inquiry form works once the page is published.");
  });
});
