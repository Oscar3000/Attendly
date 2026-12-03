import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import type { VendorStatus } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { MAX_GALLERY_BYTES, MAX_VENDOR_IMAGES } from "@/lib/vendor-profile";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { sessionCookieFor, stubAuthEnv } from "../../../../../tests/helpers/auth";
import * as images from "./route";
import * as image from "./[id]/route";
import * as publish from "../profile/publish/route";
import * as uploads from "../../../uploads/[file]/route";

const browser = vi.hoisted(() => ({ cookie: "" }));

beforeAll(() => {
  stubAuthEnv();
});

beforeEach(() => {
  browser.cookie = "";
});

async function signIn(email = "vendor@example.com", status: VendorStatus = "DRAFT") {
  browser.cookie = await sessionCookieFor(email);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const profile = await vendorRepo.create(user.id, {
    slug: email.split("@")[0]!,
    businessName: "Lumen Studios",
    businessKind: "SOLE_TRADER",
    category: "PHOTOGRAPHY",
    country: "NG",
    region: "NG-LA",
    description:
      "Documentary wedding photography. Two shooters, same-week preview, full gallery in six weeks.",
    eventTypes: ["WEDDING"],
    instagram: "lumen",
    termsVersion: "test",
    termsAcceptedAt: new Date(),
  });
  return (await vendorRepo.update(profile.id, { status }))!;
}

// A real photo with EXIF metadata attached
const photo = (format: "jpeg" | "png" | "webp" = "jpeg", width = 3000, height = 2000) =>
  sharp({ create: { width, height, channels: 3, background: "#C07A54" } })
    .withExif({ IFD0: { ImageDescription: "GPS 6.45N 3.39E" } })
    .toFormat(format)
    .toBuffer();

// Gallery rows straight into the table, for limits that would take many uploads to reach
const seed = (vendorId: string, count: number, bytes = 10) =>
  Promise.all(
    Array.from({ length: count }, (_, position) =>
      prisma.vendorImage.create({
        data: { vendorId, bytes: Buffer.alloc(bytes), contentType: "image/webp", position },
      }),
    ),
  );

function upload(bytes: Buffer | string, cookie = browser.cookie) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(Buffer.from(bytes))], { type: "image/jpeg" }), "p.jpg");
  return images.POST(
    new NextRequest("http://localhost/api/vendor/images", {
      method: "POST",
      headers: cookie ? { cookie } : {},
      body: form,
    }),
    undefined,
  );
}

const reorder = (ids: unknown, cookie = browser.cookie) =>
  images.PATCH(
    new NextRequest("http://localhost/api/vendor/images", {
      method: "PATCH",
      headers: cookie ? { cookie } : {},
      body: JSON.stringify({ ids }),
    }),
    undefined,
  );

const remove = (id: string, cookie = browser.cookie) =>
  image.DELETE(
    new NextRequest(`http://localhost/api/vendor/images/${id}`, {
      method: "DELETE",
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id }) },
  );

