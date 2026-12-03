/**
 * Vendor gallery images (T-805): stored like event covers, served by /uploads. The first by
 * position is the cover. Every write locks the profile row first, so concurrent uploads can't
 * pass the limits together and a delete can't race a publish. Ownership checks live in the
 * callers (requireVendorProfile())
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";

export interface GalleryImage {
  id: string;
  position: number;
}

export type AddImageResult =
  | { ok: true; image: GalleryImage }
  | { ok: false; reason: "missing" | "too-many" | "too-large" };

export type RemoveImageResult = "removed" | "missing" | "last-of-published";

type Tx = Prisma.TransactionClient;

const order = [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }] as const;

// Lock the profile for the rest of the transaction; its status, or undefined if it's gone
async function lockProfile(tx: Tx, vendorId: string) {
  const [row] = await tx.$queryRaw<{ status: string }[]>`
    SELECT "status"::text FROM "vendor_profiles" WHERE "id" = ${vendorId} FOR UPDATE`;
  return row?.status;
}

export const vendorImageRepo = {
  // The gallery in order, cover first
  async list(vendorId: string): Promise<GalleryImage[]> {
    return prisma.vendorImage.findMany({
      where: { vendorId },
      select: { id: true, position: true },
      orderBy: [...order],
    });
  },

  /**
   * Add an image at the end of the gallery, unless the gallery already has `maxImages`, or the
   * stored bytes would pass `maxBytes`
   */
  async add(
    vendorId: string,
    image: { bytes: Buffer; contentType: string },
    limits: { maxImages: number; maxBytes: number },
  ): Promise<AddImageResult> {
    return prisma.$transaction(async (tx): Promise<AddImageResult> => {
      if (!(await lockProfile(tx, vendorId))) return { ok: false, reason: "missing" };

      const [stats] = await tx.$queryRaw<{ count: number; bytes: bigint; last: number | null }[]>`
        SELECT count(*)::int AS "count",
               coalesce(sum(octet_length("bytes")), 0)::bigint AS "bytes",
               max("position") AS "last"
        FROM "vendor_images" WHERE "vendorId" = ${vendorId}`;
      if (stats!.count >= limits.maxImages) return { ok: false, reason: "too-many" };
      if (Number(stats!.bytes) + image.bytes.length > limits.maxBytes) {
        return { ok: false, reason: "too-large" };
      }

      const created = await tx.vendorImage.create({
        data: { vendorId, ...image, position: (stats!.last ?? -1) + 1 },
        select: { id: true, position: true },
      });
      return { ok: true, image: created };
    });
  },

  /**
   * Put the gallery in this order (the first becomes the cover). False unless `ids` is exactly
   * the gallery's images, each once: a stale list never half-applies
   */
  async reorder(vendorId: string, ids: string[]): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      if (!(await lockProfile(tx, vendorId))) return false;
      const current = await tx.vendorImage.findMany({ where: { vendorId }, select: { id: true } });
      const known = new Set(current.map(({ id }) => id));
      if (ids.length !== known.size || new Set(ids).size !== ids.length) return false;
      if (!ids.every((id) => known.has(id))) return false;

      await Promise.all(
        ids.map((id, position) => tx.vendorImage.update({ where: { id }, data: { position } })),
      );
      return true;
    });
  },

  // Delete one of the vendor's images; a published profile keeps at least one
  async remove(vendorId: string, imageId: string): Promise<RemoveImageResult> {
    return prisma.$transaction(async (tx): Promise<RemoveImageResult> => {
      const status = await lockProfile(tx, vendorId);
      if (!status) return "missing";
      const count = await tx.vendorImage.count({ where: { vendorId } });
      const image = await tx.vendorImage.findFirst({
        where: { id: imageId, vendorId },
        select: { id: true },
      });
      if (!image) return "missing";
      if (status === "PUBLISHED" && count <= 1) return "last-of-published";

      await tx.vendorImage.delete({ where: { id: image.id } });
      return "removed";
    });
  },
};
