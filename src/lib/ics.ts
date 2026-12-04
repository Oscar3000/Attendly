/**
 * Calendar files (iCalendar, RFC 5545): "Add to calendar" on a guest's ticket (T-510), one
 * event, and the vendor's subscribed calendar feed (T-816), many. Times are in UTC, which every
 * calendar app converts to the viewer's zone
 */

export interface CalendarEvent {
  // Stable per invitation, so downloading again updates the entry instead of adding another
  uid: string;
  title: string;
  start: Date;
  end: Date;
  location?: string | undefined;
  description?: string | undefined;
  url?: string | undefined;
  // Omitted means confirmed; calendars may show a tentative entry differently
  status?: "CONFIRMED" | "TENTATIVE" | undefined;
  // When the entry last changed, so a subscribed calendar knows to update it
  lastModified?: Date | undefined;
}

export interface CalendarOptions {
  // Identifies the product writing the file
  prodId?: string;
  // The calendar's name when subscribed (X-WR-CALNAME, read by Google and Apple)
  name?: string;
  // How often subscribers should refetch, as an ISO duration like "PT1H"
  refresh?: string;
}

// 2027-05-24T15:00:00.000Z -> 20270524T150000Z
const utc = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

// Commas, semicolons and backslashes are separators in iCalendar text; newlines are written \n
const text = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Lines may be at most 75 bytes; longer ones continue on the next line after a space. Splits
// between characters, never inside a multi-byte one
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    // Continuation lines start with a space, which counts towards their 75
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const vevent = (event: CalendarEvent, now: Date): string[] => [
  "BEGIN:VEVENT",
  `UID:${event.uid}`,
  `DTSTAMP:${utc(now)}`,
  `DTSTART:${utc(event.start)}`,
  `DTEND:${utc(event.end)}`,
  `SUMMARY:${text(event.title)}`,
  ...(event.location ? [`LOCATION:${text(event.location)}`] : []),
  ...(event.description ? [`DESCRIPTION:${text(event.description)}`] : []),
  // A URI, not text: no escaping
  ...(event.url ? [`URL:${event.url}`] : []),
  ...(event.status ? [`STATUS:${event.status}`] : []),
  ...(event.lastModified ? [`LAST-MODIFIED:${utc(event.lastModified)}`] : []),
  "END:VEVENT",
];

export function toIcsCalendar(
  events: CalendarEvent[],
  { prodId = "-//Attendly//Tickets//EN", name, refresh }: CalendarOptions = {},
  now = new Date(),
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${prodId}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(name ? [`X-WR-CALNAME:${text(name)}`] : []),
    // The standard property (RFC 7986) and the one older clients read
    ...(refresh
      ? [`REFRESH-INTERVAL;VALUE=DURATION:${refresh}`, `X-PUBLISHED-TTL:${refresh}`]
      : []),
    ...events.flatMap((event) => vevent(event, now)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export const toIcs = (event: CalendarEvent, now = new Date()): string =>
  toIcsCalendar([event], {}, now);