const galleryOf = async (profile: VendorProfile) =>
  (
    await prisma.vendorImage.findMany({
      where: { vendorId: profile.id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    })
  ).map(({ id }) => id);

const fileError = async (response: Response) =>
  ((await response.json()) as { details: { fieldErrors: { file: string[] } } }).details.fieldErrors
    .file[0];

describe("POST /api/vendor/images", () => {
  it("needs an account with a vendor profile", async () => {
    expect((await upload(await photo(), "")).status).toBe(401);
    browser.cookie = await sessionCookieFor("host@example.com");
    expect((await upload(await photo())).status).toBe(404);
  });

  it("re-encodes the photo as WebP without its metadata and adds it last", async () => {
    const profile = await signIn();
    await upload(await photo("png"));

    const response = await upload(await photo());

    expect(response.status).toBe(201);
    const { images: gallery } = (await response.json()) as {
      images: { id: string; url: string }[];
    };
    expect(gallery.map(({ id }) => id)).toEqual(await galleryOf(profile));
    expect(gallery).toHaveLength(2);
    const served = await uploads.GET(new Request("http://localhost"), {
      params: Promise.resolve({ file: gallery[1]!.url.split("/").pop()! }),
    });
    expect(served.headers.get("content-type")).toBe("image/webp");
    const metadata = await sharp(Buffer.from(await served.arrayBuffer())).metadata();
    expect(metadata).toMatchObject({ format: "webp", width: 2000 });
    expect(metadata.exif).toBeUndefined();
  });

  it("refuses a file that isn't a photo", async () => {
    const profile = await signIn();
    const response = await upload("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(response.status).toBe(400);
    expect(await fileError(response)).toMatch(/JPEG, PNG or WebP/);
    expect(await galleryOf(profile)).toEqual([]);
  });

  it(`stops at ${MAX_VENDOR_IMAGES} photos, even when uploads arrive together`, async () => {
    const profile = await signIn();
    await seed(profile.id, MAX_VENDOR_IMAGES - 1);
    const file = await photo("jpeg", 200, 150);

    const responses = await Promise.all([upload(file), upload(file), upload(file)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 400, 400]);
    expect(await fileError(responses.find(({ status }) => status === 400)!)).toMatch(/12 photos/);
    expect(await galleryOf(profile)).toHaveLength(MAX_VENDOR_IMAGES);
  });

  it("keeps the gallery under its total size", async () => {
    const profile = await signIn();
    await seed(profile.id, 1, MAX_GALLERY_BYTES - 100);

    const response = await upload(await photo("jpeg", 200, 150));

    expect(response.status).toBe(400);
    expect(await fileError(response)).toMatch(/gallery is full/);
    expect(await galleryOf(profile)).toHaveLength(1);
  });
});

describe("PATCH /api/vendor/images", () => {
  it("puts the photos in the order given, the first as the cover", async () => {
    const profile = await signIn();
    const [a, b, c] = (await seed(profile.id, 3)).map(({ id }) => id);

    const response = await reorder([c, a, b]);

    expect(response.status).toBe(200);
    expect(await galleryOf(profile)).toEqual([c, a, b]);
    // Directory cards take the first photo as the cover
    const listed = (await vendorRepo.update(profile.id, { status: "PUBLISHED" }))!;
    const [card] = (await vendorRepo.list({}, 1)).vendors;
    expect(card).toMatchObject({ id: listed.id, coverImageId: c });
  });

  it("refuses a list that isn't exactly the gallery, and changes nothing", async () => {
    const other = await signIn("other@example.com");
    const [foreign] = await seed(other.id, 1);
    const profile = await signIn();
    const [a, b] = (await seed(profile.id, 2)).map(({ id }) => id);

    for (const ids of [[a], [a, b, foreign!.id], [a, a], [b, foreign!.id]]) {
      expect((await reorder(ids)).status).toBe(409);
    }
    expect(await galleryOf(profile)).toEqual([a, b]);
    expect(await galleryOf(other)).toEqual([foreign!.id]);
  });
});

describe("DELETE /api/vendor/images/[id]", () => {
  it("deletes one of the vendor's photos", async () => {
    const profile = await signIn();
    const [a, b] = (await seed(profile.id, 2)).map(({ id }) => id);

    const response = await remove(a!);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ images: [{ id: b, url: `/uploads/${b}.webp` }] });
  });

  it("gives another vendor's photo a 404", async () => {
    const victim = await signIn("victim@example.com");
    const [victimPhoto] = await seed(victim.id, 1);
    await signIn();

    expect((await remove(victimPhoto!.id)).status).toBe(404);
    expect(await galleryOf(victim)).toEqual([victimPhoto!.id]);
  });

  it("keeps a live page's last photo", async () => {
    const profile = await signIn("vendor@example.com", "PUBLISHED");
    const [only] = await seed(profile.id, 1);

    const response = await remove(only!.id);

    expect(response.status).toBe(409);
    expect(await galleryOf(profile)).toEqual([only!.id]);
  });

  it("lets a verified page delete its last photo, which then can't be published", async () => {
    const profile = await signIn("vendor@example.com", "VERIFIED");
    const [only] = await seed(profile.id, 1);

    expect((await remove(only!.id)).status).toBe(200);

    const published = await publish.POST(
      new NextRequest("http://localhost/api/vendor/profile/publish", {
        method: "POST",
        headers: { cookie: browser.cookie },
      }),
      undefined,
    );
    expect(published.status).toBe(400);
    expect(await published.json()).toMatchObject({ details: { gaps: ["image"] } });
  });
});
