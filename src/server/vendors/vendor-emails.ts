/**
 * Verification emails (T-806): operators hear when a profile is waiting for review, and the
 * vendor hears the decision. Sending never fails the change: it's saved, and the dashboards
 * show it
 */
import "server-only";
import { escapeHtml, linkEmail } from "@/server/auth/auth-emails";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";
import { sendEmail, type Email } from "@/server/email/send-email";
import { absoluteUrl } from "@/lib/utils";

const QUEUE_URL = () => absoluteUrl("/dashboard/operator/verifications");
const DASHBOARD_URL = () => absoluteUrl("/dashboard/vendor");

// `resubmitted`: a reviewed change on a verified profile sent it back (T-804)
export function reviewRequestedEmail(
  to: string,
  businessName: string,
  reason: "submitted" | "changed",
): Email {
  return linkEmail(
    to,
    `Vendor to verify: ${businessName}`,
    reason === "submitted"
      ? `${businessName} submitted their business for verification.`
      : `${businessName} changed details we verified (their business name, type, registration number or country), so their profile needs checking again.`,
    "Open the verification queue",
    QUEUE_URL(),
    "The queue is oldest first. You're getting this because your staff role can verify vendors.",
  );
}

export function verifiedEmail(to: string, businessName: string): Email {
  return linkEmail(
    to,
    `${businessName} is verified on Attendly`,
    `We've verified ${businessName}. Publish your page when it's ready, and you'll appear in the Attendly vendor directory.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Your documents are deleted 30 days after our decision; they're never shown on your page.",
  );
}

export function rejectedEmail(to: string, businessName: string, reason: string): Email {
  return linkEmail(
    to,
    `We couldn't verify ${businessName} yet`,
    `We couldn't verify ${businessName}. Our reviewer wrote: "${reason}" Fix what they asked for, upload your documents again and resubmit.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Questions? Reply to this email.",
  );
}

export async function sendVendorEmails(...emails: Email[]): Promise<void> {
  const results = await Promise.allSettled(emails.map((email) => sendEmail(email)));
  for (const result of results) {
    if (result.status === "rejected") console.error("[vendors] email not sent:", result.reason);
  }
}

// Tell the verifiers a profile is waiting
export async function notifyVerifiers(
  businessName: string,
  reason: "submitted" | "changed",
): Promise<void> {
  const recipients = await operatorUserRepo.staffEmailsWith({ vendor: ["verify"] });
  await sendVendorEmails(...recipients.map((to) => reviewRequestedEmail(to, businessName, reason)));
}

const INBOX_URL = () => absoluteUrl("/dashboard/vendor/inquiries");

export interface InquiryEmailDetails {
  businessName: string;
  name: string;
  email: string;
  phone: string | null;
  // "Saturday, May 22, 2027"
  eventDate: string | null;
  venue: string | null;
  guests: number | null;
  eventTitle: string | null;
  message: string;
}

// To the vendor (T-811): the whole inquiry, replies going straight to the sender
export function inquiryEmail(to: string, details: InquiryEmailDetails): Email {
  const facts = [
    ["From", `${details.name} <${details.email}>`],
    ["Phone", details.phone],
    ["Event", details.eventTitle],
    ["Date", details.eventDate],
    ["Venue", details.venue],
    ["Guests", details.guests === null ? null : `About ${details.guests}`],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  const intro = `${details.name} sent ${details.businessName} an inquiry through Attendly.`;
  const outro =
    "Reply to this email to answer them directly. Your email address isn't shown on your page.";
  return {
    to,
    replyTo: details.email,
    subject: `New inquiry from ${details.name}`,
    text: [
      intro,
      facts.map(([label, value]) => `${label}: ${value}`).join("\n"),
      details.message,
      `All your inquiries: ${INBOX_URL()}`,
      outro,
    ].join("\n\n"),
    html: [
      `<p>${escapeHtml(intro)}</p>`,
      `<table>${facts
        .map(
          ([label, value]) =>
            `<tr><td style="color:#666666;padding-right:12px">${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`,
        )
        .join("")}</table>`,
      `<p style="white-space:pre-line">${escapeHtml(details.message)}</p>`,
      `<p><a href="${escapeHtml(INBOX_URL())}" style="color:#16141D;font-weight:600">All your inquiries</a></p>`,
      `<p style="color:#666666;font-size:13px">${escapeHtml(outro)}</p>`,
    ].join("\n"),
  };
}

/**
 * To the sender (T-811): a receipt. It never repeats their message, so the form can't be used
 * to send someone else's words to an address of the sender's choosing
 */
export function inquiryReceiptEmail(to: string, businessName: string, vendorUrl: string): Email {
  return linkEmail(
    to,
    `Your message to ${businessName} was sent`,
    `We passed your inquiry to ${businessName}. They'll reply to you directly, by email or phone.`,
    `See ${businessName} on Attendly`,
    vendorUrl,
    "If you didn't send this, someone used your email address on Attendly; you can ignore it.",
  );
}

