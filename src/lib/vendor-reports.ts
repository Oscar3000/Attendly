/**
 * Reporting a vendor listing (T-813): the reasons someone can pick, and limits. Shared by the
 * form on a vendor's page and the server
 */
export const REPORT_REASONS = [
  { value: "MISLEADING", label: "The listing is misleading or inaccurate" },
  { value: "NOT_REAL", label: "The business isn't real, or isn't theirs" },
  { value: "STOLEN_PHOTOS", label: "The photos are someone else's" },
  { value: "CONDUCT", label: "They took money without delivering, or behaved badly" },
  { value: "OTHER", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

// Reporting a review (T-817d): what can be wrong with one
export const REVIEW_REPORT_REASONS = [
  { value: "FAKE_REVIEW", label: "It's fake: they never hired this vendor" },
  { value: "ABUSIVE", label: "It's abusive, hateful or a personal attack" },
  { value: "PRIVATE_DETAILS", label: "It shares someone's private details" },
  { value: "WRONG_VENDOR", label: "It's about a different business" },
  { value: "OTHER", label: "Something else" },
] as const;

export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number]["value"];

// Keeps a stored reason it doesn't know (from a later list) as it is
export const reportReasonLabel = (value: string): string =>
  [...REPORT_REASONS, ...REVIEW_REPORT_REASONS].find((reason) => reason.value === value)?.label ??
  value;

export const REPORT_DETAILS_MIN = 10;
export const REPORT_DETAILS_MAX = 1000;

// The operators' queue (T-707): what each status reads as, and the note an operator leaves
export const REPORT_STATUS_LABELS = {
  NEW: "New",
  RESOLVED: "Resolved",
  DISMISSED: "Dismissed",
} as const;

export type ReportStatusValue = keyof typeof REPORT_STATUS_LABELS;

export const REPORT_RESOLUTION_MAX = 500;
