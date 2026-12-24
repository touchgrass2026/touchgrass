import type { CrewDetail, CrewMember } from '@touchgrass/shared';
import { coverPhotoFor, parseRRule } from '@touchgrass/shared';
import type { TFunction } from 'i18next';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, View } from 'react-native';
import type { ActionTile } from '../../../../components/ActionTiles';
import { Avatar } from '../../../../components/Avatar';
import { CategoryPill } from '../../../../components/CategoryPill';
import {
  ChevronRight,
  MessageCircle,
  Repeat,
  ShareIcon,
  Users,
} from '../../../../components/icons';
import { PersonRow } from '../../../../components/PersonRow';
import { PlanCover } from '../../../../components/PlanCover';
import {
  Button,
  ErrorState,
  Icon,
  LoadingState,
  Pressable,
  Screen,
  Text,
} from '../../../../components/ui';
import { useInterests } from '../../../../src/features/catalog/api';
import {
  useCrew,
  useCrewChat,
  useCrewHistory,
  useCrewMemberAction,
  useCrewMembership,
} from '../../../../src/features/engagement/api';
import { formatWhen } from '../../../../src/features/events/format';
import { openPlan } from '../../../../src/features/events/open-plan';
import { errorMessage } from '../../../../src/lib/errors';
import { shareLinks, shareText } from '../../../../src/features/share/share';
import { useTheme } from '../../../../src/theme/theme';

const CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

/** Human description of a crew's rule ("Every week on Sun"); anything unusual reads "Custom schedule". */
export function describeRule(t: TFunction, rule: string): string {
  try {
    const r = parseRRule(rule);
    const days = r.byDay.map((d) => t(`crews.days.${CODES[d.weekday - 1] ?? 'MO'}`));
    if (r.freq === 'WEEKLY' && r.interval <= 2) {
      const list = days.length > 0 ? days.join(', ') : '';
      return t(r.interval === 1 ? 'crews.describeWeekly' : 'crews.describeBiweekly', {
        days: list,
      });
    }
    const first = r.byDay[0];
    if (
      r.freq === 'MONTHLY' &&
      r.interval === 1 &&
      first !== undefined &&
      first.ordinal !== null &&
      r.byDay.length === 1
    )
      return t('crews.describeMonthly', {
        nth: t(`crews.ordinals.${String(first.ordinal)}`, { defaultValue: String(first.ordinal) }),
        day: days[0] ?? '',
      });
    return t('crews.describeOther');
  } catch {
    return t('crews.describeOther');
  }
}

/**
 * A crew (F-ENG-02), laid out like a plan since D-232: its photo (the crew's own, else its category's stock
 * photo), the name and one line about it, the schedule as one compact row, then a single primary action for
 * where you stand (Ask to join, Join crew, Crew chat) with Share and Invite as small tiles. Members are an avatar
 * stack with "See all"; upcoming and past sessions are rows with the crew's photo.
 */
export default function CrewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const q = useCrew(id);
  if (q.isPending) return <LoadingState />;
  if (q.isError)
    return (
      <ErrorState
        message={errorMessage(t, q.error) ?? undefined}
        onRetry={() => void q.refetch()}
      />
    );
  return <CrewView crew={q.data} />;
}

const STACK = 5;

