import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { OutboxRelay } from '../infra/outbox/outbox.relay.js';
import { REDIS } from '../infra/redis/redis.module.js';
import { AccountService } from '../modules/account/account.service.js';
import { OtpService } from '../modules/auth/otp.service.js';
import { AtEventService } from '../modules/at-event/at-event.service.js';
import { ChatPollsService } from '../modules/chat/chat-polls.service.js';
import { ChatService } from '../modules/chat/chat.service.js';
import { WeatherService } from '../modules/discovery/weather.service.js';
import { EventsService } from '../modules/events/events.service.js';
import { PartitionService } from '../infra/database/partitions.js';
import { WaitlistService } from '../modules/events/waitlist.service.js';
import { MediaService } from '../modules/media/media.service.js';
import { StoriesService } from '../modules/stories/stories.service.js';
import { ReliabilityService } from '../modules/reliability/reliability.service.js';
import { AvailabilityService } from '../modules/availability/availability.service.js';
import { CrewsService } from '../modules/crews/crews.service.js';
import { ProposalsService } from '../modules/proposals/proposals.service.js';
import { GamificationService } from '../modules/gamification/gamification.service.js';
import { GamificationHandlers } from '../modules/gamification/gamification.handlers.js';
import { RecapsService } from '../modules/gamification/recaps.service.js';
import { PaymentsService } from '../modules/payments/payments.service.js';
import { EasySplitService } from '../modules/payments/easy-split.service.js';
import { ManualPayoutsService } from '../modules/payments/manual-payouts.service.js';
import { PayoutsService } from '../modules/payments/payouts.service.js';
import { RefundsService } from '../modules/payments/refunds.service.js';
import { WebhooksService } from '../modules/payments/webhooks.service.js';
import { SanctionsService } from '../modules/moderation-tools/sanctions.service.js';
import { GotHomeService } from '../modules/safety/got-home.service.js';
import { SafetyService } from '../modules/safety/safety.service.js';
import { NotificationsService } from '../modules/notifications/notifications.service.js';
import { RemindersService } from '../modules/reminders/reminders.service.js';
import { WeekendDigestService } from '../modules/reminders/weekend-digest.service.js';
import { AnalyticsCountersService } from '../modules/analytics/analytics-counters.service.js';
import { VerificationService } from '../modules/verification/verification.service.js';
import { LoreRetentionService } from '../modules/lore/lore-retention.service.js';
import { SocialGraphService } from '../modules/social/graph/social-graph.service.js';

export interface ScheduledJob {
  id: string;
  /** Cron pattern evaluated in Asia/Kolkata. */
  pattern: string;
  run: () => Promise<number>;
}

