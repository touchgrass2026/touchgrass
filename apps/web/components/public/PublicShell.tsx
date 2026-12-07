import { BRAND, categoryHues, type CategoryHue } from '@touchgrass/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The frame every public page shares (D-234): the ink wordmark at the top, one calm column (16 px gutters on a
 * phone), 24 px between sections. `home` null keeps the wordmark plain text (checkout and the door list don't
 * send people away mid-task).
 */
export function PublicShell({
  lang,
  children,
  home = '/',
  wide = false,
}: {
  lang: string;
  children: ReactNode;
  home?: string | null;
  wide?: boolean;
}) {
  return (
    <main
      lang={lang}
      className={`mx-auto flex min-h-dvh w-full ${wide ? 'max-w-2xl' : 'max-w-xl'} flex-col gap-6 px-4 pt-5 pb-12 sm:pt-8`}
    >
      {home === null ? (
        <span className={WORDMARK}>{BRAND.name}</span>
      ) : (
        <Link href={home} className={`${WORDMARK} self-start`}>
          {BRAND.name}
        </Link>
      )}
      {children}
    </main>
  );
}

const WORDMARK = 'font-display text-lg font-bold tracking-[-0.01em] text-text';

/** Display heading for pages without a cover: Inter Tight, tight tracking, the page's one big line. */
export const displayTitle =
  'font-display text-[2rem] leading-[1.08] font-bold tracking-[-0.02em] sm:text-[2.5rem]';

/**
 * A plan's (or crew's) cover as the page's hero (D-234): the photo full-bleed in a 16 px frame with a scrim
 * from clear to near-black over its lower part, and the title block on the scrim in white. The block sits in
 * normal flow at the bottom, so at 200 % text the hero grows instead of clipping. Without a photo it is the
 * category's dark art gradient (slate by default), the same typographic cover as the app.
 */
export function CoverHero({
  src,
  hue = categoryHues.slate,
  children,
  imgTestId,
}: {
  src: string | null;
  hue?: CategoryHue;
  children: ReactNode;
  imgTestId?: string;
}) {
  return (
    <header
      className={`relative isolate flex flex-col justify-end overflow-hidden rounded-card ${
        src ? 'min-h-[26rem] sm:min-h-[28rem]' : 'min-h-[16rem]'
      }`}
      style={{
        background: `linear-gradient(160deg, ${hue.art[0]} 0%, ${hue.art[1]} 55%, ${hue.art[2]} 100%)`,
      }}
    >
      {src ? (
        // Signed, expiring media URLs cannot go through the Next image optimiser's static allow-list; plans and
        // crews without their own cover show their category's stock photo from /covers (D-231, D-232).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover"
          data-testid={imgTestId}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-10 h-[70%] bg-linear-to-b from-transparent via-black/45 to-black/85"
      />
      <div className="flex flex-col gap-2 p-5 pt-24 text-white sm:p-6 sm:pt-28">{children}</div>
    </header>
  );
}

/** A small tag on the photo (curated, women only): the dark media chip, white text. */
export function MediaTag({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p
      className="self-start rounded-chip border border-white/20 bg-black/65 px-2.5 py-1 text-[13px] font-semibold text-white"
      data-testid={testId}
    >
      {children}
    </p>
  );
}

/** Calm meta rows (when, where): muted label, ink value, hairlines between, one card. */
export function MetaRows({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="flex flex-col divide-y divide-hairline rounded-card border border-hairline bg-surface">
      {rows.map((r) => (
        <div key={r.label} className="flex gap-4 px-4 py-3">
          <dt className="w-16 shrink-0 pt-0.5 text-sm text-muted">{r.label}</dt>
          <dd className="min-w-0 flex-1">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Small neutral facts in one row ("4 going", "Free"). */
export function FactChips({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2 text-sm font-semibold">
      {items.map((i) => (
        <li key={i} className="rounded-chip border border-hairline bg-surface-raised px-3 py-1.5">
          {i}
        </li>
      ))}
    </ul>
  );
}

/** A status line in its own quiet card (cancelled, ended, hold expired). */
export const statusCard =
  'rounded-card border border-hairline bg-surface-raised px-4 py-3 font-semibold text-text';
