import { resources } from '@touchgrass/shared';
import Link from 'next/link';

export default function NotFound() {
  const t = resources.en;
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-5 px-4">
      <h1 className="font-display text-[2rem] leading-[1.1] font-bold tracking-[-0.02em]">
        {t.errors.NOT_FOUND}
      </h1>
      <Link
        href="/"
        className="inline-flex min-h-12 items-center rounded-control bg-primary px-6 font-semibold text-on-primary"
      >
        {t.brand.name}
      </Link>
    </main>
  );
}
