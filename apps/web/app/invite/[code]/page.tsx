import { BRAND, InviteCodeInput } from '@touchgrass/shared';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { AppLinks } from '../../../components/AppLinks';
import { PublicShell } from '../../../components/public/PublicShell';
import { resolveLanguage, strings } from '../../../lib/i18n';
import { APP_SCHEME } from '../../../lib/public-api';

interface Props {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export function generateMetadata(): Metadata {
  const t = strings('en').share;
  return {
    title: `${t.inviteTitle} · ${BRAND.name}`,
    description: t.inviteBody,
    // Codes are personal: keep them out of search results.
    robots: { index: false, follow: false },
  };
}

/**
 * Invite link shared from the app (F-GRW-01, D-239): shows the code and where to get the app. With the app
 * installed, iOS/Android open it directly and the code is filled in for sign-up.
 */
export default async function InvitePage({ params, searchParams }: Props) {
  const [{ code }, { lang }] = await Promise.all([params, searchParams]);
  const parsed = InviteCodeInput.safeParse(decodeURIComponent(code));
  if (!parsed.success) notFound();
  const language = resolveLanguage(lang, (await headers()).get('accept-language'));
  const t = strings(language);
  return (
    <PublicShell lang={language}>
      <article className="flex flex-col gap-4">
        <h1 className="font-display text-[2.125rem] leading-[1.05] font-bold tracking-[-0.02em] sm:text-[2.75rem]">
          {t.share.inviteTitle}
        </h1>
        <p className="leading-relaxed">{t.share.inviteBody}</p>
        <p className="flex flex-col gap-1">
          <span className="text-muted text-sm">{t.share.inviteCodeLabel}</span>
          <span
            className="font-display text-3xl font-bold tracking-[0.08em]"
            data-testid="invite-code"
          >
            {parsed.data}
          </span>
        </p>
      </article>
      <AppLinks deepLink={`${APP_SCHEME}invite/${parsed.data}`} t={t.share} />
    </PublicShell>
  );
}
