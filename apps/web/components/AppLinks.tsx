import type { Translation } from '@touchgrass/shared';

/**
 * "Open in app" (custom scheme fallback for when universal links are not intercepted) plus store links. The
 * one lime action on the page (D-234); the stores are quiet outlined buttons under a muted line.
 */
export function AppLinks({ deepLink, t }: { deepLink: string; t: Translation['share'] }) {
  const playUrl = process.env.NEXT_PUBLIC_PLAY_STORE_URL;
  const appStoreUrl = process.env.NEXT_PUBLIC_APP_STORE_URL;
  const store =
    'inline-flex min-h-11 items-center justify-center rounded-control border border-hairline bg-surface-raised px-4 text-sm font-semibold text-text';
  return (
    <div className="flex flex-col gap-3">
      <a
        href={deepLink}
        className="inline-flex min-h-12 items-center justify-center rounded-control bg-primary px-6 py-3 text-center font-semibold text-on-primary"
      >
        {t.openInApp}
      </a>
      <p className="text-center text-sm text-muted">{t.getApp}</p>
      {playUrl || appStoreUrl ? (
        <div className="grid grid-cols-2 gap-3">
          {playUrl ? (
            <a href={playUrl} className={store}>
              Google Play
            </a>
          ) : null}
          {appStoreUrl ? (
            <a href={appStoreUrl} className={store}>
              App Store
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
