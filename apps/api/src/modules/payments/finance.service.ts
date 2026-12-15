import { Inject, Injectable } from '@nestjs/common';
import {
  feeBreakdown,
  type FinanceEventDetail,
  type FinanceHostDetail,
  type FinancePayoutRow,
  type FinanceStep,
  type FinanceSummary,
  type HostEarnings,
  type HostPlanEarnings,
  maskTail,
  type PersonCard,
} from '@touchgrass/shared';
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { AuditService } from '../../common/audit/audit.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { DB, type Database } from '../../infra/database/database.module.js';
import { payments, paymentSplits, payouts, refunds } from '../../infra/database/schema/index.js';
import { EventSearchService } from '../events/event-search.service.js';
import { EventStore } from '../events/event-store.service.js';
import { AppSettingsService } from '../platform/app-settings.service.js';
import { PeopleService } from '../profiles/people.service.js';
import { CheckInSignals } from './check-in-signals.js';
import { ManualPayoutsService } from './manual-payouts.service.js';
import {
  bankUploadCsv,
  csvLines,
  payoutDueAt,
  payoutUrgency,
  rupeesText,
} from './payment.policy.js';
import { PayoutDetailsService } from './payout-details.service.js';
import { PayoutsService } from './payouts.service.js';
import { TICKET_KINDS } from './payments.service.js';

type PayoutRow = typeof payouts.$inferSelect;
const SOLD = ['captured', 'partially_refunded', 'refunded'] as const;
const OPEN = ['scheduled', 'due', 'settling', 'on_hold', 'processing'] as const;
const IST_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** An IST calendar date's first instant (`2026-12-15` → 2026-12-14T18:30Z). */
export function istDate(date: string): Date {
  return new Date(new Date(`${date}T00:00:00.000Z`).getTime() - IST_MS);
}

const unknownCard = (id: string): PersonCard => ({
  id,
  displayName: '—',
  photo: null,
  verified: false,
  mutualFriendCount: 0,
});

interface EventSales {
  ticketsSold: number;
  cancelled: number;
  refundedPaise: number;
  grossPaise: number;
}

/**
 * Money in and money out (D-236): the admin finance console (period summary, the payouts to send with the host's
 * details, per-plan and per-host views, bank-upload and ledger CSVs) and the host's own earnings dashboard.
 * Payments has no city content, so curator city scope does not apply (D-229).
 */
