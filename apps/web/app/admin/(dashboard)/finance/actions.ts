'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { guarded } from '../../../../lib/admin-action';
import { adminApi } from '../../../../lib/admin-session';

const Paid = z.object({
  id: z.uuid(),
  key: z.string().min(8).max(64).optional(),
  reference: z.string().trim().min(6).max(40),
  paidOn: z.iso.date(),
  note: z.string().trim().max(500).default(''),
});
const Hold = z.object({ id: z.uuid(), note: z.string().trim().min(3).max(500) });
const Release = z.object({ id: z.uuid(), note: z.string().trim().min(3).max(500) });

const post = async (path: string, body: unknown, key?: string): Promise<void> => {
  await adminApi(
    path,
    z.undefined(),
    {
      method: 'POST',
      body: JSON.stringify(body),
      headers: key ? { 'idempotency-key': key } : undefined,
    },
    '/admin/finance',
  );
  revalidatePath('/admin/finance');
};

/** The transfer went out: record its UTR (D-236). The form's key makes a double submit harmless. */
export async function markPaidAction(form: FormData): Promise<void> {
  await guarded(async () => {
    const { id, key, reference, paidOn, note } = Paid.parse(Object.fromEntries(form));
    await post(
      `/v1/admin/finance/payouts/${id}/mark-paid`,
      { reference, paidOn, note },
      key ?? randomUUID(),
    );
  });
}

export async function holdAction(form: FormData): Promise<void> {
  await guarded(async () => {
    const { id, note } = Hold.parse(Object.fromEntries(form));
    await post(`/v1/admin/finance/payouts/${id}/hold`, { note });
  });
}

export async function releaseAction(form: FormData): Promise<void> {
  await guarded(async () => {
    const { id, note } = Release.parse(Object.fromEntries(form));
    await post(`/v1/admin/payouts/${id}/release`, { note });
  });
}
