import { z } from 'zod';

export const EventType = z.enum(['curated', 'plan', 'crew_session']);
export const EventStatus = z.enum(['draft', 'published', 'cancelled', 'completed']);
export const EventVisibility = z.enum([
  'public',
  'friends_of_friends',
  'invite_only',
  /** Private: anyone can see the basics and ask to join; the host approves each person (D-179). */
  'approval',
  'women_only',
  'men_only',
  'balanced',
]);
/** Plans open to one gender only (verified, F-SAF-01): which one, or null when the plan is open to all. */
export function genderOnly(visibility: z.infer<typeof EventVisibility>): 'woman' | 'man' | null {
  return visibility === 'women_only' ? 'woman' : visibility === 'men_only' ? 'man' : null;
}
/** `held`: a spot reserved while the person pays (10 minutes); not yet going. */
export const RsvpStatus = z.enum([
  'going',
  'interested',
  'waitlisted',
  'cancelled',
  'checked_in',
  'held',
]);
/** A person's request to join a private (`approval`) plan. */
export const JoinRequestStatus = z.enum(['pending', 'approved', 'declined']);
export const HostRole = z.enum(['host', 'co_host', 'welcome_host']);
export const AdminRole = z.enum(['super_admin', 'admin', 'moderator', 'city_curator', 'support']);
export const Gender = z.enum(['woman', 'man', 'non_binary', 'prefer_not_to_say']);
export const ProfileVisibility = z.enum(['everyone', 'friends_of_friends', 'squad_only']);
export const FriendshipStatus = z.enum(['pending', 'accepted', 'declined', 'cancelled']);
export const ConversationType = z.enum(['dm', 'event', 'crew']);
export const ReportTargetType = z.enum([
  'user',
  'event',
  'message',
  'lore_media',
  'story',
  'event_comment',
  'crew',
  'proposal',
]);
export const ReportCategory = z.enum([
  'harassment',
  'hate_speech',
  'nudity',
  'violence',
  'spam',
  'scam',
  'impersonation',
  'underage',
  'unsafe_event',
  // "Free means free" (D-228): a free plan's host asked for money; a paid plan's host asked to be paid outside the app.
  'asked_to_pay',
  'asked_to_pay_outside',
  'other',
]);
/** Report categories about money changing hands outside TouchGrass; confirmed ones are strikes (D-228). */
export const PAYMENT_REPORT_CATEGORIES = ['asked_to_pay', 'asked_to_pay_outside'] as const;
/** Why content is held for review, as shown to its author (D-228). */
export const HeldReason = z.enum(['content', 'payment', 'contact']);
export const Severity = z.enum(['low', 'medium', 'high', 'critical']);
export const ModerationAction = z.enum([
  'warn',
  'mute',
  'suspend',
  'ban',
  'remove_content',
  'dismiss',
]);
export const VerificationStatus = z.enum(['none', 'pending', 'approved', 'rejected']);
export const CityLaunchStatus = z.enum(['waitlist', 'beta', 'launched']);
export const ReliabilityTier = z.enum([
  'new',
  'super_reliable',
  'reliable',
  'hit_or_miss',
  'flaky',
]);
export const NotificationCategory = z.enum([
  'squad',
  'event_updates',
  'reminders',
  'chat',
  'waitlist',
  'badges',
  'streaks',
  'recaps',
  'free_now',
  'safety',
  'marketing',
  /** The Thursday "This weekend" picks push (D-211). */
  'weekend_digest',
]);
export const MediaPurpose = z.enum([
  'profile_photo',
  'event_cover',
  'lore',
  'chat',
  'verification_selfie',
  'report_screenshot',
  'story',
]);
export const UserStatus = z.enum([
  'onboarding',
  'active',
  'age_blocked',
  'suspended',
  'banned',
  'deletion_pending',
  'deleted',
]);
export const ConsentKind = z.enum([
  'terms',
  'privacy',
  'age_confirmation',
  'notifications',
  'contacts',
  'location',
  'marketing',
]);
export const DevicePlatform = z.enum(['ios', 'android', 'web']);
export const MediaStatus = z.enum([
  'pending_upload',
  'processing',
  'ready',
  'flagged',
  'rejected',
  'deleted',
]);
export const ModerationStatus = z.enum(['open', 'actioned', 'dismissed']);
export const ModerationVerdict = z.enum(['pending', 'safe', 'flagged', 'rejected']);

export type EventType = z.infer<typeof EventType>;
export type EventStatus = z.infer<typeof EventStatus>;
export type EventVisibility = z.infer<typeof EventVisibility>;
export type RsvpStatus = z.infer<typeof RsvpStatus>;
export type HostRole = z.infer<typeof HostRole>;
export type AdminRole = z.infer<typeof AdminRole>;
export type Gender = z.infer<typeof Gender>;
export type ProfileVisibility = z.infer<typeof ProfileVisibility>;
export type FriendshipStatus = z.infer<typeof FriendshipStatus>;
export type ConversationType = z.infer<typeof ConversationType>;
export type ReportTargetType = z.infer<typeof ReportTargetType>;
export type ReportCategory = z.infer<typeof ReportCategory>;
export type Severity = z.infer<typeof Severity>;
export type HeldReason = z.infer<typeof HeldReason>;
export type ModerationAction = z.infer<typeof ModerationAction>;
export type VerificationStatus = z.infer<typeof VerificationStatus>;
export type CityLaunchStatus = z.infer<typeof CityLaunchStatus>;
export type ReliabilityTier = z.infer<typeof ReliabilityTier>;
export type NotificationCategory = z.infer<typeof NotificationCategory>;
export type MediaPurpose = z.infer<typeof MediaPurpose>;
export type ModerationVerdict = z.infer<typeof ModerationVerdict>;
export type UserStatus = z.infer<typeof UserStatus>;
export type ConsentKind = z.infer<typeof ConsentKind>;
export type DevicePlatform = z.infer<typeof DevicePlatform>;
export type MediaStatus = z.infer<typeof MediaStatus>;
export type ModerationStatus = z.infer<typeof ModerationStatus>;

export type JoinRequestStatus = z.infer<typeof JoinRequestStatus>;

/**
 * Which report categories a target offers (D-228). Money asks are about plans, people and what they say; a
 * free plan offers "Asked me to pay", a paid plan "Asked to pay outside the app".
 */
export function reportCategoriesFor(
  targetType: ReportTargetType,
  plan: { paid: boolean } | null = null,
): ReportCategory[] {
  const money: ReportCategory[] =
    targetType === 'event'
      ? [plan?.paid ? 'asked_to_pay_outside' : 'asked_to_pay']
      : targetType === 'user' || targetType === 'message' || targetType === 'event_comment'
        ? ['asked_to_pay', 'asked_to_pay_outside']
        : [];
  return ReportCategory.options.filter((c) => !isPaymentReportCategory(c) || money.includes(c));
}

export function isPaymentReportCategory(category: string): boolean {
  return (PAYMENT_REPORT_CATEGORIES as readonly string[]).includes(category);
}
