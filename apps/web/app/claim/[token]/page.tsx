import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { AppLinks } from '../../../components/AppLinks';
import { displayTitle, MetaRows, PublicShell } from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { APP_SCHEME, fill, formatWhen, plusOnePreview } from '../../../lib/public-api';

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export const metadata: Metadata = { robots: { index: false } };

/** Guest +1 claim landing (F-EVT-07): the friend installs the app and signs up with this link. */
export default async function ClaimPage({ params, searchParams }: Props) {
  const [{ token }, { lang }] = await Promise.all([params, searchParams]);
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language).share;
  const preview = await plusOnePreview(token);
  return (
    <PublicShell lang={language}>
      {preview ? (
        <section className="flex flex-col gap-6">
          <h1 className={displayTitle}>{fill(t.claimTitle, { name: preview.inviterName })}</h1>
          {preview.event.access === 'full' ? (
            <>
              <p className="text-lg text-muted">
                {fill(t.claimBody, { title: preview.event.title })}
              </p>
              <MetaRows
                rows={[{ label: t.when, value: formatWhen(preview.event.startsAt, language) }]}
              />
            </>
          ) : null}
          <AppLinks deepLink={`${APP_SCHEME}claim/${token}`} t={t} />
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <h1 className={displayTitle}>{t.claimGone}</h1>
        </section>
      )}
    </PublicShell>
  );
}