@Injectable()
export class FinanceService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly payouts: PayoutsService,
    private readonly manual: ManualPayoutsService,
    private readonly details: PayoutDetailsService,
    private readonly store: EventStore,
    private readonly search: EventSearchService,
    private readonly people: PeopleService,
    private readonly settings: AppSettingsService,
    private readonly checkIns: CheckInSignals,
    private readonly audit: AuditService,
  ) {}

  // ---------- shared pieces ----------

  private async sales(eventIds: string[]): Promise<Map<string, EventSales>> {
    if (eventIds.length === 0) return new Map();
    const rows = await this.db
      .select({
        eventId: payments.eventId,
        sold: sql<number>`count(*)::int`,
        cancelled: sql<number>`count(*) FILTER (WHERE ${payments.status} = 'refunded')::int`,
        refunded: sql<number>`coalesce(sum(${payments.refundedPaise}), 0)::int`,
        gross: sql<number>`coalesce(sum(${payments.amountPaise}), 0)::int`,
      })
      .from(payments)
      .where(
        and(
          inArray(payments.eventId, eventIds),
          inArray(payments.kind, [...TICKET_KINDS]),
          inArray(payments.status, [...SOLD]),
        ),
      )
      .groupBy(payments.eventId);
    return new Map(
      rows.map((r) => [
        r.eventId,
        {
          ticketsSold: r.sold,
          cancelled: r.cancelled,
          refundedPaise: r.refunded,
          grossPaise: r.gross,
        },
      ]),
    );
  }

  private async rows(
    adminId: string,
    list: PayoutRow[],
    now: Date = new Date(),
  ): Promise<FinancePayoutRow[]> {
    const eventIds = [...new Set(list.map((p) => p.eventId))];
    const hostIds = [...new Set(list.map((p) => p.hostUserId))];
    const [cores, cards, sales, details, splits] = await Promise.all([
      this.store.coresByIds(eventIds),
      this.people.cards(adminId, hostIds, { includeSelf: true }),
      this.sales(eventIds),
      this.details.views(hostIds),
      eventIds.length
        ? this.db.select().from(paymentSplits).where(inArray(paymentSplits.eventId, eventIds))
        : Promise.resolve([]),
    ]);
    const core = new Map(cores.map((c) => [c.id, c]));
    return list.map((p) => {
      const c = core.get(p.eventId);
      const s = sales.get(p.eventId);
      return {
        id: p.id,
        eventId: p.eventId,
        eventTitle: c?.title ?? '',
        eventStartsAt: (c?.startsAt ?? p.createdAt).toISOString(),
        host: cards.get(p.hostUserId) ?? unknownCard(p.hostUserId),
        method: p.method,
        status: p.status,
        holdReason: p.holdReason,
        holdNote: p.holdNote,
        ticketsSold: s?.ticketsSold ?? p.paidSeats,
        cancelled: s?.cancelled ?? 0,
        grossPaise: p.grossPaise,
        refundsPaise: p.refundsPaise,
        feeAndGstPaise: p.platformFeePaise + p.gstPaise,
        carryOverPaise: p.carryOverPaise,
        netPaise: p.netPaise,
        autoPaise: p.method === 'easy_split' ? p.netPaise - p.manualPaise : 0,
        manualPaise:
          p.method === 'easy_split' ? p.manualPaise : p.method === 'manual' ? p.netPaise : 0,
        releasedAt: p.releasedAt?.toISOString() ?? null,
        dueAt: p.dueAt?.toISOString() ?? null,
        urgency: payoutUrgency(p.status, p.dueAt, now),
        details: details.get(p.hostUserId) ?? null,
        paidAt: p.paidAt?.toISOString() ?? null,
        paidReference: p.paidReference,
        fallbackReason: p.fallbackReason,
        settlementId: p.settlementId,
        splits: splits
          .filter((x) => x.eventId === p.eventId)
          .map((x) => ({
            orderId: x.providerOrderId,
            amountPaise: x.amountPaise,
            status: x.status,
            debitedPaise: x.debitedPaise,
          })),
      };
    });
  }

  // ---------- admin console ----------

  async summary(from: string, to: string, now: Date = new Date()): Promise<FinanceSummary> {
    const start = istDate(from);
    const end = new Date(istDate(to).getTime() + DAY_MS);
    const [sold, refunded, owed, paidOut, badge] = await Promise.all([
      this.db
        .select({
          amount: payments.amountPaise,
          refunded: payments.refundedPaise,
          feeBps: payments.feeBps,
          eventId: payments.eventId,
          kind: payments.kind,
        })
        .from(payments)
        .where(
          and(
            inArray(payments.status, [...SOLD]),
            gte(payments.capturedAt, start),
            lt(payments.capturedAt, end),
          ),
        ),
      this.db
        .select({
          n: sql<number>`count(DISTINCT ${refunds.paymentId})::int`,
          amount: sql<number>`coalesce(sum(${refunds.amountPaise}), 0)::int`,
        })
        .from(refunds)
        .where(
          and(
            eq(refunds.status, 'processed'),
            gte(refunds.processedAt, start),
            lt(refunds.processedAt, end),
          ),
        ),
      this.db
        .select({ n: sql<number>`coalesce(sum(${payouts.netPaise}), 0)::int` })
        .from(payouts)
        .where(inArray(payouts.status, [...OPEN, 'pending', 'failed'])),
      this.db
        .select({ n: sql<number>`coalesce(sum(${payouts.netPaise}), 0)::int` })
        .from(payouts)
        .where(
          and(eq(payouts.status, 'paid'), gte(payouts.paidAt, start), lt(payouts.paidAt, end)),
        ),
      this.manual.badge(now),
    ]);
    let received = 0;
    let fee = 0;
    let gst = 0;
    let tickets = 0;
    const plans = new Set<string>();
    for (const p of sold) {
      received += p.amount;
      // The platform keeps its fee (and the GST on it) on money that was not refunded.
      const b = feeBreakdown(Math.max(0, p.amount - p.refunded), p.feeBps);
      fee += b.platformFeePaise;
      gst += b.gstPaise;
      if ((TICKET_KINDS as readonly string[]).includes(p.kind)) {
        tickets += 1;
        plans.add(p.eventId);
      }
    }
    const refundedPaise = refunded[0]?.amount ?? 0;
    return {
      from,
      to,
      receivedPaise: received,
      refundedPaise,
      netReceivedPaise: received - refundedPaise,
      platformFeePaise: fee,
      gstPaise: gst,
      owedToHostsPaise: owed[0]?.n ?? 0,
      paidToHostsPaise: paidOut[0]?.n ?? 0,
      paidPlans: plans.size,
      ticketsSold: tickets,
      cancellations: refunded[0]?.n ?? 0,
      cancelledPaise: refundedPaise,
      dueCount: badge.dueCount,
      overdueCount: badge.overdueCount,
    };
  }

  /** Every unsent manual / Easy Split payout (to pay, coming up, held), due first. */
  async open(adminId: string, now: Date = new Date()): Promise<FinancePayoutRow[]> {
    const list = await this.db
      .select()
      .from(payouts)
      .where(and(ne(payouts.method, 'route'), inArray(payouts.status, [...OPEN])))
      .orderBy(asc(payouts.dueAt), asc(payouts.id))
      .limit(500);
    return this.rows(adminId, list, now);
  }

  /** Due manual payouts as a bank bulk-upload sheet (full account details: audited). */
  async dueCsv(adminId: string, now: Date = new Date()): Promise<string> {
    const list = await this.db
      .select()
      .from(payouts)
      .where(and(inArray(payouts.method, ['manual', 'easy_split']), eq(payouts.status, 'due')))
      .orderBy(asc(payouts.dueAt), asc(payouts.id));
    const full = await this.details.revealedFor(list.map((p) => p.hostUserId));
    const cores = new Map(
      (await this.store.coresByIds(list.map((p) => p.eventId))).map((c) => [c.id, c.title]),
    );
    const rows = list.flatMap((p) => {
      const d = full.get(p.hostUserId);
      // Only what an admin sends by hand: all of a manual payout, the manual part of an Easy Split one.
      const amount = p.method === 'manual' ? p.netPaise : p.manualPaise;
      if (!d || amount <= 0) return [];
      return [
        {
          payoutId: p.id,
          beneficiaryName: d.holderName,
          kind: d.kind,
          accountNumber: d.accountNumber,
          ifsc: d.ifsc,
          upiId: d.upiId,
          amountPaise: amount,
          planTitle: cores.get(p.eventId) ?? '',
        },
      ];
    });
    await this.audit.record({
      adminUserId: adminId,
      action: 'payouts.export_due',
      targetType: 'payout',
      targetId: null,
      details: { count: rows.length, at: now.toISOString() },
    });
    return bankUploadCsv(rows);
  }

  /** Every money movement in the period for accounting: ticket payments, refunds, payouts sent. */
  async ledgerCsv(from: string, to: string): Promise<string> {
    const start = istDate(from);
    const end = new Date(istDate(to).getTime() + DAY_MS);
    const [paid, back, out] = await Promise.all([
      this.db
        .select()
        .from(payments)
        .where(
          and(
            inArray(payments.status, [...SOLD]),
            gte(payments.capturedAt, start),
            lt(payments.capturedAt, end),
          ),
        )
        .orderBy(asc(payments.capturedAt)),
      this.db
        .select({ r: refunds, eventId: payments.eventId })
        .from(refunds)
        .innerJoin(payments, eq(payments.id, refunds.paymentId))
        .where(
          and(
            eq(refunds.status, 'processed'),
            gte(refunds.processedAt, start),
            lt(refunds.processedAt, end),
          ),
        )
        .orderBy(asc(refunds.processedAt)),
      this.db
        .select()
        .from(payouts)
        .where(and(eq(payouts.status, 'paid'), gte(payouts.paidAt, start), lt(payouts.paidAt, end)))
        .orderBy(asc(payouts.paidAt)),
    ]);
    const titles = new Map(
      (
        await this.store.coresByIds([
          ...new Set([
            ...paid.map((p) => p.eventId),
            ...back.map((b) => b.eventId),
            ...out.map((o) => o.eventId),
          ]),
        ])
      ).map((c) => [c.id, c.title]),
    );
    type Line = [Date, (string | number | null)[]];
    const lines: Line[] = [
      ...paid.map((p): Line => {
        const b = feeBreakdown(p.amountPaise, p.feeBps);
        return [
          p.capturedAt ?? p.createdAt,
          [
            'payment',
            titles.get(p.eventId) ?? '',
            p.receiptNumber ?? p.id,
            rupeesText(p.amountPaise),
            rupeesText(b.platformFeePaise),
            rupeesText(b.gstPaise),
            rupeesText(b.hostNetPaise),
            p.method,
          ],
        ];
      }),
      ...back.map(({ r, eventId }): Line => [
        r.processedAt ?? r.createdAt,
        [
          'refund',
          titles.get(eventId) ?? '',
          r.id,
          `-${rupeesText(r.amountPaise)}`,
          null,
          null,
          null,
          r.reason,
        ],
      ]),
      ...out.map((o): Line => [
        o.paidAt ?? o.updatedAt,
        [
          'payout',
          titles.get(o.eventId) ?? '',
          o.paidReference ?? o.id,
          `-${rupeesText(o.netPaise)}`,
          rupeesText(o.platformFeePaise),
          rupeesText(o.gstPaise),
          rupeesText(o.netPaise),
          o.method,
        ],
      ]),
    ].sort((a, b) => a[0].getTime() - b[0].getTime());
    return csvLines(
      [
        'Date (IST)',
        'Type',
        'Plan',
        'Reference',
        'Amount (INR)',
        'Platform fee',
        'GST on fee',
        'Host share',
        'Method / reason',
      ],
      lines.map(([at, cells]) => [
        new Date(at.getTime() + IST_MS).toISOString().slice(0, 19).replace('T', ' '),
        ...cells,
      ]),
    );
  }

  async eventDetail(
    adminId: string,
    eventId: string,
    now: Date = new Date(),
  ): Promise<FinanceEventDetail> {
    const core = await this.store.core(eventId);
    if (!core) throw AppError.notFound('Plan');
    const [pays, checked, [payout], hosts] = await Promise.all([
      this.db
        .select()
        .from(payments)
        .where(and(eq(payments.eventId, eventId), inArray(payments.status, [...SOLD])))
        .orderBy(asc(payments.capturedAt)),
      this.checkIns.checkIns(eventId),
      this.db.select().from(payouts).where(eq(payouts.eventId, eventId)),
      this.store.hosts(eventId),
    ]);
    const hostId =
      payout?.hostUserId ?? hosts.find((h) => h.role === 'host')?.userId ?? core.creatorUserId;
    const refundRows = pays.length
      ? await this.db
          .select()
          .from(refunds)
          .where(
            inArray(
              refunds.paymentId,
              pays.map((p) => p.id),
            ),
          )
      : [];
    const cards = await this.people.cards(
      adminId,
      [...pays.flatMap((p) => (p.userId ? [p.userId] : [])), ...(hostId ? [hostId] : [])],
      { includeSelf: true },
    );
    const firstName = (id: string | null): string =>
      ((id ? cards.get(id)?.displayName : undefined) ?? '—').split(' ')[0] ?? '—';
    let steps: FinanceStep[];
    if (payout) {
      const frozenNet = (payout.maxNetPaise ?? payout.netPaise) - payout.withheldPaise;
      const noShows =
        payout.grossPaise -
        payout.refundsPaise -
        payout.platformFeePaise -
        payout.gstPaise -
        frozenNet;
      const adjustment = payout.netPaise + payout.carryOverPaise - frozenNet;
      steps = [
        { key: 'gross', amountPaise: payout.grossPaise },
        { key: 'refunds', amountPaise: -payout.refundsPaise },
        { key: 'withheld', amountPaise: -noShows },
        { key: 'fee', amountPaise: -payout.platformFeePaise },
        { key: 'gst', amountPaise: -payout.gstPaise },
        ...(adjustment !== 0 ? [{ key: 'adjustment', amountPaise: adjustment }] : []),
        ...(payout.carryOverPaise > 0
          ? [{ key: 'carryOver', amountPaise: -payout.carryOverPaise }]
          : []),
        { key: 'net', amountPaise: payout.netPaise },
      ];
    } else {
      const l = await this.payouts.escrowFor(eventId);
      steps = [
        { key: 'gross', amountPaise: l.gross },
        { key: 'refunds', amountPaise: -l.refunds },
        { key: 'withheld', amountPaise: -(l.gross - l.refunds - l.fee - l.gst - l.net) },
        { key: 'fee', amountPaise: -l.fee },
        { key: 'gst', amountPaise: -l.gst },
        { key: 'net', amountPaise: l.net },
      ];
    }
    const audit = payout ? await this.audit.forTargets('payout', [payout.id]) : [];
    const [row] = payout ? await this.rows(adminId, [payout], now) : [];
    return {
      eventId,
      title: core.title,
      startsAt: core.startsAt.toISOString(),
      endsAt: core.endsAt.toISOString(),
      eventStatus: core.status,
      host: (hostId ? cards.get(hostId) : undefined) ?? unknownCard(hostId),
      payments: pays.map((p) => {
        const mine = refundRows.filter((r) => r.paymentId === p.id);
        return {
          id: p.id,
          buyerFirstName: firstName(p.userId),
          kind: p.kind,
          amountPaise: p.amountPaise,
          status: p.status,
          method: p.method,
          refundedPaise: p.refundedPaise,
          refundReasons: [...new Set(mine.map((r) => r.reason))],
          checkedIn: p.holderUserId !== null && checked.has(p.holderUserId),
          capturedAt: p.capturedAt?.toISOString() ?? null,
        };
      }),
      cancellations: pays.filter((p) => p.status === 'refunded').length,
      steps,
      payout: row ?? null,
      audit: audit.map((a) => ({
        action: a.action,
        adminName: a.adminName,
        note: typeof a.details.note === 'string' && a.details.note ? a.details.note : null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async hostDetail(
    adminId: string,
    hostId: string,
    now: Date = new Date(),
  ): Promise<FinanceHostDetail> {
    const list = await this.db
      .select()
      .from(payouts)
      .where(eq(payouts.hostUserId, hostId))
      .orderBy(desc(payouts.createdAt), desc(payouts.id))
      .limit(200);
    const cards = await this.people.cards(adminId, [hostId], { includeSelf: true });
    const paid = list.filter((p) => p.status === 'paid');
    return {
      host: cards.get(hostId) ?? unknownCard(hostId),
      details: await this.details.view(hostId),
      totals: {
        earnedPaise: list.reduce((n, p) => n + p.netPaise + p.carryOverPaise, 0),
        paidPaise: paid.reduce((n, p) => n + p.netPaise, 0),
        pendingPaise: list.filter((p) => p.status !== 'paid').reduce((n, p) => n + p.netPaise, 0),
        owedBackPaise: await this.payouts.owedBack(hostId),
      },
      payouts: await this.rows(adminId, list, now),
    };
  }

  // ---------- host dashboard ----------

  async hostEarnings(hostId: string): Promise<HostEarnings> {
    const eventIds = await this.search.paidHostedBy(hostId);
    const [cores, sales, list, method, dueHours, delayHours, details, owedBack] = await Promise.all(
      [
        this.store.coresByIds(eventIds),
        this.sales(eventIds),
        eventIds.length
          ? this.db.select().from(payouts).where(inArray(payouts.eventId, eventIds))
          : Promise.resolve([]),
        this.payouts.newPayoutMethod(),
        this.settings.get('payout_due_hours'),
        this.settings.get('payout_delay_hours'),
        this.details.view(hostId),
        this.payouts.owedBack(hostId),
      ],
    );
    const splits = eventIds.length
      ? await this.db
          .select({ eventId: paymentSplits.eventId, status: paymentSplits.status })
          .from(paymentSplits)
          .where(inArray(paymentSplits.eventId, eventIds))
      : [];
    const byEvent = new Map(list.map((p) => [p.eventId, p]));
    const core = new Map(cores.map((c) => [c.id, c]));
    const plans: HostPlanEarnings[] = [];
    for (const eventId of eventIds) {
      const c = core.get(eventId);
      if (!c) continue;
      const s = sales.get(eventId) ?? {
        ticketsSold: 0,
        cancelled: 0,
        refundedPaise: 0,
        grossPaise: 0,
      };
      const p = byEvent.get(eventId);
      // Before the payout is frozen the numbers are a live estimate from the escrow ledger.
      const l = p ? null : await this.payouts.escrowFor(eventId);
      plans.push({
        eventId,
        title: c.title,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        eventStatus: c.status,
        ticketsSold: s.ticketsSold,
        cancelled: s.cancelled,
        refundedPaise: s.refundedPaise,
        grossPaise: p?.grossPaise ?? s.grossPaise,
        feePaise: p?.platformFeePaise ?? l?.fee ?? 0,
        gstPaise: p?.gstPaise ?? l?.gst ?? 0,
        netPaise: p?.netPaise ?? l?.net ?? 0,
        splitSeats: splits.filter(
          (x) => x.eventId === eventId && ['split', 'released'].includes(x.status),
        ).length,
        expectedPayoutAt: (p?.dueAt ?? payoutDueAt(c.endsAt, dueHours, delayHours)).toISOString(),
        payout: p
          ? {
              id: p.id,
              method: p.method,
              status: p.status,
              holdReason: p.holdReason,
              dueAt: p.dueAt?.toISOString() ?? null,
              paidAt: p.paidAt?.toISOString() ?? null,
              referenceMasked: p.paidReference ? maskTail(p.paidReference) : null,
              releasedAt: p.releasedAt?.toISOString() ?? null,
              carryOverPaise: p.carryOverPaise,
              netPaise: p.netPaise,
            }
          : null,
      });
    }
    const paidOut = plans.reduce((n, p) => n + (p.payout?.status === 'paid' ? p.netPaise : 0), 0);
    const pending = plans.reduce(
      (n, p) => n + (p.payout?.status === 'paid' || p.eventStatus === 'cancelled' ? 0 : p.netPaise),
      0,
    );
    return {
      payoutMethod: method,
      needsVendorKyc: method === 'easy_split',
      totals: {
        earnedPaise: paidOut + pending,
        paidOutPaise: paidOut,
        pendingPaise: pending,
        owedBackPaise: owedBack,
      },
      details,
      plans,
    };
  }
}