const CALENDAR_URL = () => absoluteUrl("/dashboard/vendor/calendar");

// To the vendor (T-812): a host attached them to an event, waiting in their calendar
export function attachedEmail(
  to: string,
  details: {
    hostName: string;
    eventTitle: string;
    when: string;
    venue: string | null;
    role: string | null;
  },
): Email {
  const as = details.role ? ` as ${details.role}` : "";
  const where = details.venue ? ` at ${details.venue}` : "";
  return linkEmail(
    to,
    `${details.hostName} added you to ${details.eventTitle}`,
    `${details.hostName} added you${as} to ${details.eventTitle}, ${details.when}${where}. It's in your calendar as tentative: accept or decline it there.`,
    "Open your calendar",
    CALENDAR_URL(),
    "You'll see the event's date, venue and headcount once you accept. Never its guest list.",
  );
}

// To the vendor (T-812): the host took them off the event
export function detachedEmail(
  to: string,
  details: { hostName: string; eventTitle: string },
): Email {
  return linkEmail(
    to,
    `${details.hostName} removed you from ${details.eventTitle}`,
    `${details.hostName} removed you from ${details.eventTitle}. We marked the booking cancelled in your calendar.`,
    "Open your calendar",
    CALENDAR_URL(),
    "If you think this is a mistake, contact the host directly.",
  );
}

// To the host (T-812): the vendor answered
export function vendorAnsweredEmail(
  to: string,
  details: { businessName: string; eventTitle: string; accepted: boolean; eventUrl: string },
): Email {
  return linkEmail(
    to,
    `${details.businessName} ${details.accepted ? "accepted" : "declined"} ${details.eventTitle}`,
    details.accepted
      ? `${details.businessName} accepted your invitation to work at ${details.eventTitle}.`
      : `${details.businessName} declined your invitation to work at ${details.eventTitle}. You can find another vendor in the directory.`,
    "See your event's vendors",
    details.eventUrl,
    "Vendors on your event see its date, venue and headcount, never your guest list.",
  );
}

// To the vendor (T-813): their listing is off the directory, and why
export function suspendedEmail(to: string, businessName: string, reason: string): Email {
  return linkEmail(
    to,
    `${businessName} is suspended on Attendly`,
    `We've suspended ${businessName}'s listing, so hosts can't see it, and any homepage placements have ended. The reason: "${reason}"`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "If you think we got this wrong, reply to this email. Unused paid placement days are refunded as our terms describe.",
  );
}

export function reinstatedEmail(to: string, businessName: string, verified: boolean): Email {
  return linkEmail(
    to,
    `${businessName} is no longer suspended`,
    verified
      ? `We've lifted the suspension on ${businessName}. Your business is still verified: publish your page again when it's ready.`
      : `We've lifted the suspension on ${businessName}. Verify your business to list it.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Questions? Reply to this email.",
  );
}

export function revokedEmail(to: string, businessName: string, reason: string): Email {
  return linkEmail(
    to,
    `We need to verify ${businessName} again`,
    `We've withdrawn ${businessName}'s verification, so your page is off the directory until we check it again. The reason: "${reason}" Upload your documents again from your vendor dashboard.`,
    "Open your vendor dashboard",
    DASHBOARD_URL(),
    "Questions? Reply to this email.",
  );
}

// To the staff who handle reports (T-813, until T-707's queue)
const REPORT_URL = (id: string) => absoluteUrl(`/dashboard/operator/reports?id=${id}`);

export function listingReportEmail(
  to: string,
  details: {
    reportId: string;
    slug: string;
    businessName: string;
    reason: string;
    details: string;
    reporterEmail: string | null;
    // A review report (T-817d): whose review it is
    review?: { authorName: string } | null;
  },
): Email {
  return {
    to,
    ...(details.reporterEmail ? { replyTo: details.reporterEmail } : {}),
    subject: details.review
      ? `Review reported: ${details.businessName}`
      : `Listing reported: ${details.businessName}`,
    text: [
      details.review
        ? `Someone reported ${details.review.authorName}'s review of ${details.businessName} (/vendors/${details.slug}).`
        : `Someone reported ${details.businessName} (/vendors/${details.slug}).`,
      `Reason: ${details.reason}`,
      details.details,
      details.reporterEmail
        ? `Reported by ${details.reporterEmail}; reply to this email to answer them.`
        : "Reported without an email address.",
      `Resolve or dismiss it in the reports queue: ${REPORT_URL(details.reportId)}`,
    ].join("\n\n"),
  };
}

