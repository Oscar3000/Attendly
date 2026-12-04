/**
 * Vendor inquiries (T-811): limits and labels, shared by the form on a vendor's page, the
 * vendor's inbox and the server
 */
export type InquiryStatus = "NEW" | "REPLIED" | "ARCHIVED";

export const INQUIRY_STATUSES: { value: InquiryStatus; label: string }[] = [
  { value: "NEW", label: "New" },
  { value: "REPLIED", label: "Replied" },
  { value: "ARCHIVED", label: "Archived" },
];

export const inquiryStatusLabel = (status: InquiryStatus): string =>
  INQUIRY_STATUSES.find(({ value }) => value === status)?.label ?? status;

export const NAME_MAX = 80;
export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;
export const VENUE_MAX = 200;
export const GUESTS_MAX = 100_000;

// The form's hidden field: people never see it, so anything in it came from a bot
export const HONEYPOT_FIELD = "website";

// What a picked Attendly event pre-fills (T-811): never its guest list
export interface InquiryEventOption {
  id: string;
  title: string;
  // YYYY-MM-DD on the event's clock
  date: string;
  venue: string | null;
  guests: number;
}
