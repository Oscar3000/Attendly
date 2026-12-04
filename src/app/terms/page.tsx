import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of service · Attendly",
  description: "The agreement between you and Attendly when you use it.",
};

const email = <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>;

/**
 * The terms of service (T-1005). T-813 adds a section for vendors (listing accuracy, document
 * truthfulness, no misuse of guest data, placement refunds), which T-803's form links to
 */
const sections: LegalSection[] = [
  {
    id: "agreement",
    title: "The agreement",
    body: (
      <p>
        These terms are an agreement between you and {LEGAL.operator}, which runs Attendly. By
        creating an account or using Attendly you accept them. Our{" "}
        <Link href="/privacy">privacy policy</Link> explains how we handle personal data.
      </p>
    ),
  },
  {
    id: "accounts",
    title: "Your account",
    body: (
      <ul>
        <li>You must be 18 or older and give a real email address.</li>
        <li>
          Keep your password to yourself. You&apos;re responsible for what happens in your account.
        </li>
        <li>Tell us at {email} if you think someone else has used it.</li>
      </ul>
    ),
  },
  {
    id: "hosting",
    title: "Hosting an event",
    body: (
      <>
        <p>
          You own what you put into Attendly: your event details, images and guest list. You give us
          permission to store and show it only as needed to run your event, for example on your
          event page and your guests&apos; tickets.
        </p>
        <p>When you add guests, you confirm that:</p>
        <ul>
          <li>you have a good reason to add them and will use their details only for the event;</li>
          <li>
            you&apos;ll tell them how their details are used, if the law where you are requires it;
          </li>
          <li>
            you have the rights to the images and words you upload, and they don&apos;t break the
            law.
          </li>
        </ul>
        <p>
          Ticket and door helper links work like keys. Share them only with the people they&apos;re
          for; anyone with a link can use it.
        </p>
      </>
    ),
  },
  {
    id: "vendors",
    title: "Listing as a vendor",
    body: (
      <>
        <p>
          If you list a business in the vendor directory, these terms also apply to your listing.
          You confirm that:
        </p>
        <ul>
          <li>
            your listing is accurate: the business is real and yours (or you may act for it), the
            photos show your own work, and what you say about it, including its category and price
            range, is true and kept up to date;
          </li>
          <li>
            the documents you upload to verify the business are genuine, yours to share, and
            unaltered. Uploading a false document ends your listing and may be reported;
          </li>
          <li>
            you&apos;ll use the details of hosts who contact you, and of events you&apos;re attached
            to, only to answer them and work their event. Never for marketing lists, and never
            shared with anyone else. You never see an event&apos;s guest list;
          </li>
          <li>you&apos;ll deal fairly with hosts, and deliver what you agree with them.</li>
        </ul>
        <p>
          Bookings, deposits and payments are between you and the host. Attendly passes on messages
          but isn&apos;t a party to your agreement with them.
        </p>
        <p>
          We verify businesses before they&apos;re listed, and may suspend a listing or withdraw its
          verification if it breaks these terms or we receive a credible report about it. We&apos;ll
          tell you why on your vendor dashboard, and you can reply to {email}.
        </p>
        <p>
          Paid placements on the homepage run for the calendar month you buy. If we suspend your
          listing during one, it ends early. We refund the unused days unless the suspension was for
          false documents or fraud; a placement you end yourself isn&apos;t refunded.
        </p>
      </>
    ),
  },
  {
    id: "acceptable-use",
    title: "What you can't do",
    body: (
      <ul>
        <li>Use Attendly for anything illegal, fraudulent, or to harass or deceive anyone.</li>
        <li>
          Pretend to be someone else, or make an event page that imitates another organisation.
        </li>
        <li>Send spam, or add people as guests to collect their details for other uses.</li>
        <li>
          Try to get into accounts or data that aren&apos;t yours, overload the service, or get
          around its limits.
        </li>
      </ul>
    ),
  },
  {
    id: "suspension",
    title: "Suspension and closing your account",
    body: (
      <>
        <p>
          If you break these terms, we may hide an event or suspend your account. Where we can,
          we&apos;ll tell you why when you next try to log in, and you can reply to {email} if you
          think we got it wrong.
        </p>
        <p>
          You can stop using Attendly at any time. To close your account and delete your events and
          guest lists, write to {email}.
        </p>
      </>
    ),
  },
  {
    id: "service",
    title: "The service",
    body: (
      <>
        <p>
          Attendly is free to use for hosts today. If we introduce paid features, we&apos;ll show
          the price before you pay, and these terms will say how refunds work.
        </p>
        <p>
          We work to keep Attendly running and your data safe, but we provide it &ldquo;as
          is&rdquo;: we can&apos;t promise it will always be available or free of errors. Keep your
          own copy of anything essential, such as your guest list, before the day.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Liability",
    body: (
      <p>
        As far as the law allows, we aren&apos;t liable for indirect losses, or for losses caused by
        how a host runs their event. Nothing in these terms limits liability that the law
        doesn&apos;t allow us to limit, or your rights as a consumer.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        When we change these terms, we update the date at the top. If a change matters, we&apos;ll
        email you before it takes effect; using Attendly after that means you accept the new terms.
      </p>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: (
      <p>
        These terms are governed by the laws of {LEGAL.governingLaw}, whose courts settle any
        dispute we can&apos;t resolve together. Write to {email} first; most things are quicker to
        fix that way.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      intro="The agreement between you and Attendly when you use it: what you can expect from us, and what we expect from you."
      updated={LEGAL.termsVersion}
      sections={sections}
    />
  );
}
