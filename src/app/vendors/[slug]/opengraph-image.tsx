import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { categoryLabel } from "@/lib/vendor-categories";
import { regionName } from "@/lib/vendor-countries";
import { getListedVendor } from "@/server/vendors/public-vendor";

/**
 * The link preview image for /vendors/[slug] (T-808), on Attendly's own colours (the design
 * tokens, written out: the image is drawn outside the page's CSS). Only for a listed vendor:
 * link previews are fetched without a session, so a preview never leaks an unpublished one
 */
export const alt = "A verified vendor on Attendly";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#16141D";
const PAPER = "#F6F4EF";
const LIME = "#CDF25C";
const MIST = "#C9C6D1";

export default async function OpengraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const profile = await getListedVendor((await params).slug);
  if (!profile) notFound();

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 80px",
        background: INK,
        color: PAPER,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>attendly</div>
        <div
          style={{
            display: "flex",
            padding: "10px 24px",
            borderRadius: 999,
            background: LIME,
            color: INK,
            fontSize: 26,
            fontWeight: 700,
          }}
        >
          ✓ Verified vendor
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 28, color: MIST, letterSpacing: 4, textTransform: "uppercase" }}>
          {`${categoryLabel(profile.category)} · ${regionName(profile.country, profile.region)}`}
        </div>
        <div
          style={{
            marginTop: 16,
            fontSize: 92,
            fontWeight: 800,
            lineHeight: 1.02,
            letterSpacing: -3,
          }}
        >
          {profile.businessName}
        </div>
      </div>
    </div>,
    size,
  );
}
