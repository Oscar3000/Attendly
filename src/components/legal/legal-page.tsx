import Link from "next/link";
import { isLegalDraft } from "@/lib/legal";

/**
 * The shell for the privacy policy and terms (T-1005): a readable column with a contents list,
 * so a section can be linked to (#cookies, #guests) from elsewhere in the app
 */

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

interface LegalPageProps {
  title: string;
  intro: string;
  // ISO date
  updated: string;
  sections: LegalSection[];
}

const updatedFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

export function LegalPage({ title, intro, updated, sections }: LegalPageProps) {
  return (
    <div className="min-h-dvh bg-paper px-6 py-8 text-ink">
      <header className="mx-auto flex max-w-[720px] items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center font-display text-[26px] font-extrabold tracking-tight"
        >
          attendly
        </Link>
        <nav aria-label="Legal" className="flex gap-1 text-[15px]">
          <Link href="/privacy" className="inline-flex min-h-11 items-center px-2">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center px-2">
            Terms
          </Link>
        </nav>
      </header>

      <main className="mx-auto mt-10 max-w-[720px] pb-16">
        <p className="font-mono text-[13px] text-slate">
          Last updated{" "}
          <time dateTime={updated}>{updatedFormat.format(new Date(`${updated}T00:00:00Z`))}</time>
        </p>
        <h1 className="mt-2 font-display text-[clamp(2.5rem,6vw,3.5rem)] leading-none font-extrabold tracking-tight">
          {title}
        </h1>
        {isLegalDraft() && (
          <p role="note" className="mt-4 rounded-xl border-[1.5px] border-ember p-3 text-[15px]">
            This is a draft and isn&apos;t in force yet.
          </p>
        )}
        <p className="mt-4 text-[17px] leading-relaxed">{intro}</p>

        <nav aria-label="Contents" className="mt-8 rounded-2xl bg-card p-5">
          <h2 className="font-mono text-[13px] font-medium text-slate">CONTENTS</h2>
          <ol className="mt-2 grid gap-0.5 sm:grid-cols-2">
            {sections.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="inline-flex min-h-11 items-center">
                  {index + 1}. {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {sections.map((section, index) => (
          <section key={section.id} id={section.id} className="mt-10 scroll-mt-6">
            <h2 className="font-display text-2xl font-extrabold tracking-tight">
              {index + 1}. {section.title}
            </h2>
            <div className="mt-3 space-y-3 text-[17px] leading-relaxed [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
              {section.body}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
