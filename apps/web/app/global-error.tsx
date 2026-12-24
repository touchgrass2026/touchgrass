'use client';

import * as Sentry from '@sentry/nextjs';
import { resources } from '@touchgrass/shared';
import { useEffect } from 'react';
import { THEME_CSS } from '../lib/theme';
import './globals.css';

/** Last-resort page when the root layout itself fails; reports the error (D-241). */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = resources.en;
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: THEME_CSS }} />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-text antialiased">
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-5 px-4">
          <h1 className="text-[2rem] leading-[1.1] font-bold tracking-[-0.02em]">
            {t.errors.INTERNAL}
          </h1>
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-12 items-center rounded-control bg-primary px-6 font-semibold text-on-primary"
          >
            {t.common.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
