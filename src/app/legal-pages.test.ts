import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isLegalDraft, LEGAL } from "@/lib/legal";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";

const pages = [
  ["privacy policy", PrivacyPage, LEGAL.privacyVersion],
  ["terms", TermsPage, LEGAL.termsVersion],
] as const;

describe.each(pages)("the %s", (_name, Page, version) => {
  const html = renderToStaticMarkup(Page());

  it("links every contents entry to a section on the page", () => {
    const anchors = [...html.matchAll(/href="#([\w-]+)"/g)].map((match) => match[1]);
    expect(anchors.length).toBeGreaterThan(5);
    for (const id of anchors) expect(html).toContain(`id="${id}"`);
  });

  it("states its version as the last-updated date, and links the other document", () => {
    expect(html).toContain(`dateTime="${version}"`);
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain(`mailto:${LEGAL.contactEmail}`);
  });

  it("says it's a draft while placeholders remain", () => {
    expect(html.includes("This is a draft")).toBe(isLegalDraft());
  });
});

describe("the privacy policy", () => {
  it("has the sections other pages link to", () => {
    const html = renderToStaticMarkup(PrivacyPage());
    for (const id of ["guests", "vendors", "cookies", "rights"])
      expect(html).toContain(`id="${id}"`);
  });
});

describe("the terms", () => {
  it("have the vendor section the vendor sign-up form links to (T-813)", () => {
    const html = renderToStaticMarkup(TermsPage());
    expect(html).toContain('id="vendors"');
    expect(html).toContain("never see an event&#x27;s guest list");
  });
});
