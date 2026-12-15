import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  maskTail,
  type PayoutDetailsBody,
  type PayoutDetailsView,
  type RevealedPayoutDetails,
} from '@touchgrass/shared';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { PaymentsGateway } from '../../adapters/payments/payments.port.js';
import { AuditService } from '../../common/audit/audit.service.js';
import { Sealer } from '../../common/crypto/sealed.js';
import { AppError } from '../../common/errors/app-error.js';
import { ENV } from '../../config/config.module.js';
import { type Env, payoutDetailsKeyOf } from '../../config/env.js';
import { DB, type Database, type Tx } from '../../infra/database/database.module.js';
import { hostPayoutDetails, payouts } from '../../infra/database/schema/index.js';
import { EventStore } from '../events/event-store.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppSettingsService } from '../platform/app-settings.service.js';
import { UsersService } from '../users/users.service.js';
import { detailsChangeEffect, manualStatus, vendorIdFor } from './payment.policy.js';
import { PayoutsService } from './payouts.service.js';

type DetailsRow = typeof hostPayoutDetails.$inferSelect;

/** What is sealed: the account number or UPI ID, and the PAN when Easy Split needed it. */
interface SealedPayload {
  accountNumber?: string;
  upiId?: string;
  pan?: string;
}

const context = (userId: string): string => `payout-details:${userId}`;

export function toDetailsView(row: DetailsRow): PayoutDetailsView {
  return {
    kind: row.kind,
    holderName: row.holderName,
    masked: `••••${row.last4}`,
    ifsc: row.ifsc,
    updatedAt: row.updatedAt.toISOString(),
    vendorStatus: row.vendorStatus,
  };
}

/**
 * Where a host's manual (and Easy Split) payouts go (D-236). The account number / UPI ID (and PAN) are sealed
 * with PAYOUT_DETAILS_KEY; everyone sees them masked to the last four, except a finance admin revealing them to
 * send money (audited). Changing them while a payout waits holds that payout for an admin (fraud guard).
 */