function CrewView({ crew }: { crew: CrewDetail }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const membership = useCrewMembership(crew.id);
  const member = useCrewMemberAction(crew.id);
  const chat = useCrewChat(crew.id);
  const interests = useInterests();
  const active = crew.viewer.status === 'active';
  const history = useCrewHistory(crew.id, active);
  const [error, setError] = useState<string | null>(null);
  const [allMembers, setAllMembers] = useState(false);
  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(t, err));
    }
  };
  // Member actions run one at a time, so a double tap can't approve twice or flip a role back (no double submit).
  const pendingFor = (userId: string, action: string): boolean =>
    member.isPending && member.variables.userId === userId && member.variables.action === action;
  const openPerson = (m: CrewMember) => () => {
    router.push({ pathname: '/users/[id]', params: { id: m.person.id } });
  };
  const interest = interests.data?.items.find((i) => i.id === crew.interestId) ?? null;
  // The crew's picture, the same way a plan's is drawn (D-231): its upload, else its category's photo.
  const picture = {
    title: crew.name,
    cover: crew.cover,
    coverPhoto: coverPhotoFor(interest),
    category: interest,
  };
  const canShare = crew.joinPolicy === 'request' && !crew.held;
  const tiles: ActionTile[] = [
    ...(canShare
      ? [
          {
            key: 'share',
            label: t('common.share'),
            accessibilityLabel: t('share.shareCrew'),
            icon: ShareIcon,
            onPress: () =>
              void shareText(
                t('share.crewMessage', { name: crew.name, url: shareLinks.crew(crew.id) }),
              ),
            testID: 'share-crew',
          },
        ]
      : []),
    ...(crew.canManage
      ? [
          {
            key: 'invite',
            label: t('crews.invite'),
            icon: Users,
            onPress: () => {
              router.push({ pathname: '/crews/[id]/invite', params: { id: crew.id } });
            },
            testID: 'crew-invite',
          },
        ]
      : []),
  ];
  const sessionRow = (
    s: { eventId: string; startsAt: string },
    detail: string,
    all: readonly { eventId: string }[],
    testID?: string,
  ) => (
    <Pressable
      key={s.eventId}
      accessibilityRole="button"
      accessibilityLabel={`${formatWhen(s.startsAt, i18n.language)}, ${detail}`}
      onPress={() => {
        openPlan(
          router,
          s.eventId,
          all.map((u) => u.eventId),
        );
      }}
      style={[styles.session, { minHeight: theme.minTouchTarget + 12 }]}
      testID={testID}
    >
      <View style={[styles.thumb, { borderRadius: theme.radii.md }]}>
        <PlanCover plan={picture} size="sm" />
      </View>
      <View style={styles.grow}>
        <Text variant="label" numberOfLines={1}>
          {formatWhen(s.startsAt, i18n.language)}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <Icon icon={ChevronRight} size={18} color={theme.colors.textMuted} />
    </Pressable>
  );

  return (
    <Screen testID="crew-screen">
      <View
        style={[styles.cover, { borderRadius: theme.radii.lg }]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <PlanCover plan={picture} size="lg" testID="crew-cover" />
      </View>

      <View style={styles.block}>
        {interest || crew.activity ? (
          <View style={styles.tagRow}>
            {crew.activity ? (
              <Text variant="caption" tone="muted" testID="crew-activity">
                {crew.activity}
              </Text>
            ) : (
              <CategoryPill category={interest} testID="crew-category" />
            )}
          </View>
        ) : null}
        <Text variant="display" accessibilityRole="header">
          {crew.name}
        </Text>
        {crew.description ? (
          <Text numberOfLines={2} testID="crew-description">
            {crew.description}
          </Text>
        ) : null}
        <Text variant="caption" tone="muted">
          {[
            t('crews.members', { count: crew.memberCount }),
            crew.joinPolicy === 'invite_only' ? t('crews.policyInvite') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {crew.held ? (
          <Text tone="muted" accessibilityRole="alert" testID="crew-held">
            {t('moderation.held')}
          </Text>
        ) : null}
      </View>

      {/* The schedule, one compact row; admins edit it from here. */}
      <View
        style={[
          styles.schedule,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.md,
          },
        ]}
      >
        <Icon icon={Repeat} size={18} color={theme.colors.text} />
        <View style={styles.grow}>
          {crew.recurrence ? (
            <Text variant="label" testID="crew-schedule">
              {describeRule(t, crew.recurrence.rrule)} · {crew.recurrence.placeLabel}
              {crew.recurrence.active ? '' : ` · ${t('crews.paused')}`}
            </Text>
          ) : (
            <Text tone="muted">{t('crews.noSchedule')}</Text>
          )}
        </View>
        {crew.canManage ? (
          <Button
            label={crew.recurrence ? t('common.edit') : t('crews.setSchedule')}
            accessibilityLabel={crew.recurrence ? t('crews.editSchedule') : t('crews.setSchedule')}
            variant="quiet"
            onPress={() => {
              router.push({ pathname: '/crews/[id]/schedule', params: { id: crew.id } });
            }}
            testID="crew-set-schedule"
          />
        ) : null}
      </View>

      {/* One primary action for where you stand (D-231), with Share / Invite as small icon tiles beside it. */}
      <View style={styles.block}>
        <View style={styles.actionRow}>
          <View style={styles.grow}>
            {crew.viewer.status === null ? (
              crew.joinPolicy === 'request' ? (
                <Button
                  label={t('crews.join')}
                  loading={membership.isPending}
                  onPress={() => void run(() => membership.mutateAsync({ action: 'join' }))}
                  testID="crew-join"
                />
              ) : (
                <Text tone="muted" testID="crew-invite-only">
                  {t('crews.inviteOnlyHint')}
                </Text>
              )
            ) : crew.viewer.status === 'requested' ? (
              <Text tone="muted" testID="crew-requested">
                {t('crews.requested')}
              </Text>
            ) : crew.viewer.status === 'invited' ? (
              <>
                <Text variant="label">{t('crews.invited')}</Text>
                <Button
                  label={t('crews.accept')}
                  loading={membership.isPending}
                  onPress={() => void run(() => membership.mutateAsync({ action: 'accept' }))}
                  testID="crew-accept"
                />
                <Button
                  label={t('crews.decline')}
                  variant="quiet"
                  disabled={membership.isPending}
                  onPress={() =>
                    void run(async () => {
                      await membership.mutateAsync({ action: 'decline' });
                      router.back();
                    })
                  }
                  testID="crew-decline"
                />
              </>
            ) : (
              <Button
                label={t('crews.chat')}
                icon={MessageCircle}
                loading={chat.isPending}
                onPress={() =>
                  void run(async () => {
                    const c = await chat.mutateAsync();
                    router.push({ pathname: '/chats/[id]', params: { id: c.id } });
                  })
                }
                testID="crew-chat"
              />
            )}
          </View>
          {tiles.map((a) => (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              accessibilityLabel={a.accessibilityLabel ?? a.label}
              onPress={a.onPress}
              testID={a.testID}
              style={[
                styles.tile,
                {
                  width: theme.minTouchTarget + 4,
                  height: theme.minTouchTarget + 4,
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Icon icon={a.icon} size={20} color={theme.colors.text} />
            </Pressable>
          ))}
        </View>
        {error ? (
          <Text tone="danger" accessibilityRole="alert" testID="crew-error">
            {error}
          </Text>
        ) : null}
      </View>

      {crew.canManage && crew.requests.length > 0 ? (
        <View style={styles.block}>
          <Text variant="heading" accessibilityRole="header">
            {t('crews.requests')}
          </Text>
          {crew.requests.map((r) => (
            <PersonRow
              key={r.person.id}
              person={r.person}
              onOpen={openPerson(r)}
              actions={
                <View style={styles.row}>
                  <Button
                    label={t('crews.approve')}
                    variant="secondary"
                    loading={pendingFor(r.person.id, 'approve')}
                    disabled={member.isPending}
                    onPress={() =>
                      void run(() => member.mutateAsync({ userId: r.person.id, action: 'approve' }))
                    }
                    testID={`approve-${r.person.id}`}
                  />
                  <Button
                    label={t('crews.decline')}
                    variant="quiet"
                    loading={pendingFor(r.person.id, 'decline')}
                    disabled={member.isPending}
                    onPress={() =>
                      void run(() => member.mutateAsync({ userId: r.person.id, action: 'decline' }))
                    }
                    testID={`decline-${r.person.id}`}
                  />
                </View>
              }
            />
          ))}
        </View>
      ) : null}

      <View style={styles.block}>
        <View style={styles.headRow}>
          <Text variant="heading" accessibilityRole="header" style={styles.grow}>
            {t('crews.members', { count: crew.memberCount })}
          </Text>
          {crew.members.length > 0 ? (
            <Button
              label={allMembers ? t('common.close') : t('common.seeAll')}
              variant="quiet"
              onPress={() => {
                setAllMembers((v) => !v);
              }}
              testID="crew-members-all"
            />
          ) : null}
        </View>
        {allMembers ? (
          crew.members.map((m) => (
            <PersonRow
              key={m.person.id}
              person={m.person}
              detail={[
                m.role === 'admin' ? t('crews.admin') : null,
                t('crews.sessionsMade', { count: m.attended }),
              ]
                .filter(Boolean)
                .join(' · ')}
              onOpen={openPerson(m)}
              actions={
                crew.canManage && active ? (
                  <Button
                    label={m.role === 'admin' ? t('crews.makeMember') : t('crews.makeAdmin')}
                    variant="quiet"
                    loading={member.isPending && member.variables.userId === m.person.id}
                    disabled={member.isPending}
                    onPress={() =>
                      void run(() =>
                        member.mutateAsync({
                          userId: m.person.id,
                          action: m.role === 'admin' ? 'make_member' : 'make_admin',
                        }),
                      )
                    }
                    testID={`role-${m.person.id}`}
                  />
                ) : null
              }
            />
          ))
        ) : (
          <View
            style={styles.stack}
            accessible
            accessibilityLabel={crew.members
              .slice(0, STACK)
              .map((m) => m.person.displayName)
              .join(', ')}
            testID="crew-member-stack"
          >
            {crew.members.slice(0, STACK).map((m, i) => (
              <View
                key={m.person.id}
                style={[
                  styles.stackItem,
                  { marginLeft: i === 0 ? 0 : -10, zIndex: STACK - i, borderRadius: 20 },
                ]}
              >
                <Avatar
                  photo={m.person.photo}
                  name={m.person.displayName}
                  size={36}
                  ring={theme.colors.background}
                />
              </View>
            ))}
            {crew.memberCount > STACK ? (
              <Text variant="caption" tone="muted" style={styles.more}>
                {`+${String(crew.memberCount - Math.min(STACK, crew.members.length))}`}
              </Text>
            ) : null}
          </View>
        )}
      </View>

      {active ? (
        <View style={styles.block}>
          <Text variant="heading" accessibilityRole="header">
            {t('crews.upcoming')}
          </Text>
          {crew.upcoming.length === 0 ? <Text tone="muted">{t('crews.noSessions')}</Text> : null}
          {crew.upcoming.map((s) =>
            sessionRow(
              s,
              s.status === 'cancelled'
                ? t('crews.cancelled')
                : t('crews.going', { count: s.goingCount }),
              crew.upcoming,
              `session-${s.eventId}`,
            ),
          )}
        </View>
      ) : null}

      {active && history.data && history.data.items.length > 0 ? (
        <View style={styles.block}>
          <Text variant="heading" accessibilityRole="header">
            {t('crews.history')}
          </Text>
          <Text tone="muted" testID="crew-attended">
            {t('crews.attended', { count: history.data.attendedCount })}
          </Text>
          {history.data.items.map((s) =>
            sessionRow(
              s,
              [
                s.attended ? t('crews.youWent') : null,
                t('crews.checkedIn', { count: s.checkedInCount }),
              ]
                .filter(Boolean)
                .join(' · '),
              history.data.items,
            ),
          )}
        </View>
      ) : null}

      {active ? (
        <Button
          label={t('crews.leave')}
          variant="quiet"
          loading={membership.isPending}
          onPress={() => {
            Alert.alert(t('crews.leaveConfirmTitle'), t('crews.leaveConfirmBody'), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('crews.leave'),
                style: 'destructive',
                onPress: () =>
                  void run(async () => {
                    await membership.mutateAsync({ action: 'leave' });
                    router.back();
                  }),
              },
            ]);
          }}
          testID="crew-leave"
        />
      ) : null}
      {/* Report (Apple 1.2 / Play UGC, D-240): the crew itself, so moderators see its name, picture and text. */}
      {!crew.canManage ? (
        <Button
          label={t('crews.report')}
          variant="quiet"
          onPress={() => {
            router.push({
              pathname: '/report',
              params: { targetType: 'crew', targetId: crew.id, name: crew.name },
            });
          }}
          testID="crew-report"
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { height: 196, overflow: 'hidden' },
  block: { gap: 10 },
  tagRow: { flexDirection: 'row' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, gap: 2 },
  schedule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 52,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { overflow: 'hidden' },
  more: { marginLeft: 8 },
  session: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 56, height: 56, overflow: 'hidden' },
});
