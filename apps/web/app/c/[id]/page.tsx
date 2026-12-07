import { BRAND } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AppLinks } from '../../../components/AppLinks';
import { CoverHero, PublicShell } from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { APP_SCHEME, fill, fillCount, publicCrew } from '../../../lib/public-api';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const c = await publicCrew(id);
  const t = strings('en').share;
  if (!c) return { title: t.crewNotFound, robots: { index: false } };
  const title = fill(t.crewTitle, { name: c.name });
  const description = `${fillCount(t, 'crewMembers', c.memberCount)} · ${c.description || t.crewBody}`;
  return {
    title: `${title} · ${BRAND.name}`,
    description,
    openGraph: { type: 'website', title, description },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** Shared crew link (F-GRW-02): open crews only; joining happens in the app. */
export default async function CrewSharePage({ params, searchParams }: Props) {
  const [{ id }, { lang }] = await Promise.all([params, searchParams]);
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  const c = await publicCrew(id);
  if (!c) notFound();
  return (
    <PublicShell lang={language}>
      <article className="flex flex-col gap-6">
        {/* The crew's cover, else its category's stock photo (D-232), as the hero (D-234). */}
        <CoverHero
          src={c.cover ? c.cover.md : c.coverPhoto ? `/covers/${c.coverPhoto}.webp` : null}
          imgTestId="crew-share-cover"
        >
          <h1 className="font-display text-[2.125rem] leading-[1.05] font-bold tracking-[-0.02em] text-white sm:text-[2.75rem]">
            {c.name}
          </h1>
          <p className="font-semibold text-white/85" data-testid="crew-share-members">
            {fillCount(t.share, 'crewMembers', c.memberCount)}
          </p>
        </CoverHero>
        {c.description ? (
          <p className="whitespace-pre-line leading-relaxed">{c.description}</p>
        ) : null}
        <p className="text-muted">{t.share.crewBody}</p>
      </article>
      <AppLinks deepLink={`${APP_SCHEME}crews/${c.id}`} t={t.share} />
    </PublicShell>
  );
}
