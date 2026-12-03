"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  PUBLISH_REQUIREMENTS,
  canPublish,
  publishGaps,
  type PublishGap,
} from "@/lib/vendor-profile";
import { useSetVendorPublishedMutation, type OwnVendorProfile } from "@/store/vendorApi";
import { FormError } from "@/components/auth/auth-card";
import { VENDOR_STATUS_LABELS } from "@/components/vendor/vendor-steps";
import { Button } from "@/components/ui/button";

const STATUS_NOTES: Record<OwnVendorProfile["status"], string> = {
  DRAFT: "Only you can see your profile. Once it's complete, verify your business.",
  REJECTED: "We couldn't verify your business. Fix what we asked for and submit again.",
  PENDING_REVIEW: "We're checking your business. You can keep editing meanwhile.",
  VERIFIED: "You're verified. Publish when your page is ready for hosts.",
  PUBLISHED: "Your page is in the vendor directory. Unpublishing keeps your verification.",
  SUSPENDED: "Your listing is suspended and hidden from hosts.",
};

const ORDER: PublishGap[] = ["description", "image", "contact"];

interface PublishCardProps {
  // As last saved: publishing checks what's saved, not what's in the form
  profile: OwnVendorProfile;
  imageCount: number;
  unsavedChanges: boolean;
  onChange: (profile: OwnVendorProfile) => void;
}

/**
 * The profile's status, what it still needs to go live, and Publish / Unpublish once the
 * business is verified (T-804)
 */
export function PublishCard({ profile, imageCount, unsavedChanges, onChange }: PublishCardProps) {
  const [setPublished, { isLoading }] = useSetVendorPublishedMutation();
  const [error, setError] = useState<string>();
  const gaps = publishGaps(profile, imageCount);
  const published = profile.status === "PUBLISHED";

  const handleClick = async () => {
    setError(undefined);
    try {
      const { vendor } = await setPublished(!published).unwrap();
      onChange(vendor);
    } catch (caught) {
      const data = (caught as { data?: { error?: string } }).data;
      setError(data?.error ?? "Something went wrong. Please try again.");
    }
  };

  return (
    <section
      aria-labelledby="publish-heading"
      className={cn(
        "rounded-[22px] p-6",
        published ? "bg-ink text-paper" : "bg-card",
        profile.status === "SUSPENDED" && "border-[1.5px] border-ember",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="publish-heading" className="font-display text-2xl font-extrabold tracking-tight">
          Your page
        </h2>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-sm font-semibold",
            published || profile.status === "VERIFIED" ? "bg-lime text-ink" : "bg-sand text-ink",
          )}
        >
          {VENDOR_STATUS_LABELS[profile.status]}
        </span>
      </div>
      <p className="mt-2 text-[15px]">{STATUS_NOTES[profile.status]}</p>

      {profile.status !== "SUSPENDED" && !published && (
        <>
          <h3 className="mt-5 font-semibold">Before you can publish</h3>
          <ul className="mt-2 grid gap-2">
            {ORDER.map((gap) => {
              const done = !gaps.includes(gap);
              return (
                <li key={gap} className="flex items-start gap-3 text-[15px]">
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[12px]",
                      done ? "bg-lime text-ink" : "border-[1.5px] border-line",
                    )}
                  >
                    {done ? "✓" : ""}
                  </span>
                  <span className={cn(!done && "text-slate")}>
                    {PUBLISH_REQUIREMENTS[gap]}
                    <span className="sr-only">{done ? " (done)" : " (to do)"}</span>
                  </span>
                </li>
              );
            })}
            <li className="flex items-start gap-3 text-[15px]">
              <span
                aria-hidden
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full font-mono text-[12px]",
                  canPublish(profile.status) ? "bg-lime text-ink" : "border-[1.5px] border-line",
                )}
              >
                {canPublish(profile.status) ? "✓" : ""}
              </span>
              <span className={cn(!canPublish(profile.status) && "text-slate")}>
                Your business is verified
                <span className="sr-only">
                  {canPublish(profile.status) ? " (done)" : " (to do)"}
                </span>
              </span>
            </li>
          </ul>
        </>
      )}

      {canPublish(profile.status) && (
        <div className="mt-5">
          <Button
            type="button"
            variant={published ? "light" : "primary"}
            loading={isLoading}
            disabled={!published && (gaps.length > 0 || unsavedChanges)}
            onClick={() => void handleClick()}
            className="w-full"
          >
            {published ? "Unpublish" : "Publish my page"}
          </Button>
          {!published && unsavedChanges && gaps.length === 0 && (
            <p className="mt-2 text-sm text-slate">Save your changes first.</p>
          )}
          <div className="mt-3 [&>div]:mb-0">
            <FormError message={error} />
          </div>
        </div>
      )}

      {/* Unpublished, the page is a preview only its owner and staff can open (T-808) */}
      <Link
        href={`/vendors/${profile.slug}`}
        className="mt-3 inline-flex min-h-11 items-center font-semibold underline"
      >
        {published ? "View public page" : "Preview your page"}
      </Link>
    </section>
  );
}
