import { BRAND, FOUNDERS, SUPPORTED_LANGUAGES } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { resolveLanguage, strings } from '../../lib/i18n';
import { companyDetails } from '../../lib/legal';
import { LegalFooter } from '../../lib/legal-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'About us',
  description: `${BRAND.name}: why we built it, our vision, mission and goals, and the founders.`,
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Section headings: Inter Tight, a clear step under the page title (D-234). */
const sectionTitle = 'font-display text-[1.75rem] leading-tight font-bold tracking-[-0.02em]';

/** About us (D-188): vision, mission, goals and the founders, in the visitor's language. */
export default async function AboutPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const { lang } = await searchParams;
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  const a = t.landing.about;
  const email = companyDetails().supportEmail;
  const goals = [a.goals.launch, a.goals.safety, a.goals.free, a.goals.cities];
  return (
    <main
      lang={language}
      className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-12 px-4 pt-5 pb-12 sm:px-6 sm:pt-8 sm:gap-16"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/?lang=${language}`}
          className="font-display text-lg font-bold tracking-[-0.01em] text-text"
        >
          {BRAND.name}
        </Link>
        <nav aria-label={t.settings.language} className="flex flex-wrap gap-2">
          {SUPPORTED_LANGUAGES.map((code) => (
            <Link
              key={code}
              href={`/about?lang=${code}`}
              hrefLang={code}
              aria-current={code === language ? 'true' : undefined}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-chip border border-hairline bg-surface-raised px-3 text-sm font-semibold aria-[current=true]:border-selected aria-[current=true]:bg-selected aria-[current=true]:text-on-selected"
            >
              {t.settings.languageNames[code]}
            </Link>
          ))}
        </nav>
      </header>

      <section aria-labelledby="about-title" className="flex flex-col gap-4">
        <p className="text-sm font-semibold text-muted">{t.brand.tagline}</p>
        <h1
          id="about-title"
          className="font-display text-[2.5rem] leading-[1.05] font-bold tracking-[-0.025em] sm:text-[3.5rem]"
        >
          {a.title}
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-muted">{a.intro}</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section
          aria-labelledby="vision"
          className="flex flex-col gap-3 rounded-card bg-selected p-6 text-on-selected sm:p-8"
        >
          <h2 id="vision" className="text-sm font-semibold opacity-80">
            {a.visionTitle}
          </h2>
          <p className="font-display text-2xl leading-snug font-bold tracking-[-0.01em]">
            {a.vision}
          </p>
        </section>
        <section
          aria-labelledby="mission"
          className="flex flex-col gap-3 rounded-card border border-hairline bg-surface p-6 sm:p-8"
        >
          <h2 id="mission" className="text-sm font-semibold text-muted">
            {a.missionTitle}
          </h2>
          <p className="font-display text-2xl leading-snug font-bold tracking-[-0.01em]">
            {a.mission}
          </p>
        </section>
      </div>

      <section aria-labelledby="goals" className="flex flex-col gap-5">
        <h2 id="goals" className={sectionTitle}>
          {a.goalsTitle}
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2">
          {goals.map((g, i) => (
            <li key={g} className="flex gap-4 rounded-card border border-hairline bg-surface p-5">
              <span
                aria-hidden="true"
                className="shrink-0 font-display text-xl font-bold whitespace-nowrap text-muted tabular-nums"
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <p>{g}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="founders" className="flex flex-col gap-5">
        <h2 id="founders" className={sectionTitle}>
          {a.foundersTitle}
        </h2>
        <p className="max-w-2xl text-lg leading-relaxed text-muted">{a.foundersIntro}</p>
        <ul className="grid gap-4 sm:grid-cols-2" data-testid="founders">
          {FOUNDERS.map((f) => (
            <li
              key={f.name}
              className="flex items-center gap-4 rounded-card border border-hairline bg-surface p-5"
            >
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-high font-display text-lg font-bold text-text"
              >
                {initials(f.name)}
              </span>
              <span className="flex flex-col">
                <span className="font-display text-xl font-bold tracking-[-0.01em]">{f.name}</span>
                <span className="text-muted">{a.founderRole}</span>
              </span>
            </li>
          ))}
        </ul>
        {email ? (
          <p>
            {a.contact.split('{{email}}')[0]}
            <a className="font-semibold text-text underline" href={`mailto:${email}`}>
              {email}
            </a>
          </p>
        ) : null}
      </section>

      <footer className="flex flex-col gap-3 border-t border-hairline pt-6 text-sm text-muted">
        <Link href={`/?lang=${language}`} className="font-semibold underline">
          {a.back}
        </Link>
        <LegalFooter />
        <span>
          © {new Date().getFullYear()} {BRAND.name} · Hyderabad
        </span>
      </footer>
    </main>
  );
}
