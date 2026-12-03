/**
 * Event cover images (T-406): an upload re-encoded like every image (./images.ts) becomes the
 * event's only image, at the URL stored in coverImageUrl
 */
import "server-only";
import { imageRepo } from "@/server/repositories/image.repo";
import { imageUrl, reencodeImage } from "./images";

// Make an upload the event's cover, replacing any previous one; returns its public URL, or
// undefined if the event no longer exists
export async function saveCoverImage(eventId: string, file: Blob): Promise<string | undefined> {
  const bytes = await reencodeImage(file);
  return imageRepo.replaceCover(eventId, { bytes, contentType: "image/webp" }, imageUrl);
}

// Remove the event's cover; false if the event no longer exists
export async function removeCoverImage(eventId: string): Promise<boolean> {
  return imageRepo.removeCover(eventId);
}
