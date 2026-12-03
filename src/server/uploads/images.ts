/**
 * Uploaded images, shared by event covers (T-406) and vendor galleries (T-805)
 * Uploads are decoded and re-encoded as WebP, so what's stored is always a clean image we made:
 * no EXIF (camera GPS location included), no hidden payloads, at most MAX_WIDTH wide.
 * Images are stored in Postgres and served at /uploads/<id>.webp; moving to S3/R2 later means
 * changing where the bytes are put and read
 */
import "server-only";
import sharp from "sharp";
import { imageRepo } from "@/server/repositories/image.repo";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
// Room for the multipart boundaries and headers around the file itself
export const MAX_UPLOAD_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_WIDTH = 2000;
// Refuse decompression bombs: a small file that decodes to a huge bitmap
const MAX_INPUT_PIXELS = 40_000_000;

// Public URLs look like /uploads/<uuid>.webp
const FILE_NAME = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.webp$/;
export const imageUrl = (id: string) => `/uploads/${id}.webp`;

export class InvalidImageError extends Error {}

// Check and re-encode an upload; throws InvalidImageError with a message for the uploader.
// Documents (T-806) keep more detail than photos: `maxWidth` 3000, `quality` 90
export async function reencodeImage(
  file: Blob,
  { maxWidth = MAX_WIDTH, quality = 82 }: { maxWidth?: number; quality?: number } = {},
): Promise<Buffer> {
  if (file.size === 0) throw new InvalidImageError("Choose an image to upload");
  if (file.size > MAX_UPLOAD_BYTES) throw new InvalidImageError("Images must be 5 MB or smaller");

  // The declared type is only a hint; the bytes decide (an SVG renamed .png is still refused)
  const input = Buffer.from(await file.arrayBuffer());
  try {
    const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
    const { format } = await image.metadata();
    if (!format || !ACCEPTED_FORMATS.has(format)) throw new InvalidImageError();
    return await image
      .rotate() // apply the camera's orientation before the EXIF data is dropped
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
  } catch {
    throw new InvalidImageError("Upload a JPEG, PNG or WebP image");
  }
}

/**
 * The `file` field of a multipart upload request. Throws InvalidImageError for an oversized
 * body (refused before reading it) or a missing file
 */
export async function uploadedFile(request: Request): Promise<Blob> {
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_REQUEST_BYTES) {
    throw new InvalidImageError("Images must be 5 MB or smaller");
  }
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    throw new InvalidImageError("Send the image as multipart/form-data");
  }
  if (!(file instanceof Blob)) throw new InvalidImageError("Choose an image to upload");
  return file;
}

// For GET /uploads/[file]; undefined for unknown or malformed names
export async function readUploadedImage(
  name: string,
): Promise<{ bytes: Buffer; contentType: string } | undefined> {
  const id = FILE_NAME.exec(name)?.[1];
  return id ? imageRepo.findById(id) : undefined;
}
