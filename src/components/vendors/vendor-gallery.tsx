"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A vendor's photos on their page (T-808): the chosen one large, the rest as thumbnails to pick
 * from. The cover (first) shows first
 */
export function VendorGallery({
  imageIds,
  businessName,
}: {
  imageIds: string[];
  businessName: string;
}) {
  const [shown, setShown] = useState(0);
  const altFor = (index: number) => `Photo ${index + 1} of ${imageIds.length} from ${businessName}`;
  const current = imageIds[shown];
  if (!current) return null;

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- already resized server-side */}
      <img
        src={`/uploads/${current}.webp`}
        alt={altFor(shown)}
        className="aspect-[4/3] w-full rounded-[24px] bg-sand object-cover lg:aspect-auto lg:h-[440px]"
      />
      {imageIds.length > 1 && (
        <ul
          aria-label="Photos"
          className="flex gap-3 overflow-x-auto lg:grid lg:max-h-[440px] lg:grid-cols-2 lg:content-start lg:overflow-y-auto"
        >
          {imageIds.map((id, index) => (
            <li key={id} className="shrink-0">
              <button
                type="button"
                aria-pressed={index === shown}
                aria-label={`Show ${altFor(index).charAt(0).toLowerCase()}${altFor(index).slice(1)}`}
                onClick={() => setShown(index)}
                className={cn(
                  "block size-22 overflow-hidden rounded-[16px] border-[3px] lg:aspect-square lg:size-auto lg:w-full",
                  index === shown ? "border-ink" : "border-transparent",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- already resized server-side */}
                <img
                  src={`/uploads/${id}.webp`}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
