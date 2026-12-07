import { BRAND } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AppLinks } from '../../../components/AppLinks';
import { displayTitle, PublicShell } from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { APP_SCHEME, fill, publicProfile } from '../../../lib/public-api';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await publicProfile(id);
  const t = strings('en').share;
  if (!p) return { title: t.profileNotFound, robots: { index: false } };
  const title = fill(t.profileTitle, { name: p.displayName });
  return {
    title: `${title} · ${BRAND.name}`,
    description: t.profileBody,
    robots: { index: false },
    openGraph: { type: 'profile', title, description: t.profileBody },
    twitter: { card: 'summary_large_image', title, description: t.profileBody },
  };
}

/** Shared profile link (F-GRW-02): the name, badge and (for public profiles) a photo; everything else in-app. */
export default async function ProfileSharePage({ params, searchParams }: Props) {
  const [{ id }, { lang }] = await Promise.all([params, searchParams]);
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  const p = await publicProfile(id);
  if (!p) notFound();
  return (
    <PublicShell lang={language}>
      <article className="flex flex-col items-center gap-4 rounded-card border border-hairline bg-surface px-5 py-8 text-center">
        {p.photo ? (
          // Signed, expiring media URLs cannot go through the Next image optimiser's static allow-list.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photo.md} alt="" className="size-32 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-32 items-center justify-center rounded-full bg-surface-high font-display text-4xl font-bold text-text"
          >
            {initialsOf(p.displayName)}
          </span>
        )}
        <h1 className={displayTitle} data-testid="profile-share-title">
          {fill(t.share.profileTitle, { name: p.displayName })}
          {p.verified ? (
            <span className="ml-2 text-text" aria-label={t.profile.verified}>
              ✓
            </span>
          ) : null}
        </h1>
        <p className="text-muted">{t.share.profileBody}</p>
      </article>
      <AppLinks deepLink={`${APP_SCHEME}users/${p.id}`} t={t.share} />
    </PublicShell>
  );
}

/** Two initials (first and last word), like the app's avatars without a photo (D-233). */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
