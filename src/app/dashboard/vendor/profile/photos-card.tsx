"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { MAX_VENDOR_IMAGES } from "@/lib/vendor-profile";
import {
  useDeleteVendorImageMutation,
  useReorderVendorImagesMutation,
  useUploadVendorImageMutation,
  type GalleryPhoto,
} from "@/store/vendorApi";
import { fieldErrorsFrom } from "@/components/events/event-form";
import { buttonClasses } from "@/components/ui/button";

const smallButton = buttonClasses({ variant: "outline", size: "sm" });

// The server's message: a field error on `file`, or a 404/409's error
function messageFrom(error: unknown, fallback: string): string {
  return (
    fieldErrorsFrom<"file">(error)?.file ??
    (error as { data?: { error?: string } }).data?.error ??
    fallback
  );
}

interface PhotosCardProps {
  photos: GalleryPhoto[];
  // A live page keeps at least one photo, so its last one can't be deleted
  published: boolean;
  onChange: (photos: GalleryPhoto[]) => void;
}

/**
 * The vendor's gallery (T-805): up to 12 photos, saved as soon as they're added, moved or
 * deleted, apart from the profile form's Save. The first is the cover on directory cards
 */
export function PhotosCard({ photos, published, onChange }: PhotosCardProps) {
  const [upload] = useUploadVendorImageMutation();
  const [reorder] = useReorderVendorImagesMutation();
  const [remove] = useDeleteVendorImageMutation();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const full = photos.length >= MAX_VENDOR_IMAGES;

  // One change at a time, reported in the live region
  const run = async (work: () => Promise<string>, fallback: string) => {
    setBusy(true);
    setError(undefined);
    setStatus(undefined);
    try {
      setStatus(await work());
    } catch (caught) {
      setError(messageFrom(caught, fallback));
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  };

  const handleFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, MAX_VENDOR_IMAGES - photos.length);
    e.target.value = "";
    if (files.length === 0) return;
    void run(async () => {
      // One by one: each is re-encoded on the server, and a failure stops the rest
      for (const [index, file] of files.entries()) {
        if (files.length > 1) setProgress(`Uploading ${index + 1} of ${files.length}…`);
        onChange((await upload(file).unwrap()).images);
      }
      return files.length === 1 ? "Photo added." : `${files.length} photos added.`;
    }, "Couldn't upload the photo. Please try again.");
  };

  const move = (from: number, to: number, message: string) => {
    const ids = photos.map(({ id }) => id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved!);
    void run(async () => {
      onChange((await reorder(ids).unwrap()).images);
      return message;
    }, "Couldn't move the photo. Please try again.");
  };

  const handleDelete = (photo: GalleryPhoto, index: number) => {
    if (!window.confirm(`Delete photo ${index + 1}? This can't be undone.`)) return;
    void run(async () => {
      onChange((await remove(photo.id).unwrap()).images);
      return "Photo deleted.";
    }, "Couldn't delete the photo. Please try again.");
  };

  return (
    <section aria-labelledby="photos-heading" className="rounded-[22px] bg-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="photos-heading" className="font-display text-2xl font-extrabold tracking-tight">
          Photos
        </h2>
        <span className="font-mono text-[13px] text-slate">
          {photos.length} of {MAX_VENDOR_IMAGES}
        </span>
      </div>
      <p id="photos-help" className="mt-1 text-slate">
        Show your work. The first photo is your cover in the directory. JPEG, PNG or WebP, up to 5
        MB each; saved right away.
      </p>

      {photos.length > 0 && (
        <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => {
            const label = index === 0 ? "Cover photo" : `Photo ${index + 1}`;
            const last = published && photos.length === 1;
            return (
              <li key={photo.id} className="flex flex-col gap-2">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- already resized server-side */}
                  <img
                    src={photo.url}
                    alt={label}
                    className="aspect-[4/3] w-full rounded-2xl bg-sand object-cover"
                  />
                  {index === 0 && (
                    <span className="absolute top-2 left-2 rounded-full bg-lime px-2.5 py-0.5 text-sm font-semibold text-ink">
                      Cover
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${label.toLowerCase()} earlier`}
                    disabled={busy || index === 0}
                    onClick={() => move(index, index - 1, `Moved to position ${index}.`)}
                    className={cn(smallButton, "px-3")}
                  >
                    <span aria-hidden>←</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${label.toLowerCase()} later`}
                    disabled={busy || index === photos.length - 1}
                    onClick={() => move(index, index + 1, `Moved to position ${index + 2}.`)}
                    className={cn(smallButton, "px-3")}
                  >
                    <span aria-hidden>→</span>
                  </button>
                  {index > 0 && (
                    <button
                      type="button"
                      aria-label={`Make photo ${index + 1} the cover`}
                      disabled={busy}
                      onClick={() => move(index, 0, "New cover photo set.")}
                      className={cn(smallButton, "px-3")}
                    >
                      Cover
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete ${label.toLowerCase()}`}
                    title={last ? "Your page is live, so it keeps at least one photo" : undefined}
                    disabled={busy || last}
                    onClick={() => handleDelete(photo, index)}
                    className={cn(buttonClasses({ variant: "danger", size: "sm" }), "px-3")}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!full && (
          <label
            className={cn(
              buttonClasses({ variant: "secondary", size: "sm" }),
              "cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
              busy && "pointer-events-none opacity-50",
            )}
          >
            {progress ?? (busy ? "Saving…" : photos.length ? "Add photos" : "Upload photos")}
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFiles}
              disabled={busy}
              aria-describedby="photos-help photos-error"
              className="sr-only"
            />
          </label>
        )}
        {full && (
          <p className="text-[15px] text-slate">
            That&apos;s the most a profile can have. Delete one to add another.
          </p>
        )}
        <span role="status" className="font-medium">
          {status}
        </span>
      </div>
      <p id="photos-error" role="alert" className="mt-1 text-sm text-danger empty:hidden">
        {error}
      </p>
    </section>
  );
}
