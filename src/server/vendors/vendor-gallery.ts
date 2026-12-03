/**
 * A vendor's photo gallery (T-805): uploads re-encoded like every image (src/server/uploads),
 * at most MAX_VENDOR_IMAGES and MAX_GALLERY_BYTES per profile. The first photo is the cover
 * on directory cards; a published profile keeps at least one (publishing needs it, T-804)
 */
import "server-only";
import { MAX_GALLERY_BYTES, MAX_VENDOR_IMAGES } from "@/lib/vendor-profile";
import { BadRequestError, ConflictError, NotFoundError } from "@/server/http/errors";
import { vendorImageRepo } from "@/server/repositories/vendor-image.repo";
import { imageUrl, InvalidImageError, reencodeImage, uploadedFile } from "@/server/uploads/images";

export interface GalleryPhoto {
  id: string;
  url: string;
}

// The same shape as a zod 400, so the form shows it under the upload button
const fileError = (message: string) =>
  new BadRequestError(message, { formErrors: [], fieldErrors: { file: [message] } });

export async function listGallery(vendorId: string): Promise<GalleryPhoto[]> {
  return (await vendorImageRepo.list(vendorId)).map(({ id }) => ({ id, url: imageUrl(id) }));
}

// Add the request's `file` at the end of the gallery
export async function addGalleryPhoto(vendorId: string, request: Request): Promise<void> {
  let bytes: Buffer;
  try {
    bytes = await reencodeImage(await uploadedFile(request));
  } catch (error) {
    if (error instanceof InvalidImageError) throw fileError(error.message);
    throw error;
  }

  const result = await vendorImageRepo.add(
    vendorId,
    { bytes, contentType: "image/webp" },
    { maxImages: MAX_VENDOR_IMAGES, maxBytes: MAX_GALLERY_BYTES },
  );
  if (result.ok) return;
  switch (result.reason) {
    case "missing":
      throw new NotFoundError("Vendor profile not found");
    case "too-many":
      throw fileError(
        `You have ${MAX_VENDOR_IMAGES} photos, the most a profile can have. Delete one to add another.`,
      );
    case "too-large":
      throw fileError("Your gallery is full. Delete a photo to add another.");
  }
}

// Put the gallery in this order; the first becomes the cover
export async function reorderGallery(vendorId: string, ids: string[]): Promise<void> {
  if (!(await vendorImageRepo.reorder(vendorId, ids))) {
    throw new ConflictError("Your photos changed meanwhile. Reload the page.");
  }
}

export async function removeGalleryPhoto(vendorId: string, imageId: string): Promise<void> {
  const result = await vendorImageRepo.remove(vendorId, imageId);
  if (result === "missing") throw new NotFoundError("Photo not found");
  if (result === "last-of-published") {
    throw new ConflictError(
      "Your page is live, so it needs at least one photo. Add another before deleting this one, or unpublish first.",
    );
  }
}
