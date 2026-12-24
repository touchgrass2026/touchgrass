import { Stack, useRouter } from 'expo-router';
import { motion } from '@touchgrass/shared';
import { useEffect, useRef } from 'react';
import { UpdatePrompt } from '../../components/UpdatePrompt';
import { useTrack } from '../../src/features/analytics/analytics';
import { IcebreakerOverlay } from '../../components/at-event/IcebreakerOverlay';
import { AfterEventPrompter } from '../../src/features/after/prompter';
import { BadgeCelebration } from '../../components/BadgeCelebration';
import { RealtimeConnector } from '../../src/features/chat/realtime';
import { PushLinkHandler } from '../../src/features/notifications/push-links';
import { PushRegistrar } from '../../src/features/notifications/push-registrar';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../src/stores/auth-store';
import { useTheme } from '../../src/theme/theme';

export default function AppLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <>
      <RealtimeConnector />
      <IcebreakerOverlay />
      <PushLinkHandler />
      <PushRegistrar />
      <AfterEventPrompter />
      <BadgeCelebration />
      <AppOpened />
      <TutorialGate />
      <Stack
        screenOptions={{
          // One header pattern app-wide (D-231): an ink back arrow, no divider line.
          headerTintColor: theme.colors.text,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.colors.background },
          headerTitleStyle: {
            color: theme.colors.text,
            fontFamily: 'InterTight_600SemiBold',
            fontSize: 18,
          },
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="tutorial" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="profile-edit" options={{ title: t('profile.edit') }} />
        <Stack.Screen name="invites" options={{ title: t('profile.invites') }} />
        <Stack.Screen name="weekend" options={{ title: t('weekendPicks.title') }} />
        <Stack.Screen name="users/[id]" options={{ title: '' }} />
        <Stack.Screen
          name="settings/notifications"
          options={{ title: t('settings.notifications') }}
        />
        <Stack.Screen name="settings/privacy" options={{ title: t('settings.privacy') }} />
        <Stack.Screen name="settings/sessions" options={{ title: t('settings.sessions') }} />
        <Stack.Screen name="settings/language" options={{ title: t('settings.languageTitle') }} />
        <Stack.Screen name="settings/appearance" options={{ title: t('settings.appearance') }} />
        <Stack.Screen name="settings/account" options={{ title: t('settings.account') }} />
        <Stack.Screen name="settings/blocked" options={{ title: t('settings.blockedUsers') }} />
        <Stack.Screen name="contacts" options={{ title: t('squad.findContacts') }} />
        <Stack.Screen name="plot" options={{ title: '' }} />
        <Stack.Screen name="search" options={{ title: t('discover.search') }} />
        <Stack.Screen
          name="events/[id]/index"
          // Card-to-plan (D-234): a short cross-fade while the cover settles from the card's scale (CoverEnter).
          options={{ title: '', animation: 'fade', animationDuration: motion.normal }}
        />
        <Stack.Screen name="events/[id]/cancel" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="events/[id]/invite" options={{ title: t('events.inviteTitle') }} />
        <Stack.Screen name="events/[id]/ticket" options={{ title: t('events.ticket') }} />
        <Stack.Screen name="events/[id]/scan" options={{ title: t('events.scan') }} />
        <Stack.Screen name="events/[id]/attendees" options={{ title: t('events.whoIsGoing') }} />
        <Stack.Screen name="events/[id]/plus-one" options={{ title: t('events.plusOneLabel') }} />
        <Stack.Screen name="report" options={{ title: t('report.title'), presentation: 'modal' }} />
        <Stack.Screen
          name="stories/[userId]"
          options={{ headerShown: false, presentation: 'fullScreenModal' }}
        />
        <Stack.Screen
          name="stories/new"
          options={{ title: t('stories.composerTitle'), presentation: 'modal' }}
        />
        <Stack.Screen name="chats/[id]/index" options={{ title: '' }} />
        <Stack.Screen
          name="chats/[id]/poll"
          options={{ title: t('chat.newPoll'), presentation: 'modal' }}
        />
        <Stack.Screen name="events/[id]/icebreakers" options={{ title: t('ate.icebreakers') }} />
        <Stack.Screen name="events/[id]/signal" options={{ title: t('ate.signalTitle') }} />
        <Stack.Screen name="events/[id]/newcomers" options={{ title: t('ate.newcomers') }} />
        <Stack.Screen name="events/[id]/checkout" options={{ title: t('payments.payNow') }} />
        <Stack.Screen
          name="events/[id]/transfer"
          options={{ title: t('tickets.transferButton') }}
        />
        <Stack.Screen name="events/[id]/gift" options={{ title: t('tickets.plusOneTitle') }} />
        <Stack.Screen name="transfers/[id]" options={{ title: t('tickets.offerTitle') }} />
        <Stack.Screen name="events/[id]/perk" options={{ title: t('perks.title') }} />
        <Stack.Screen name="payments/[id]/index" options={{ title: t('payments.receipt') }} />
        <Stack.Screen name="payments/[id]/receipt" options={{ title: t('payments.receipt') }} />
        <Stack.Screen name="settings/payments" options={{ title: t('payments.receipts') }} />
        <Stack.Screen name="hosting/index" options={{ title: t('hosting.title') }} />
        <Stack.Screen name="hosting/apply" options={{ title: t('hosting.applyTitle') }} />
        <Stack.Screen name="hosting/account" options={{ title: t('hosting.payoutSetup') }} />
        <Stack.Screen name="hosting/payouts" options={{ title: t('hosting.earnings') }} />
        <Stack.Screen
          name="hosting/payout-details"
          options={{ title: t('hosting.payoutMethod') }}
        />
        <Stack.Screen name="hosting/event/[id]" options={{ title: t('hosting.analytics') }} />
        <Stack.Screen name="after/[id]" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="events/[id]/lore" options={{ title: t('lore.title') }} />
        <Stack.Screen name="events/[id]/feedback" options={{ title: t('after.feedbackTitle') }} />
        <Stack.Screen name="free" options={{ title: t('free.title'), presentation: 'modal' }} />
        <Stack.Screen name="crews/index" options={{ title: t('crews.title') }} />
        <Stack.Screen name="crews/new" options={{ title: t('crews.create') }} />
        <Stack.Screen name="crews/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="crews/[id]/schedule" options={{ title: t('crews.schedule') }} />
        <Stack.Screen name="crews/[id]/invite" options={{ title: t('crews.invite') }} />
        <Stack.Screen name="proposals/index" options={{ title: t('proposals.title') }} />
        <Stack.Screen name="proposals/new" options={{ title: t('proposals.create') }} />
        <Stack.Screen name="proposals/[id]" options={{ title: t('proposals.title') }} />
        <Stack.Screen name="badges" options={{ title: t('badges.title') }} />
        <Stack.Screen name="challenges" options={{ title: t('challenges.title') }} />
        <Stack.Screen name="recaps/index" options={{ title: t('recap.title') }} />
        <Stack.Screen name="recaps/[id]" options={{ title: t('recap.title') }} />
        <Stack.Screen name="referrals" options={{ title: t('referrals.title') }} />
        <Stack.Screen name="safety/index" options={{ title: t('safety.title') }} />
        <Stack.Screen name="safety/contacts" options={{ title: t('safety.contactsTitle') }} />
        <Stack.Screen name="safety/share" options={{ title: t('safety.shareTitle') }} />
        <Stack.Screen name="safety/got-home/[id]" options={{ title: t('safety.gotHome.title') }} />
        <Stack.Screen name="verification" options={{ title: t('verification.title') }} />
        <Stack.Screen name="notifications" options={{ title: t('notifications.title') }} />
        <Stack.Screen name="events/[id]/story" options={{ title: t('share.sharePlan') }} />
        <Stack.Screen name="settings/calendar" options={{ title: t('calendar.subscribeTitle') }} />
      </Stack>
      <UpdatePrompt />
    </>
  );
}

/** One `app_opened` per launch into the signed-in app (F-PLT-05). */
/**
 * New members see the tutorial first. The root asks for it the moment onboarding completes, but that request
 * can land before this group exists and be dropped (new members then opened on a tab instead); asking again
 * once the group is mounted makes it stick.
 */
function TutorialGate() {
  const router = useRouter();
  const pending = useAuthStore((s) => s.session?.user.tutorialComplete === false);
  const asked = useRef(false);
  useEffect(() => {
    if (!pending || asked.current) return;
    asked.current = true;
    router.replace('/tutorial');
  }, [pending, router]);
  return null;
}

function AppOpened() {
  const track = useTrack();
  useEffect(() => {
    track('app_opened');
  }, [track]);
  return null;
}
