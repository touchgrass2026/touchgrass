import type { PublicEventView } from '@touchgrass/shared';
import { formatPaise } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AppLinks } from '../../../components/AppLinks';
import {
  CoverHero,
  FactChips,
  MediaTag,
  MetaRows,
  PublicShell,
  statusCard,
} from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { APP_SCHEME, fill, fillCount, formatWhen, publicEvent } from '../../../lib/public-api';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ i?: string; lang?: string }>;
}

/**
 * Link previews never include an address; mystery and private plans say even less (F-EVT-12/17), and paid or
 * attendees-only plans say the exact spot comes later (D-227).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const e = await publicEvent(slug);
  const t = strings('en').share;
  if (!e) return { title: t.notFoundTitle, robots: { index: false } };
  if (e.access === 'teaser') {
    const title = fill(t.privateTitle, { name: e.hostName });
    return {
      title,
      description: t.privateBody,
      robots: { index: false },
      openGraph: { title, description: t.privateBody },
    };
  }
  const area = placeLabel(e.areaName, e.cityName);
  const where = e.mystery ? fill(t.mysteryArea, { area }) : area;
  const description = `${formatWhen(e.startsAt, 'en', e.timezone)} · ${where} · ${fill(t.hostedBy, { name: e.hostName })}`;
  return {
    title: e.title,
    description,
    alternates: {
      canonical: `/e/${slug}`,
      languages: { en: `/e/${slug}?lang=en`, te: `/e/${slug}?lang=te`, hi: `/e/${slug}?lang=hi` },
    },
    openGraph: {
      type: 'website',
      title: e.title,
      description,
    },
    twitter: { card: 'summary_large_image', title: e.title, description },
  };
}

export default async function EventSharePage({ params, searchParams }: Props) {
  const [{ slug }, { i, lang }] = await Promise.all([params, searchParams]);
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  const e = await publicEvent(slug);
  if (!e) notFound();
  const invite = i && /^[A-Za-z0-9_-]{10,100}$/.test(i) ? `?i=${i}` : '';
  const deepLink = `${APP_SCHEME}e/${slug}${invite}`;

  const when = formatWhen(e.startsAt, language, e.timezone);

  return (
    <PublicShell lang={language}>
      {e.access === 'teaser' ? (
        <>
          <CoverHero src={null}>
            <h1 className={heroTitle}>{fill(t.share.privateTitle, { name: e.hostName })}</h1>
          </CoverHero>
          <p className="text-lg text-muted">{t.share.privateBody}</p>
          <MetaRows rows={[{ label: t.share.when, value: when }]} />
        </>
      ) : (
        <article className="flex flex-col gap-6">
          {/* The cover is the hero (D-234): its upload, else its stock photo; mystery plans have neither. */}
          <CoverHero
            src={e.cover ? e.cover.md : e.coverPhoto ? `/covers/${e.coverPhoto}.webp` : null}
          >
            {e.type === 'curated' ? <MediaTag>{t.share.curated}</MediaTag> : null}
            <h1 className={heroTitle}>{e.title}</h1>
          </CoverHero>
          {e.status === 'cancelled' ? (
            <p role="status" className={statusCard}>
              {t.share.cancelled}
            </p>
          ) : e.status === 'completed' ? (
            <p role="status" className={statusCard}>
              {t.share.ended}
            </p>
          ) : null}
          {e.onlyFor ? (
            <div className="flex flex-col gap-1" data-testid="share-only-for">
              <p className="self-start rounded-chip border border-hairline bg-surface-raised px-3 py-1 text-sm font-semibold">
                {e.onlyFor === 'man' ? t.share.menOnly : t.share.womenOnly}
              </p>
              <p className="text-sm text-muted">
                {e.onlyFor === 'man' ? t.share.menOnlyNote : t.share.womenOnlyNote}
              </p>
            </div>
          ) : null}
          <MetaRows
            rows={[
              { label: t.share.when, value: when },
              {
                label: t.share.where,
                value: (
                  <>
                    {e.mystery
                      ? fill(t.share.mysteryArea, { area: placeLabel(e.areaName, e.cityName) })
                      : placeLabel(e.areaName, e.cityName)}
                    {e.mystery ? (
                      <span className="mt-0.5 block text-sm text-muted">{t.share.mysteryNote}</span>
                    ) : e.spotHidden === 'paid' ? (
                      <span
                        className="mt-0.5 block text-sm text-muted"
                        data-testid="share-spot-note"
                      >
                        {t.share.paidNote}
                      </span>
                    ) : e.spotHidden === 'attendees' || e.spotHidden === 'approval' ? (
                      <span
                        className="mt-0.5 block text-sm text-muted"
                        data-testid="share-spot-note"
                      >
                        {t.share.attendeesNote}
                      </span>
                    ) : null}
                  </>
                ),
              },
            ]}
          />
          <div className="flex flex-col gap-3">
            <p className="font-semibold">{fill(t.share.hostedBy, { name: e.hostName })}</p>
            <FactChips
              items={[
                fill(t.share.going, { count: e.goingCount }),
                fillCount(t.share, 'spotsLeft', e.spotsLeft),
                e.pricePaise === 0 ? t.share.free : formatPaise(e.pricePaise, language),
              ]}
            />
          </div>
          {e.description ? (
            <p className="whitespace-pre-line leading-relaxed text-text">{e.description}</p>
          ) : null}
          <script
            type="application/ld+json"
            // Structured data for search: area only, never an address (mystery-safe, F-EVT-12).
            dangerouslySetInnerHTML={{ __html: eventJsonLd(e, slug) }}
          />
        </article>
      )}
      <AppLinks deepLink={deepLink} t={t.share} />
    </PublicShell>
  );
}

/** The title on the hero photo: Inter Tight 700 at display size, white on the scrim. */
const heroTitle =
  'font-display text-[2.125rem] leading-[1.05] font-bold tracking-[-0.02em] text-white sm:text-[2.75rem]';

/** "Gachibowli, Hyderabad"; just the city (or Hyderabad) when there is no area. */
function placeLabel(area: string | null, city: string | null): string {
  const c = city ?? 'Hyderabad';
  return area ? `${area}, ${c}` : c;
}

const STATUS_LD = {
  published: 'https://schema.org/EventScheduled',
  draft: 'https://schema.org/EventScheduled',
  completed: 'https://schema.org/EventScheduled',
  cancelled: 'https://schema.org/EventCancelled',
} as const;

/** schema.org Event (no address, no attendees); `<` is escaped so it can't close the script tag. */
function eventJsonLd(e: Extract<PublicEventView, { access: 'full' }>, slug: string): string {
  const doc = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    description: e.description || undefined,
    startDate: e.startsAt,
    endDate: e.endsAt,
    eventStatus: STATUS_LD[e.status],
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: placeLabel(e.areaName, e.cityName),
      address: {
        '@type': 'PostalAddress',
        addressLocality: e.cityName ?? 'Hyderabad',
        addressCountry: 'IN',
      },
    },
    organizer: { '@type': 'Person', name: e.hostName },
    isAccessibleForFree: e.pricePaise === 0,
    offers: {
      '@type': 'Offer',
      price: (e.pricePaise / 100).toFixed(2),
      priceCurrency: 'INR',
      availability: e.spotsLeft > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
      url: `/e/${slug}`,
    },
    image: e.cover ? [e.cover.lg] : e.coverPhoto ? [`/covers/${e.coverPhoto}.webp`] : undefined,
  };
  return JSON.stringify(doc).replace(/</g, '\\u003c');
}
