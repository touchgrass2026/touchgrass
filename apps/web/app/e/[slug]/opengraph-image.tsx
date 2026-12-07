import { strings } from '../../../lib/i18n';
import { asJpeg, coverBytes, OG_SIZE, ogCard } from '../../../lib/og-card';
import { fill, formatWhen, publicEvent } from '../../../lib/public-api';

export const size = OG_SIZE;
export const contentType = 'image/jpeg';
export const alt = 'TouchGrass plan';

/**
 * The plan's share card (D-233): its cover (or stock photo; none for mystery plans) under a scrim, the title,
 * the date and the area; the teaser for invite-only ones. Never the exact spot.
 */
export default async function PlanOgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = await publicEvent(slug);
  const t = strings('en').share;
  if (!e) return ogCard(t.notFoundTitle, t.notFoundBody);
  if (e.access === 'teaser')
    return ogCard(fill(t.privateTitle, { name: e.hostName }), formatWhen(e.startsAt, 'en'));
  const area = e.areaName ?? 'Hyderabad';
  const photo = e.mystery ? null : await coverBytes(e);
  return asJpeg(
    await ogCard(
      e.title,
      `${formatWhen(e.startsAt, 'en')} · ${e.mystery ? fill(t.mysteryArea, { area }) : area}`,
      { photo },
    ),
  );
}