/** How long a run's overlap lock lives without a heartbeat (a crashed replica frees it after this). */
export const JOB_LOCK_TTL_MS = 60_000;
const JOB_LOCK_HEARTBEAT_MS = 20_000;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
const EXTEND = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) else return 0 end`;
export const jobLockKey = (id: string): string => `lock:scheduled:${id}`;

/**
 * Recurring housekeeping. Registered as BullMQ job schedulers, so one replica picks up each tick; a run that
 * outlasts its interval (or a retry racing the next tick) is skipped by a per-job Redis lock, so no job ever
 * runs twice at once.
 */
@Injectable()
export class ScheduledJobs {
  private readonly logger = new Logger(ScheduledJobs.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly outbox: OutboxRelay,
    private readonly account: AccountService,
    private readonly otp: OtpService,
    private readonly media: MediaService,
    private readonly events: EventsService,
    private readonly waitlist: WaitlistService,
    private readonly weather: WeatherService,
    private readonly partitions: PartitionService,
    private readonly chat: ChatService,
    private readonly chatPolls: ChatPollsService,
    private readonly atEvent: AtEventService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly payouts: PayoutsService,
    private readonly manualPayouts: ManualPayoutsService,
    private readonly easySplit: EasySplitService,
    private readonly webhooks: WebhooksService,
    private readonly reliability: ReliabilityService,
    private readonly availability: AvailabilityService,
    private readonly crews: CrewsService,
    private readonly proposals: ProposalsService,
    private readonly gamification: GamificationService,
    private readonly gamificationHandlers: GamificationHandlers,
    private readonly recaps: RecapsService,
    private readonly safety: SafetyService,
    private readonly gotHome: GotHomeService,
    private readonly sanctions: SanctionsService,
    private readonly notifications: NotificationsService,
    private readonly reminders: RemindersService,
    private readonly weekendDigest: WeekendDigestService,
    private readonly analyticsCounters: AnalyticsCountersService,
    private readonly stories: StoriesService,
    private readonly verification: VerificationService,
    private readonly loreRetention: LoreRetentionService,
    private readonly socialGraph: SocialGraphService,
  ) {}

  definitions(): ScheduledJob[] {
    return [
      { id: 'account.purge-due', pattern: '17 3 * * *', run: () => this.account.purgeDue() },
      { id: 'otp.purge-expired', pattern: '7 * * * *', run: () => this.otp.purgeExpired() },
      {
        id: 'media.purge-stale-uploads',
        pattern: '37 * * * *',
        run: () => this.media.purgeStaleUploads(),
      },
      {
        id: 'stories.purge-unposted-media',
        pattern: '43 * * * *',
        run: () => this.stories.purgeUnpostedMedia(),
      },
      {
        id: 'verification.purge-unsubmitted-selfies',
        pattern: '47 * * * *',
        run: () => this.verification.purgeUnsubmittedSelfies(),
      },
      {
        id: 'stories.purge-expired',
        pattern: '41 * * * *',
        run: () => this.stories.purgeExpired(),
      },
      { id: 'events.waitlist-sweep', pattern: '* * * * *', run: () => this.waitlist.sweep() },
      {
        id: 'events.complete-ended',
        pattern: '*/5 * * * *',
        run: () => this.events.completeEnded(),
      },
      { id: 'weather.refresh', pattern: '3 * * * *', run: () => this.weather.refreshAll() },
      { id: 'partitions.maintain', pattern: '23 2 * * *', run: () => this.partitions.maintain() },
      {
        id: 'chat.open-event-chats',
        pattern: '*/10 * * * *',
        run: () => this.atEvent.openEventChats(),
      },
      { id: 'chat.close-polls', pattern: '*/2 * * * *', run: () => this.chatPolls.closeDue() },
      {
        id: 'chat.purge-client-ids',
        pattern: '41 3 * * *',
        run: () => this.chat.purgeClientIds(),
      },
      { id: 'payments.expire-holds', pattern: '* * * * *', run: () => this.payments.expireHolds() },
      { id: 'payments.retry-refunds', pattern: '*/5 * * * *', run: () => this.refunds.retryDue() },
      { id: 'payments.webhook-sweep', pattern: '*/5 * * * *', run: () => this.webhooks.sweep() },
      { id: 'payouts.create-due', pattern: '19 * * * *', run: () => this.payouts.createDue() },
      { id: 'payouts.execute', pattern: '*/15 * * * *', run: () => this.payouts.executeDue() },
      // Easy Split: each paid seat's split, minutes after its payment, retried until its deadline (D-236).
      {
        id: 'payouts.run-splits',
        pattern: '* * * * *',
        // Seats sold before the host's vendor account was active are queued first (D-238).
        run: async () => (await this.easySplit.catchUp()) + (await this.easySplit.runDue()),
      },
      // Manual payouts become due, Easy Split ones are released to Cashfree (D-236).
      {
        id: 'payouts.advance-due',
        pattern: '7,22,37,52 * * * *',
        run: () => this.manualPayouts.advanceDue(),
      },
      {
        id: 'reliability.recompute',
        pattern: '47 3 * * *',
        run: () => this.reliability.recomputeAll(),
      },
      { id: 'availability.sweep', pattern: '29 * * * *', run: () => this.availability.sweep() },
      { id: 'crews.generate-sessions', pattern: '13 * * * *', run: () => this.crews.generateDue() },
      { id: 'proposals.lock-due', pattern: '* * * * *', run: () => this.proposals.lockDue() },
      // Monday just after midnight IST: last week is over, so a freeze can save a live streak.
      {
        id: 'streaks.apply-freezes',
        pattern: '43 0 * * 1',
        run: () => this.gamification.applyFreezes(),
      },
      // Saturday evening, well outside quiet hours.
      {
        id: 'streaks.remind',
        pattern: '7 18 * * 6',
        run: () => this.gamificationHandlers.remindStreaks(),
      },
      { id: 'recaps.generate', pattern: '7 9 1 * *', run: () => this.recaps.generateDue() },
      {
        id: 'safety.end-expired-shares',
        pattern: '* * * * *',
        run: () => this.safety.endExpired(),
      },
      // "Got home safe?" after late plans (D-212); a few minutes' lag is fine, the ask waits 30 minutes anyway.
      { id: 'safety.got-home', pattern: '*/5 * * * *', run: () => this.gotHome.askDue() },
      { id: 'safety.got-home-prune', pattern: '23 4 * * *', run: () => this.gotHome.prune() },
      // Hourly with an hour's margin: no location point is kept beyond 24 hours (F-SAF-04).
      { id: 'safety.purge-locations', pattern: '11 * * * *', run: () => this.safety.purge() },
      {
        id: 'sanctions.lift-expired',
        pattern: '*/5 * * * *',
        run: () => this.sanctions.liftExpired(),
      },
      {
        id: 'notifications.flush-pending',
        pattern: '* * * * *',
        run: () => this.notifications.flushPending(),
      },
      {
        id: 'notifications.purge-old',
        pattern: '53 3 * * *',
        run: () => this.notifications.purgeOld(),
      },
      { id: 'reminders.plans', pattern: '*/5 * * * *', run: () => this.reminders.remindPlans() },
      {
        id: 'reminders.mystery-reveals',
        pattern: '*/5 * * * *',
        run: () => this.reminders.announceReveals(),
      },
      // Every 15 minutes; each city is due on Thursday 18:30–20:30 in its own zone (D-211).
      {
        id: 'reminders.weekend-digest',
        pattern: '1,16,31,46 * * * *',
        run: () => this.weekendDigest.sendDue(),
      },
      { id: 'reminders.prune-log', pattern: '59 3 * * *', run: () => this.reminders.prune() },
      // Lore closes 7 days after a plan (D-218): a day's notice, then its photos are deleted in batches.
      {
        id: 'lore.remind-closing',
        pattern: '27 * * * *',
        run: () => this.loreRetention.remindClosing(),
      },
      {
        id: 'lore.purge-closed',
        pattern: '33 * * * *',
        run: () => this.loreRetention.purgeClosed(),
      },
      // Uploaded contact hashes are kept 180 days at most (DPDP minimisation); a plain delete, safe to repeat.
      {
        id: 'contacts.purge-expired',
        pattern: '37 4 * * *',
        run: () => this.socialGraph.purgeExpiredContacts(),
      },
      // Relayed outbox rows are only an audit trail once published; keep a week for replays (ARCHITECTURE §outbox).
      {
        id: 'outbox.purge-published',
        pattern: '29 4 * * *',
        run: () => this.outbox.purgePublished(),
      },
      {
        id: 'analytics.prune-active',
        pattern: '17 4 * * *',
        run: () => this.analyticsCounters.pruneActive(),
      },
    ];
  }

  /** Runs one job unless another run of it is still going (then returns 0 without running). */
  async run(id: string): Promise<number> {
    const job = this.definitions().find((j) => j.id === id);
    if (!job) throw new Error(`Unknown scheduled job ${id}`);
    const key = jobLockKey(id);
    const token = randomUUID();
    if ((await this.redis.set(key, token, 'PX', JOB_LOCK_TTL_MS, 'NX')) !== 'OK') {
      this.logger.warn(`${id}: previous run still in progress, skipping this tick`);
      return 0;
    }
    const heartbeat = setInterval(() => {
      this.redis.eval(EXTEND, 1, key, token, String(JOB_LOCK_TTL_MS)).catch((err: unknown) => {
        this.logger.warn(`${id}: lock heartbeat failed: ${String(err)}`);
      });
    }, JOB_LOCK_HEARTBEAT_MS);
    const started = Date.now();
    try {
      const affected = await job.run();
      this.logger.log(`${id}: ${affected} affected in ${Date.now() - started}ms`);
      return affected;
    } finally {
      clearInterval(heartbeat);
      await this.redis.eval(RELEASE, 1, key, token).catch(() => undefined);
    }
  }
}
