/**
 * The facts the privacy policy and terms (T-1005) state, in one place. Bracketed values are
 * placeholders to fill in before launch; while any remain, both pages say they're a draft
 *
 * Bump a version (its date) whenever that document's meaning changes: T-803 records which
 * version of the terms a vendor accepted
 */
export const LEGAL = {
  // The business that runs Attendly, as registered
  operator: "[Registered business name]",
  // Where people write about their data or the terms
  contactEmail: "[privacy@yourdomain.com]",
  // Whose courts and laws govern the terms
  governingLaw: "[the Federal Republic of Nigeria]",
  // ISO dates; shown as "Last updated"
  privacyVersion: "2026-12-04",
  termsVersion: "2026-12-03",
} as const;

export const isLegalDraft = () =>
  [LEGAL.operator, LEGAL.contactEmail, LEGAL.governingLaw].some((value) => value.startsWith("["));