// The reporter, once an operator decided their report (T-707). The operator's note is staff
// only: this says only whether anything was done
export function reportDecidedEmail(
  to: string,
  businessName: string | null,
  resolved: boolean,
  about: "VENDOR" | "REVIEW" = "VENDOR",
): Email {
  const listing =
    about === "REVIEW"
      ? businessName
        ? `a review of ${businessName}`
        : "a review"
      : businessName
        ? `the listing for ${businessName}`
        : "a vendor listing";
  return {
    to,
    subject: "Your report to Attendly",
    text: [
      `Thanks for reporting ${listing}. We've looked into it.`,
      resolved
        ? `We've taken action on ${about === "REVIEW" ? "the review" : "the listing"}. We don't share the details, but your report made a difference.`
        : "We didn't find anything against our terms this time. If something new happens, report it again from the vendor's page.",
      "The Attendly team",
    ].join("\n\n"),
  };
}

// Placement orders (T-814a): the vendor's transfer instructions, the staff who confirm payments,
// and the vendor once their months are booked

const PROMOTE_URL = () => absoluteUrl("/dashboard/vendor/promote");
const PLACEMENTS_URL = () => absoluteUrl("/dashboard/operator/placements");

export interface OrderEmailDetails {
  businessName: string;
  reference: string;
  // "Catering"
  category: string;
  months: number;
  // "₦50,000"
  amount: string;
}

export function orderPlacedEmail(
  to: string,
  order: OrderEmailDetails,
  bank: { bankName: string; accountName: string; accountNumber: string },
  // "Friday, December 11, 2026"
  expires: string,
): Email {
  return linkEmail(
    to,
    `Your Attendly placement order ${order.reference}`,
    `To put ${order.businessName} on the Attendly homepage in ${order.category} for ${order.months === 1 ? "1 month" : `${order.months} months`}, transfer ${order.amount} to ${bank.accountName}, ${bank.bankName}, account ${bank.accountNumber}, with ${order.reference} as the reference (narration), by ${expires}. We'll email you when we've matched your payment, usually within one working day.`,
    "See your order",
    PROMOTE_URL(),
    "Without the reference we can't match your transfer. Questions? Reply to this email.",
  );
}

export function orderToConfirmEmail(to: string, order: OrderEmailDetails): Email {
  return linkEmail(
    to,
    `Placement order to confirm: ${order.reference}`,
    `${order.businessName} ordered ${order.months === 1 ? "1 month" : `${order.months} months`} in ${order.category} for ${order.amount}. When a transfer with the reference ${order.reference} arrives, mark the order paid.`,
    "Open placements",
    PLACEMENTS_URL(),
    "You're getting this because your staff role can grant placements.",
  );
}

export function orderPaidEmail(
  to: string,
  order: OrderEmailDetails,
  // "December 2026 to February 2027"
  months: string,
): Email {
  return linkEmail(
    to,
    `Payment received: ${order.businessName} is on the Attendly homepage`,
    `We've received ${order.amount} for order ${order.reference}. ${order.businessName} shows in the ${order.category} tab on the Attendly homepage for ${months}, while your page is published.`,
    "Open your vendor dashboard",
    PROMOTE_URL(),
    "Thank you for promoting your business on Attendly.",
  );
}

// Tell the staff who can grant placements that an order is waiting for its transfer
export async function notifyPlacementStaff(order: OrderEmailDetails): Promise<void> {
  const recipients = await operatorUserRepo.staffEmailsWith({ placement: ["grant"] });
  await sendVendorEmails(...recipients.map((to) => orderToConfirmEmail(to, order)));
}

// To a review's author (T-817b): the vendor replied, on the vendor's page
export function reviewReplyEmail(to: string, businessName: string, vendorUrl: string): Email {
  return linkEmail(
    to,
    `${businessName} replied to your review`,
    `${businessName} replied to the review you left on Attendly. Their reply shows under your review on their page.`,
    "See the reply",
    vendorUrl,
    "Vendors can reply once to each review. You're getting this because you reviewed them.",
  );
}

// To the staff who handle reports (T-817c): a run of reviews from brand-new accounts
export function newAccountReviewsEmail(
  to: string,
  businessName: string,
  consoleUrl: string,
): Email {
  return linkEmail(
    to,
    `Reviews to check: ${businessName}`,
    `${businessName} got several reviews this week from accounts created that same week. They may be genuine (a host's friends) or not; they're marked "New accounts" in the console.`,
    "Check the reviews",
    consoleUrl,
    "You're getting this because your staff role resolves reports. Hide a review only with a reason its author can read.",
  );
}
