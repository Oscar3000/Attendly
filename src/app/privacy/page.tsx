import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/legal-page";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy · Attendly",
  description: "What Attendly collects, why, who it's shared with, and your rights.",
};

const email = <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>;

/**
 * The privacy policy (T-1005). It describes what the code actually does: keep it in step when a
 * feature starts collecting something new (vendor documents added the Vendors section, T-806)
 */
const sections: LegalSection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <>
        <p>
          Attendly is run by {LEGAL.operator} (&ldquo;we&rdquo;). We decide how the personal data of
          people with an Attendly account is used. For the guests a host adds to an event, the host
          decides and we handle that data on their behalf (see <a href="#guests">Guests</a>).
        </p>
        <p>Questions, requests and complaints about your data: {email}.</p>
      </>
    ),
  },
  {
    id: "what-we-collect",
    title: "What we collect",
    body: (
      <ul>
        <li>
          <strong>Your account:</strong> your name, email address, a hashed version of your password
          (we never see the password itself), and whether you&apos;ve verified your email. If you
          sign in with Google, we receive your name, email address and profile picture from Google.
        </li>
        <li>
          <strong>Sign-ins:</strong> for each signed-in session, the IP address and browser it came
          from, so we can keep your account secure.
        </li>
        <li>
          <strong>Your events:</strong> what you enter about them: the title, date, venue, the words
          and colours on the event page, and any cover image you upload. We re-encode uploaded
          images, which removes embedded data such as location and camera details.
        </li>
        <li>
          <strong>Your guests:</strong> the names you add, how many people each invitation admits,
          their replies, and who was checked in at the door and when.
        </li>
        <li>
          <strong>Door helpers:</strong> the name you give each helper&apos;s check-in link, and
          which guests it admitted.
        </li>
        <li>
          <strong>Vendors:</strong> if you list a business, its profile, photos and contact details,
          and the documents you upload to verify it. See <a href="#vendors">Vendors</a>.
        </li>
      </ul>
    ),
  },
  {
    id: "why",
    title: "Why we use it",
    body: (
      <>
        <ul>
          <li>
            To provide Attendly: run your account, show your event page and guests&apos; tickets,
            and check guests in. This is necessary for our agreement with you (the{" "}
            <Link href="/terms">terms</Link>).
          </li>
          <li>
            To send the emails the service needs: verifying your address, resetting your password,
            confirming an email change.
          </li>
          <li>
            To keep Attendly safe: preventing abuse, investigating problems, and suspending accounts
            that break the terms. This is our legitimate interest in running a secure service.
          </li>
          <li>
            To understand how Attendly is used overall: counts such as sign-ups and events created
            each month, read from our own database. We don&apos;t use third-party analytics or
            advertising, and we don&apos;t sell personal data.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "guests",
    title: "Guests",
    body: (
      <>
        <p>
          A host adds guests to their event; guests don&apos;t sign up. The host is responsible for
          having a good reason to add someone and for telling them how their details are used. We
          only use guest data to provide the event for that host.
        </p>
        <p>
          Each guest&apos;s ticket link works like a key: anyone with the link can see that
          invitation. Event pages are public to anyone with their link but are hidden from search
          engines. If you&apos;re a guest and want your details changed or removed, ask the host, or
          write to us at {email} and we&apos;ll pass it on.
        </p>
      </>
    ),
  },
  {
    id: "vendors",
    title: "Vendors",
    body: (
      <>
        <p>
          If you list a business in the vendor directory, your profile, photos, and the contact
          details you choose to show are public, and search engines can find them. The email you
          give for inquiries is never shown.
        </p>
        <p>
          Before a listing goes live, we verify the business. Depending on how it&apos;s set up, we
          ask for a business registration certificate and number, or a government ID and a photo of
          you holding it. We use these documents only to check that the business is real and belongs
          to you. Only Attendly&apos;s verification team can see them; they&apos;re never shown on
          your page or shared with hosts. We don&apos;t record the number on your ID. We re-encode
          photos of documents, which removes embedded data such as location.
        </p>
        <p>
          We delete the documents 30 days after we approve or reject the business (time to answer a
          question or a report about the listing), and at once if you delete them before we review
          them or delete your account. What we keep is the decision: when the business was verified,
          by which staff member, which kinds of document were checked and, for a registered
          business, its registration number.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "Who we share it with",
    body: (
      <>
        <p>Only the services we need to run Attendly, under contracts that protect the data:</p>
        <ul>
          <li>
            <strong>Our hosting and database providers</strong>, which store and serve the app.
          </li>
          <li>
            <strong>Resend</strong>, which sends our emails. It receives your email address and the
            message.
          </li>
          <li>
            <strong>Google</strong>, only if you choose to sign in with Google.
          </li>
        </ul>
        <p>
          Some of these process data outside your country. Where they do, we rely on their
          contractual safeguards for international transfers. We share data with authorities only
          when the law requires it.
        </p>
        <p>
          Attendly staff can see account and event details to give support and to enforce the terms.
          To reproduce a problem, staff may view the app as you for up to an hour; every such
          session is recorded.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <p>
        We use only the cookies needed to keep you signed in (and, for Attendly staff, to return to
        their own session after viewing the app as a user). There are no advertising or tracking
        cookies, so there&apos;s nothing to opt out of.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <ul>
        <li>Your account, events and guests: until you or the host delete them.</li>
        <li>Sign-in sessions: they stop working after 7 days without use, and when you log out.</li>
        <li>Door helper links: they stop working a day after the event.</li>
        <li>
          Vendor verification documents: 30 days after we approve or reject the business (see{" "}
          <a href="#vendors">Vendors</a>).
        </li>
        <li>
          Records of actions Attendly staff take on accounts: kept to show the service is run
          fairly, even after an account is deleted.
        </li>
      </ul>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>
          You can ask for a copy of your data, ask us to correct or delete it, object to how we use
          it, or ask us to move it to another service. You can change your name, email and password
          yourself on your account page. For anything else, write to {email}; we reply within 30
          days.
        </p>
        <p>
          If you&apos;re unhappy with our answer, you can complain to your data protection
          authority. In Nigeria that&apos;s the Nigeria Data Protection Commission.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        Connections to Attendly are encrypted, passwords are stored hashed, ticket and door links
        are long random secrets, and only a hash of each door link is stored. No system is perfectly
        secure; if a breach puts your data at risk, we&apos;ll tell you and the authorities as the
        law requires.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        You must be 18 or older to create an account. Hosts may add children as guests (a birthday
        party, say); they&apos;re responsible for having their parents&apos; agreement.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        When we change this policy, we update the date at the top. If a change affects how we use
        your data, we&apos;ll tell you by email before it takes effect.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="This explains what personal data Attendly collects, why, who it's shared with, and what you can ask us to do with it. We've kept it short and plain."
      updated={LEGAL.privacyVersion}
      sections={sections}
    />
  );
}
