import { resources } from '@touchgrass/shared';

/**
 * Shared admin form styling, so every section reads the same (44 px targets, visible input borders). D-234: the
 * lime `primaryButton` is the page's one main action (save, create); filters submit with the ink
 * `filterButton`; everything else is the quiet `secondaryButton`. Labels are small and semibold.
 */
export const inputClass =
  'min-h-11 rounded-control border border-input bg-surface px-3 text-[0.9375rem] text-text';
export const primaryButton =
  'inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-5 text-sm font-semibold text-on-primary';
export const filterButton =
  'inline-flex min-h-11 items-center justify-center rounded-control bg-selected px-5 text-sm font-semibold text-on-selected';
export const secondaryButton =
  'inline-flex min-h-11 items-center justify-center rounded-control border border-hairline bg-surface-raised px-4 text-sm font-semibold text-text hover:bg-surface-high';
export const labelClass = 'flex flex-col gap-1.5 text-sm font-semibold';

export function NoAccess() {
  return (
    <p role="alert" className="rounded-card border border-hairline bg-surface p-5">
      {resources.en.admin.console.noAccess}
    </p>
  );
}

export const istDateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});