@Injectable()
export class PayoutDetailsService {
  private readonly logger = new Logger(PayoutDetailsService.name);
  private sealerInstance: Sealer | null = null;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly gateway: PaymentsGateway,
    private readonly payouts: PayoutsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly store: EventStore,
    private readonly notifications: NotificationsService,
    private readonly settings: AppSettingsService,
  ) {}

  /**
   * Built on first use, not at boot: production runs with payments off and no PAYOUT_DETAILS_KEY, and the API
   * must still start (D-236). With payments on, env validation already requires the key.
   */
  private get sealer(): Sealer {
    this.sealerInstance ??= new Sealer(payoutDetailsKeyOf(this.env));
    return this.sealerInstance;
  }

  private async row(userId: string, db: Database | Tx = this.db): Promise<DetailsRow | null> {
    const [r] = await db
      .select()
      .from(hostPayoutDetails)
      .where(eq(hostPayoutDetails.userId, userId));
    return r ?? null;
  }

  async view(userId: string): Promise<PayoutDetailsView | null> {
    const r = await this.row(userId);
    return r ? toDetailsView(r) : null;
  }

  async views(userIds: string[]): Promise<Map<string, PayoutDetailsView>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(hostPayoutDetails)
      .where(inArray(hostPayoutDetails.userId, [...new Set(userIds)]));
    return new Map(rows.map((r) => [r.userId, toDetailsView(r)]));
  }

  private open(row: DetailsRow): SealedPayload {
    return JSON.parse(this.sealer.open(row.sealed, context(row.userId))) as SealedPayload;
  }

  private revealRow(row: DetailsRow): RevealedPayoutDetails {
    const p = this.open(row);
    return {
      kind: row.kind,
      holderName: row.holderName,
      accountNumber: p.accountNumber ?? null,
      ifsc: row.ifsc,
      upiId: p.upiId ?? null,
    };
  }

  /** Full details for the bank-upload export (the caller audits the export). */
  async revealedFor(userIds: string[]): Promise<Map<string, RevealedPayoutDetails>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.db
      .select()
      .from(hostPayoutDetails)
      .where(inArray(hostPayoutDetails.userId, [...new Set(userIds)]));
    return new Map(rows.map((r) => [r.userId, this.revealRow(r)]));
  }

  /** A finance admin is about to send money: the full details, recorded in the audit log. */
  async reveal(adminId: string, userId: string): Promise<RevealedPayoutDetails> {
    return this.db.transaction(async (tx) => {
      const r = await this.row(userId, tx);
      if (!r) throw AppError.notFound('Payout details');
      await this.audit.record(
        {
          adminUserId: adminId,
          action: 'payout_details.reveal',
          targetType: 'user',
          targetId: userId,
          details: { kind: r.kind, last4: r.last4 },
        },
        tx,
      );
      return this.revealRow(r);
    });
  }

  /**
   * Saves (or replaces) the host's payout details. With Easy Split on, the host's Cashfree vendor account is
   * created or updated too (PAN and email required then). Unsent payouts: the first details release a
   * MISSING_PAYOUT_DETAILS hold; a change holds them as DETAILS_CHANGED for an admin to confirm.
   */
  async set(
    userId: string,
    body: PayoutDetailsBody,
    now: Date = new Date(),
  ): Promise<PayoutDetailsView> {
    const easySplit = (await this.payouts.newPayoutMethod()) === 'easy_split';
    if (easySplit && (!body.pan || !body.email))
      throw new AppError('VALIDATION_FAILED', 'PAN and email are needed for automatic payouts', {
        fields: [...(body.pan ? [] : ['pan']), ...(body.email ? [] : ['email'])],
      });
    const secret = body.kind === 'bank' ? body.accountNumber : body.upiId;
    const payload: SealedPayload =
      body.kind === 'bank'
        ? { accountNumber: body.accountNumber, pan: body.pan }
        : { upiId: body.upiId, pan: body.pan };
    const values = {
      kind: body.kind,
      holderName: body.holderName,
      sealed: this.sealer.seal(JSON.stringify(payload), context(userId)),
      last4: maskTail(secret).slice(-4),
      ifsc: body.kind === 'bank' ? body.ifsc : null,
      email: body.email ?? null,
    };
    const held: { id: string; eventId: string }[] = [];
    const saved = await this.db.transaction(async (tx) => {
      const before = await this.row(userId, tx);
      const [row] = await tx
        .insert(hostPayoutDetails)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: hostPayoutDetails.userId, set: values })
        .returning();
      if (!row) throw new AppError('INTERNAL', 'Payout details vanished');
      const waiting = await tx
        .select()
        .from(payouts)
        .where(
          and(
            eq(payouts.hostUserId, userId),
            ne(payouts.method, 'route'),
            inArray(payouts.status, ['scheduled', 'due', 'on_hold']),
          ),
        )
        .for('update');
      for (const p of waiting) {
        const effect = detailsChangeEffect({
          hadDetails: before !== null,
          method: p.method,
          status: p.status,
          holdReason: p.holdReason,
        });
        if (effect === 'hold') {
          await tx
            .update(payouts)
            .set({ status: 'on_hold', holdReason: 'DETAILS_CHANGED' })
            .where(eq(payouts.id, p.id));
          held.push({ id: p.id, eventId: p.eventId });
        } else if (effect === 'release')
          await tx
            .update(payouts)
            .set({
              status: p.method === 'manual' && p.dueAt ? manualStatus(p.dueAt, now) : 'scheduled',
              holdReason: null,
            })
            .where(eq(payouts.id, p.id));
      }
      return row;
    });
    for (const h of held) {
      const core = await this.store.core(h.eventId);
      await this.notifications.notify([userId], 'payout_held', {
        title: core?.title ?? '',
        payoutId: h.id,
      });
    }
    if (!easySplit) return toDetailsView(saved);
    return toDetailsView(await this.syncVendor(saved, body));
  }

  /** Creates or updates the host's Easy Split vendor; a gateway error leaves them on manual payouts. */
  private async syncVendor(row: DetailsRow, body: PayoutDetailsBody): Promise<DetailsRow> {
    const user = await this.users.findById(row.userId);
    if (!user?.phoneE164 || !body.pan || !body.email) return row;
    const vendorId = row.vendorId ?? vendorIdFor(row.userId);
    let status: 'pending' | 'active' | 'rejected' | null;
    try {
      ({ status } = await this.gateway.upsertVendor(
        {
          vendorId,
          scheduleOption: await this.settings.get('cashfree_vendor_schedule'),
          name: body.holderName,
          email: body.email,
          phoneE164: user.phoneE164,
          pan: body.pan,
          bank:
            body.kind === 'bank'
              ? { accountNumber: body.accountNumber, ifsc: body.ifsc, holderName: body.holderName }
              : undefined,
          upi: body.kind === 'upi' ? { vpa: body.upiId, holderName: body.holderName } : undefined,
        },
        row.vendorId !== null,
      ));
    } catch (err) {
      this.logger.warn(`Vendor setup failed for ${row.userId}: ${String(err)}`);
      status = null;
    }
    const [updated] = await this.db
      .update(hostPayoutDetails)
      .set({ vendorId: status === null && !row.vendorId ? null : vendorId, vendorStatus: status })
      .where(eq(hostPayoutDetails.userId, row.userId))
      .returning();
    return updated ?? row;
  }

  /** `VENDOR_STATUS_UPDATE` webhooks (Easy Split). */
  async onVendorStatus(
    vendorId: string,
    status: 'pending' | 'active' | 'rejected',
  ): Promise<boolean> {
    const res = await this.db
      .update(hostPayoutDetails)
      .set({ vendorStatus: status })
      .where(eq(hostPayoutDetails.vendorId, vendorId))
      .returning({ userId: hostPayoutDetails.userId });
    return res.length > 0;
  }

  async vendorsNeedingAction(): Promise<number> {
    const rows = await this.db
      .select({ userId: hostPayoutDetails.userId })
      .from(hostPayoutDetails)
      .where(eq(hostPayoutDetails.vendorStatus, 'rejected'));
    return rows.length;
  }

  async userForVendor(vendorId: string): Promise<string | null> {
    const [r] = await this.db
      .select({ userId: hostPayoutDetails.userId })
      .from(hostPayoutDetails)
      .where(eq(hostPayoutDetails.vendorId, vendorId));
    return r?.userId ?? null;
  }

  async vendorOf(userId: string): Promise<{ vendorId: string | null; status: string | null }> {
    const r = await this.row(userId);
    return { vendorId: r?.vendorId ?? null, status: r?.vendorStatus ?? null };
  }

  /** Account data: masked only (the export never carries the account number). */
  async exportFor(userId: string): Promise<Record<string, unknown>> {
    return { payoutDetails: await this.view(userId) };
  }

  async eraseFor(userId: string, tx: Tx): Promise<void> {
    await tx.delete(hostPayoutDetails).where(eq(hostPayoutDetails.userId, userId));
  }
}
