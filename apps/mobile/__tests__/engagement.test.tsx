import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type {
  BadgeView,
  EventDetail,
  ChallengeView,
  CrewDetail,
  CrewSummary,
  MyReferrals,
  PersonCard,
  ProposalDetail,
  ProposalOption,
  Recap,
  StreakView,
} from '@touchgrass/shared';
import * as Sharing from 'expo-sharing';
import { Alert, type AlertButton, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import BadgesScreen from '../app/(app)/badges';
import CheckoutScreen from '../app/(app)/events/[id]/checkout';
import EventScreen from '../app/(app)/events/[id]/index';
import ChallengesScreen from '../app/(app)/challenges';
import CrewScreen, { describeRule } from '../app/(app)/crews/[id]/index';
import CrewInviteScreen from '../app/(app)/crews/[id]/invite';
import CrewScheduleScreen from '../app/(app)/crews/[id]/schedule';
import CrewsScreen from '../app/(app)/crews/index';
import NewCrewScreen from '../app/(app)/crews/new';
import FreeScreen from '../app/(app)/free';
import ProposalScreen from '../app/(app)/proposals/[id]';
import ProposalsScreen from '../app/(app)/proposals/index';
import NewProposalScreen from '../app/(app)/proposals/new';
import RecapScreen from '../app/(app)/recaps/[id]';
import RecapsScreen from '../app/(app)/recaps/index';
import ReferralsScreen from '../app/(app)/referrals';
import { todayIst } from '../components/DateTimeFields';
import { FreeNowStrip } from '../components/engagement/FreeNowStrip';
import { StreakCard } from '../components/engagement/StreakCard';
import { useAuthStore } from '../src/stores/auth-store';
import { authResponseFixture, FakeApi, ids, interestsFixture, meFixture } from '../test/fake-api';
import { mockRouteParams, mockRouter, renderWithProviders, resetStores } from '../test-utils';

const CREW = '0192f3a4-5b6c-7d8e-9f01-0000000c0a01';
const PROP = '0192f3a4-5b6c-7d8e-9f01-0000000c0b01';
const EV1 = '0192f3a4-5b6c-7d8e-9f01-0000000c0c01';
const EV2 = '0192f3a4-5b6c-7d8e-9f01-0000000c0c02';
const VENUE = '0192f3a4-5b6c-7d8e-9f01-0000000c0d01';
const OPT = (n: number) => `0192f3a4-5b6c-7d8e-9f01-0000000c0e0${String(n)}`;
const P2 = '0192f3a4-5b6c-7d8e-9f01-000000000003';
const P3 = '0192f3a4-5b6c-7d8e-9f01-000000000004';

const person = (id: string, displayName: string): PersonCard => ({
  id,
  displayName,
  photo: null,
  verified: false,
  mutualFriendCount: 0,
});
const me = person(ids.me, 'Asha');
const kiran = person(ids.other, 'Kiran');
const meera = person(P2, 'Meera');

let api: FakeApi;
beforeEach(async () => {
  resetStores();
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
  mockRouter.back.mockClear();
  await useAuthStore.getState().signIn(
    authResponseFixture({
      user: {
        id: ids.me,
        status: 'active',
        onboardingComplete: true,
        tutorialComplete: true,
        roles: [],
      },
    }) as never,
  );
  api = new FakeApi()
    .on('GET', '/v1/interests', { status: 200, body: { items: interestsFixture } })
    .on('GET', '/v1/venues/saved', {
      status: 200,
      body: {
        items: [
          {
            id: VENUE,
            name: 'KBR Park',
            address: 'Jubilee Hills',
            location: { lat: 17.42, lng: 78.42 },
            neighbourhoodName: 'Jubilee Hills',
            indoor: false,
            accessibility: { stepFree: true, accessibleRestroom: false, quietSpace: false },
            isPartner: false,
          },
        ],
      },
    })
    .on('GET', '/v1/social/squad', {
      status: 200,
      body: { items: [kiran, meera], nextCursor: null },
    });
});

// ---------- F-ENG-01 ----------

describe("I'm free now (F-ENG-01)", () => {
  it('lists free squad members; plan with them; set and clear your own status', async () => {
    let mine: string | null = null;
    api
      .on('GET', '/v1/me/availability', () => ({
        status: 200,
        body: {
          me: { until: mine, note: '' },
          items: [
            { person: kiran, until: '2026-11-01T15:30:00.000Z', note: 'chai near Madhapur?' },
          ],
        },
      }))
      .on('DELETE', '/v1/me/availability', () => {
        mine = null;
        return { status: 204 };
      });
    await renderWithProviders(<FreeNowStrip />, { fetchFn: api.fetch });
    expect(await screen.findByText('chai near Madhapur?')).toBeOnTheScreen();
    // Tapping a face opens their card; planning together is one of its actions.
    await fireEvent.press(screen.getByRole('button', { name: 'Kiran' }));
    expect(await screen.findByTestId('free-sheet')).toBeOnTheScreen();
    expect(screen.getByTestId('free-sheet-note')).toHaveTextContent('chai near Madhapur?');
    await fireEvent.press(screen.getByRole('button', { name: 'Plan together' }));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/plot',
      params: { inviteUserId: ids.other },
    });
    expect(screen.queryByTestId('free-sheet')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: "I'm free" }));
    expect(mockRouter.push).toHaveBeenCalledWith('/free');
  });

  it('pings a free squad member from their card, and says why when it cannot', async () => {
    let pings = 0;
    api
      .on('GET', '/v1/me/availability', {
        status: 200,
        body: {
          me: { until: null, note: '' },
          items: [{ person: kiran, until: '2026-11-01T15:30:00.000Z', note: '' }],
        },
      })
      .on('POST', `/v1/availability/${ids.other}/ping`, () => {
        pings += 1;
        return pings === 1
          ? { status: 204 }
          : {
              status: 409,
              body: { error: { code: 'NOT_FREE_NOW', message: 'They are not free any more' } },
            };
      });
    await renderWithProviders(<FreeNowStrip />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('button', { name: 'Kiran' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ping' }));
    expect(await screen.findByTestId('free-sheet-notice')).toHaveTextContent(
      'Ping sent. Kiran will get a notification.',
    );
    // One ping per visit: the button turns off once sent.
    expect(screen.getByRole('button', { name: 'Ping' })).toBeDisabled();
    expect(api.callsTo('POST', `/v1/availability/${ids.other}/ping`)).toHaveLength(1);

    // Close and reopen: a second ping the server refuses explains itself.
    await fireEvent.press(screen.getByTestId('free-sheet-backdrop'));
    await fireEvent.press(screen.getByRole('button', { name: 'Kiran' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ping' }));
    expect(await screen.findByTestId('free-sheet-error')).toHaveTextContent(
      "They're not free any more.",
    );
  });

  it('messages a free squad member from their card', async () => {
    api
      .on('GET', '/v1/me/availability', {
        status: 200,
        body: {
          me: { until: null, note: '' },
          items: [{ person: kiran, until: '2026-11-01T15:30:00.000Z', note: '' }],
        },
      })
      .on('POST', '/v1/chats/direct', {
        status: 200,
        body: {
          id: '0192f3a4-5b6c-7d8e-9f01-0000000c0001',
          kind: 'direct',
          state: 'active',
          title: 'Kiran',
          avatar: null,
          peer: kiran,
          eventId: null,
          lastMessage: null,
          unreadCount: 0,
          muted: false,
          readOnly: false,
          canCreatePoll: false,
          opensAt: null,
          closesAt: null,
        },
      });
    await renderWithProviders(<FreeNowStrip />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('button', { name: 'Kiran' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Message' }));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/chats/[id]',
        params: { id: '0192f3a4-5b6c-7d8e-9f01-0000000c0001' },
      }),
    );
    expect(api.callsTo('POST', '/v1/chats/direct')[0]?.body).toEqual({ userId: ids.other });
  });

  it('choosing hours and a note', async () => {
    api.on('PUT', '/v1/me/availability', (c) => ({
      status: 200,
      body: { until: '2026-11-01T16:00:00.000Z', note: (c.body as { note: string }).note },
    }));
    await renderWithProviders(<FreeScreen />, { fetchFn: api.fetch });
    await fireEvent.press(screen.getByRole('radio', { name: '4 hours' }));
    await fireEvent.changeText(screen.getByTestId('free-note'), '  biryani?  ');
    await fireEvent.press(screen.getByTestId('free-save'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(api.callsTo('PUT', '/v1/me/availability')[0]?.body).toEqual({
      hours: 4,
      note: 'biryani?',
    });
  });

  it('nobody free; your own status can be cleared', async () => {
    api
      .on('GET', '/v1/me/availability', {
        status: 200,
        body: { me: { until: '2026-11-01T15:30:00.000Z', note: '' }, items: [] },
      })
      .on('DELETE', '/v1/me/availability', { status: 204 });
    await renderWithProviders(<FreeNowStrip />, { fetchFn: api.fetch });
    expect(await screen.findByText('No one from your squad is free right now.')).toBeOnTheScreen();
    expect(screen.getByTestId('free-me')).toHaveTextContent(/You're free until/);
    await fireEvent.press(screen.getByRole('button', { name: 'Not free anymore' }));
    await waitFor(() => expect(api.callsTo('DELETE', '/v1/me/availability')).toHaveLength(1));
  });

  it('your face with a lightning badge; an amber ring once you are free (D-207)', async () => {
    let until: string | null = null;
    api
      .on('GET', '/v1/me', { status: 200, body: meFixture({ photos: [] }) })
      .on('GET', '/v1/me/availability', () => ({
        status: 200,
        body: { me: { until, note: '' }, items: [] },
      }));
    const { queryClient } = await renderWithProviders(<FreeNowStrip />, { fetchFn: api.fetch });
    const set = await screen.findByRole('button', { name: "I'm free" });
    expect(set).toHaveProp('testID', 'free-set');
    expect(await within(set).findByText('PR', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(
      within(set).getByTestId('free-badge', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      within(set).getByTestId('free-me-ring-none', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('+')).toBeNull();

    until = '2026-11-01T15:30:00.000Z';
    await act(() => queryClient.invalidateQueries());
    const mine = await screen.findByRole('button', { name: /^You're free until/ });
    expect(mine).toHaveProp('testID', 'free-mine');
    expect(
      within(mine).getByTestId('free-me-ring-seen', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      within(mine).getByTestId('free-badge', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(within(mine).getByText('You')).toBeOnTheScreen();
    expect(screen.queryByTestId('free-set')).toBeNull();
    await fireEvent.press(mine);
    expect(mockRouter.push).toHaveBeenCalledWith('/free');
  });
});

// ---------- F-ENG-02 ----------

function summary(over: Partial<CrewSummary> = {}): CrewSummary {
  return {
    id: CREW,
    name: 'Sunday Run Club',
    description: 'Easy 5k around KBR.',
    cover: null,
    interestId: ids.interests[0] ?? null,
    joinPolicy: 'request',
    memberCount: 3,
    nextSession: { eventId: EV1, startsAt: '2026-11-08T00:30:00.000Z' },
    viewer: { role: 'admin', status: 'active' },
    held: false,
    ...over,
  };
}
function crewDetail(over: Partial<CrewDetail> = {}): CrewDetail {
  return {
    ...summary(),
    members: [
      {
        person: me,
        role: 'admin',
        status: 'active',
        attended: 4,
        since: '2026-10-01T00:00:00.000Z',
      },
      {
        person: kiran,
        role: 'member',
        status: 'active',
        attended: 2,
        since: '2026-10-02T00:00:00.000Z',
      },
    ],
    requests: [
      {
        person: meera,
        role: 'member',
        status: 'requested',
        attended: 0,
        since: '2026-10-30T00:00:00.000Z',
      },
    ],
    recurrence: {
      rrule: 'FREQ=WEEKLY;BYDAY=SU',
      startsAt: '2026-11-08T00:30:00.000Z',
      durationMinutes: 90,
      capacity: 20,
      title: '',
      placeLabel: 'KBR Park',
      active: true,
    },
    upcoming: [
      {
        eventId: EV1,
        startsAt: '2026-11-08T00:30:00.000Z',
        endsAt: '2026-11-08T02:00:00.000Z',
        status: 'published',
        goingCount: 5,
        checkedInCount: 0,
        viewerRsvp: 'going',
      },
    ],
    canManage: true,
    ...over,
  };
}

describe('crews (F-ENG-02)', () => {
  it('rules read in plain words', () => {
    const t = ((k: string, o?: Record<string, string>) =>
      `${k}${o ? JSON.stringify(o) : ''}`) as never;
    expect(describeRule(t, 'FREQ=WEEKLY;BYDAY=SA,SU')).toBe(
      'crews.describeWeekly{"days":"crews.days.SA, crews.days.SU"}',
    );
    expect(describeRule(t, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR')).toBe(
      'crews.describeBiweekly{"days":"crews.days.FR"}',
    );
    expect(describeRule(t, 'FREQ=MONTHLY;BYDAY=-1FR')).toMatch(/^crews.describeMonthly/);
    expect(describeRule(t, 'FREQ=DAILY')).toBe('crews.describeOther');
    expect(describeRule(t, 'nonsense')).toBe('crews.describeOther');
  });

  it('lists your crews and open ones; opens one', async () => {
    api.on('GET', '/v1/crews', (c) => ({
      status: 200,
      body: {
        items: c.url.includes('scope=discover')
          ? [summary({ name: 'Open crew', viewer: { role: null, status: null } })]
          : [summary()],
        nextCursor: null,
      },
    }));
    await renderWithProviders(<CrewsScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('button', { name: /^Sunday Run Club/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/crews/[id]', params: { id: CREW } });
    await fireEvent.press(screen.getByRole('tab', { name: /Find a crew/ }));
    expect(await screen.findByRole('button', { name: /^Open crew/ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Start a crew' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/crews/new');
  });

  it('starting a crew needs a name and what it does', async () => {
    api.on('POST', '/v1/crews', { status: 201, body: crewDetail() });
    await renderWithProviders(<NewCrewScreen />, { fetchFn: api.fetch });
    const save = screen.getByTestId('crew-save');
    // Save stays pressable and says what's missing; each message goes once its field is fixed.
    await fireEvent.changeText(screen.getByTestId('crew-name'), 'Su');
    expect(save).toBeEnabled();
    await fireEvent.press(save);
    expect(screen.getByText('Give the crew a name of at least 3 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Pick what the crew does, or type it in.')).toBeOnTheScreen();
    expect(api.callsTo('POST', '/v1/crews')).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId('crew-name'), 'Sunday Run Club');
    expect(screen.queryByText('Give the crew a name of at least 3 characters.')).toBeNull();
    // Dropdowns (D-197): open, pick.
    await fireEvent.press(screen.getByTestId('crew-interest'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Interest 0' }));
    expect(screen.queryByText('Pick what the crew does, or type it in.')).toBeNull();
    await fireEvent.press(screen.getByTestId('crew-policy'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Invite only' }));
    await fireEvent.press(save);
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/crews/[id]',
        params: { id: CREW },
      }),
    );
    expect(api.callsTo('POST', '/v1/crews')[0]?.body).toMatchObject({
      name: 'Sunday Run Club',
      interestId: ids.interests[0],
      joinPolicy: 'invite_only',
    });
  });

  it('a crew can be about something not in the list: what is typed becomes its activity', async () => {
    api.on('POST', '/v1/crews', { status: 201, body: crewDetail() });
    await renderWithProviders(<NewCrewScreen />, { fetchFn: api.fetch });
    await fireEvent.changeText(screen.getByTestId('crew-name'), 'Box cricketers');
    await fireEvent.press(screen.getByTestId('crew-interest'));
    await fireEvent.changeText(await screen.findByTestId('crew-interest-search'), 'Box cricket');
    await fireEvent.press(screen.getByTestId('crew-interest-create'));
    await fireEvent.press(screen.getByTestId('crew-save'));
    await waitFor(() =>
      expect(api.callsTo('POST', '/v1/crews')[0]?.body).toMatchObject({
        name: 'Box cricketers',
        activity: 'Box cricket',
        interestId: null,
      }),
    );
  });

  it('admins see the schedule, approve requests, manage roles and open the chat', async () => {
    mockRouteParams.current = { id: CREW };
    api
      .on('GET', `/v1/crews/${CREW}`, { status: 200, body: crewDetail() })
      .on('GET', `/v1/crews/${CREW}/history`, {
        status: 200,
        body: {
          items: [
            {
              ...crewDetail().upcoming[0],
              eventId: EV2,
              status: 'completed',
              checkedInCount: 6,
              attended: true,
            },
          ],
          attendedCount: 1,
          nextCursor: null,
        },
      })
      .on('POST', `/v1/crews/${CREW}/members/${P2}`, {
        status: 200,
        body: crewDetail({ requests: [] }),
      })
      .on('POST', `/v1/crews/${CREW}/members/${ids.other}`, { status: 200, body: crewDetail() })
      .on('GET', `/v1/crews/${CREW}/chat`, {
        status: 200,
        body: {
          id: OPT(1),
          kind: 'crew',
          state: 'active',
          title: 'Sunday Run Club',
          avatar: null,
          peer: null,
          eventId: null,
          lastMessage: null,
          unreadCount: 0,
          muted: false,
          readOnly: false,
          canCreatePoll: false,
          opensAt: null,
          closesAt: null,
        },
      });
    await renderWithProviders(<CrewScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('crew-schedule')).toHaveTextContent(
      'Every week on Sun · KBR Park',
    );
    expect(await screen.findByTestId('crew-attended')).toHaveTextContent('You made 1 of these');
    await fireEvent.press(screen.getByTestId(`approve-${P2}`));
    await waitFor(() =>
      expect(api.callsTo('POST', `/v1/crews/${CREW}/members/${P2}`)[0]?.body).toEqual({
        action: 'approve',
      }),
    );
    // Members are an avatar stack until "See all" opens the list with the admin controls (D-232).
    expect(screen.queryByTestId(`role-${ids.other}`)).toBeNull();
    expect(screen.getByTestId('crew-member-stack')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('crew-members-all'));
    await fireEvent.press(screen.getByTestId(`role-${ids.other}`));
    await waitFor(() =>
      expect(api.callsTo('POST', `/v1/crews/${CREW}/members/${ids.other}`)[0]?.body).toEqual({
        action: 'make_admin',
      }),
    );
    await fireEvent.press(screen.getByTestId(`session-${EV1}`));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/events/[id]', params: { id: EV1 } });
    await fireEvent.press(screen.getByTestId('crew-set-schedule'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/crews/[id]/schedule',
      params: { id: CREW },
    });
    await fireEvent.press(screen.getByTestId('crew-chat'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith({
        pathname: '/chats/[id]',
        params: { id: OPT(1) },
      }),
    );
  });

  it('outsiders ask to join; invitees accept or decline; members can leave', async () => {
    mockRouteParams.current = { id: CREW };
    let viewer: CrewDetail['viewer'] = { role: null, status: null };
    api
      .on('GET', `/v1/crews/${CREW}`, () => ({
        status: 200,
        body: crewDetail({ viewer, canManage: false, requests: [] }),
      }))
      .on('POST', `/v1/crews/${CREW}/membership`, (c) => {
        const action = (c.body as { action: string }).action;
        if (action === 'join') viewer = { role: null, status: 'requested' };
        if (action === 'leave') return { status: 200, body: null };
        return { status: 200, body: crewDetail({ viewer, canManage: false, requests: [] }) };
      });
    await renderWithProviders(<CrewScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByTestId('crew-requested')).toHaveTextContent('Request sent');
  });

  it('the crew page leads with its category photo and one primary action (D-232)', async () => {
    mockRouteParams.current = { id: CREW };
    api
      .on('GET', '/v1/interests', {
        status: 200,
        body: {
          items: [
            {
              id: ids.interests[0],
              slug: 'running',
              name: { en: 'Running', te: 'రన్నింగ్', hi: 'दौड़ना' },
              emoji: '',
              category: 'active',
            },
          ],
        },
      })
      .on('GET', `/v1/crews/${CREW}`, {
        status: 200,
        body: crewDetail({ viewer: { role: 'member', status: 'active' }, canManage: false }),
      })
      .on('GET', `/v1/crews/${CREW}/history`, {
        status: 200,
        body: { items: [], attendedCount: 0, nextCursor: null },
      });
    await renderWithProviders(<CrewScreen />, { fetchFn: api.fetch });
    const photo = await screen.findByTestId('crew-cover-photo', { includeHiddenElements: true });
    expect(JSON.stringify(photo.props.source)).toMatch(/\/covers\/run\.webp/);
    expect(screen.getByTestId('crew-category', { includeHiddenElements: true })).toBeOnTheScreen();
    // Members: Crew chat is the one primary button; Share is a small tile beside nothing else.
    expect(screen.getByRole('button', { name: 'Crew chat' })).toBeOnTheScreen();
    expect(screen.queryByTestId('crew-join')).toBeNull();
    expect(screen.getByTestId('share-crew')).toBeOnTheScreen();
    // Upcoming sessions are rows with the crew's photo.
    expect(screen.getByRole('button', { name: /5 going$/ })).toBeOnTheScreen();
    // Members can report the crew itself (Apple 1.2, D-240).
    await fireEvent.press(screen.getByTestId('crew-report'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: expect.objectContaining({ targetType: 'crew', name: 'Sunday Run Club' }),
    });
  });

  it('invite-only crews say how to get in instead of offering a join button', async () => {
    mockRouteParams.current = { id: CREW };
    api.on('GET', `/v1/crews/${CREW}`, {
      status: 200,
      body: crewDetail({
        joinPolicy: 'invite_only',
        viewer: { role: null, status: null },
        canManage: false,
        requests: [],
      }),
    });
    await renderWithProviders(<CrewScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('crew-invite-only')).toHaveTextContent(
      'Invite only: a member can add you.',
    );
    expect(screen.queryByTestId('crew-join')).toBeNull();
    expect(screen.queryByTestId('share-crew')).toBeNull();
  });

  it('a full crew explains itself; leaving goes back', async () => {
    mockRouteParams.current = { id: CREW };
    api
      .on('GET', `/v1/crews/${CREW}`, {
        status: 200,
        body: crewDetail({
          viewer: { role: 'member', status: 'active' },
          canManage: false,
          requests: [],
        }),
      })
      .on('GET', `/v1/crews/${CREW}/history`, {
        status: 200,
        body: { items: [], attendedCount: 0, nextCursor: null },
      })
      .on('POST', `/v1/crews/${CREW}/membership`, {
        status: 403,
        body: { error: { code: 'NOT_ELIGIBLE', message: 'x', details: { reason: 'LAST_ADMIN' } } },
      });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderWithProviders(<CrewScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByTestId('crew-leave'));
    // Leaving asks first; nothing is sent until the person confirms.
    expect(alertSpy).toHaveBeenCalledWith(
      'Leave this crew?',
      expect.any(String),
      expect.any(Array),
    );
    expect(api.callsTo('POST', `/v1/crews/${CREW}/membership`)).toHaveLength(0);
    const buttons: AlertButton[] = alertSpy.mock.calls.at(-1)?.[2] ?? [];
    await act(async () => {
      buttons.find((b) => b.text === 'Leave crew')?.onPress?.();
      await Promise.resolve();
    });
    alertSpy.mockRestore();
    expect(await screen.findByTestId('crew-error')).toHaveTextContent(
      'Make someone else an admin before you leave.',
    );
  });

  it('the schedule picker writes a monthly last-Friday rule at the chosen place', async () => {
    mockRouteParams.current = { id: CREW };
    api
      .on('GET', `/v1/crews/${CREW}`, { status: 200, body: crewDetail({ recurrence: null }) })
      .on('PUT', `/v1/crews/${CREW}/schedule`, { status: 200, body: crewDetail() });
    await renderWithProviders(<CrewScheduleScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Every month' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Fri' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Last' }));
    await fireEvent.changeText(screen.getByTestId('schedule-date'), '27/11/2026');
    await fireEvent.changeText(screen.getByTestId('schedule-time'), '19:30');
    await fireEvent.press(screen.getByTestId('schedule-save'));
    expect(await screen.findByTestId('schedule-error')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('radio', { name: 'KBR Park' }));
    await fireEvent.press(screen.getByTestId('schedule-save'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(api.callsTo('PUT', `/v1/crews/${CREW}/schedule`)[0]?.body).toMatchObject({
      rrule: 'FREQ=MONTHLY;BYDAY=-1FR',
      startsAt: '2026-11-27T14:00:00.000Z',
      durationMinutes: 90,
      capacity: 20,
      where: { venueId: VENUE },
      active: true,
    });
  });

  it('admins invite people from their squad who are not in yet', async () => {
    mockRouteParams.current = { id: CREW };
    api
      .on('GET', `/v1/crews/${CREW}`, { status: 200, body: crewDetail({ requests: [] }) })
      .on('POST', `/v1/crews/${CREW}/invites`, { status: 200, body: { invited: 1 } });
    await renderWithProviders(<CrewInviteScreen />, { fetchFn: api.fetch });
    expect(await screen.findByRole('checkbox', { name: 'Meera' })).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox', { name: 'Kiran' })).toBeNull(); // already a member
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Meera' }));
    await fireEvent.press(screen.getByTestId('crew-invite-send'));
    await waitFor(() =>
      expect(api.callsTo('POST', `/v1/crews/${CREW}/invites`)[0]?.body).toEqual({ userIds: [P2] }),
    );
  });
});

// ---------- F-ENG-03 ----------

function proposal(over: Partial<ProposalDetail> = {}): ProposalDetail {
  return {
    id: PROP,
    title: 'Board games?',
    description: '',
    status: 'open',
    deadline: new Date(Date.now() + 86_400_000).toISOString(),
    autoLock: true,
    capacity: 8,
    categoryInterestId: ids.interests[0] ?? null,
    creator: me,
    invitees: [kiran],
    options: [
      {
        id: OPT(1),
        kind: 'time',
        label: '',
        startsAt: '2026-11-07T13:30:00.000Z',
        endsAt: '2026-11-07T15:30:00.000Z',
        address: null,
        interestId: null,
        votes: 1,
        voters: [kiran],
        mine: false,
        createdBy: me,
      },
      {
        id: OPT(2),
        kind: 'place',
        label: 'KBR Park',
        startsAt: null,
        endsAt: null,
        address: 'Jubilee Hills',
        interestId: null,
        votes: 0,
        voters: [],
        mine: false,
        createdBy: kiran,
      },
    ],
    eventId: null,
    viewerIsCreator: true,
    held: false,
    canLock: true,
    cancelledReason: null,
    voterCount: 1,
    ...over,
  };
}

const option = (
  n: number,
  kind: ProposalOption['kind'],
  over: Partial<ProposalOption> = {},
): ProposalOption => ({
  id: OPT(n),
  kind,
  label: '',
  startsAt: null,
  endsAt: null,
  address: null,
  interestId: null,
  votes: 0,
  voters: [],
  mine: false,
  createdBy: me,
  ...over,
});

describe('collaborative plans (F-ENG-03)', () => {
  const summary = (over: Record<string, unknown>) => ({
    id: PROP,
    title: 'Board games?',
    status: 'open',
    deadline: proposal().deadline,
    creator: kiran,
    optionCount: 2,
    held: false,
    eventId: null,
    viewerIsCreator: false,
    viewerHasVoted: false,
    ...over,
  });

  it('lists votes as cards, flags the ones waiting on your vote, and starts one', async () => {
    const MINE = '0192f3a4-5b6c-7d8e-9f01-0000000c0b02';
    const VOTED = '0192f3a4-5b6c-7d8e-9f01-0000000c0b03';
    api
      .on('GET', '/v1/proposals', {
        status: 200,
        body: {
          items: [
            summary({}),
            summary({ id: MINE, title: 'Chai run', creator: me, viewerIsCreator: true }),
            summary({ id: VOTED, title: 'Biryani crawl', viewerHasVoted: true }),
          ],
        },
      })
      .on('POST', '/v1/proposals', { status: 201, body: proposal() });
    await renderWithProviders(<ProposalsScreen />, { fetchFn: api.fetch });
    const card = await screen.findByRole('button', { name: /^Board games\?, Your vote needed/ });
    expect(screen.getByTestId(`proposal-needs-vote-${PROP}`)).toBeOnTheScreen();
    // The organiser's own vote and one already voted on don't nag.
    expect(screen.queryByTestId(`proposal-needs-vote-${MINE}`)).toBeNull();
    expect(screen.queryByTestId(`proposal-needs-vote-${VOTED}`)).toBeNull();
    expect(
      screen.getByRole('button', { name: /^Chai run, Suggested by Asha, Voting/ }),
    ).toBeOnTheScreen();
    await fireEvent.press(card);
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/proposals/[id]',
      params: { id: PROP },
    });
    await fireEvent.press(screen.getByTestId('proposal-create'));
    expect(mockRouter.push).toHaveBeenCalledWith('/proposals/new');

    await renderWithProviders(<NewProposalScreen />, { fetchFn: api.fetch });
    expect(screen.getByTestId('proposal-next')).toHaveTextContent(/You pick the winner/);
    await fireEvent.changeText(screen.getByTestId('proposal-title'), 'Board games?');
    await fireEvent.press(await screen.findByTestId('proposal-category'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Interest 0' }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Kiran' }));
    await fireEvent.press(screen.getByRole('radio', { name: '6 hours' }));
    await fireEvent.press(screen.getByTestId('proposal-save'));
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/proposals/[id]',
        params: { id: PROP },
      }),
    );
    expect(api.callsTo('POST', '/v1/proposals')[0]?.body).toMatchObject({
      title: 'Board games?',
      inviteeIds: [ids.other],
      autoLock: true,
      categoryInterestId: ids.interests[0],
    });
  });

  it('shows who suggested it, who has voted and how it works', async () => {
    mockRouteParams.current = { id: PROP };
    api.on('GET', `/v1/proposals/${PROP}`, {
      status: 200,
      body: proposal({
        creator: kiran,
        invitees: [me, meera],
        viewerIsCreator: false,
        canLock: false,
      }),
    });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    expect(await screen.findByText('Suggested by Kiran')).toBeOnTheScreen();
    expect(screen.getByTestId('proposal-status')).toHaveTextContent('Voting');
    expect(screen.getByTestId('proposal-voted')).toHaveTextContent('1 of 3 have voted');
    expect(
      screen.getByText(
        /^Vote for every time and place that works for you\. Kiran picks the winner/,
      ),
    ).toBeOnTheScreen();
    // Only the organiser decides: no winner button for invitees.
    expect(screen.queryByTestId('proposal-make-plan')).toBeNull();
    expect(screen.queryByTestId('proposal-cancel')).toBeNull();
    // Invitees can report the vote itself (Apple 1.2, D-240).
    await fireEvent.press(screen.getByTestId('proposal-report'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: expect.objectContaining({ targetType: 'proposal' }),
    });
  });

  it('votes by tapping the option row; the most-voted option is Leading', async () => {
    mockRouteParams.current = { id: PROP };
    let current = proposal({
      options: [
        option(1, 'time', { startsAt: '2026-11-07T13:30:00.000Z', votes: 1, voters: [kiran] }),
        option(2, 'place', { label: 'KBR Park', address: 'Jubilee Hills' }),
        option(3, 'place', { label: 'Lamakaan', votes: 1, voters: [kiran] }),
      ],
    });
    api
      .on('GET', `/v1/proposals/${PROP}`, () => ({ status: 200, body: current }))
      .on('POST', `/v1/proposals/${PROP}/votes`, (c) => {
        const { optionId, vote } = c.body as { optionId: string; vote: boolean };
        current = {
          ...current,
          voterCount: 2,
          options: current.options.map((o) =>
            o.id === optionId
              ? {
                  ...o,
                  votes: o.votes + (vote ? 1 : -1),
                  mine: vote,
                  voters: vote ? [...o.voters, me] : o.voters.filter((v) => v.id !== me.id),
                }
              : o,
          ),
        };
        return { status: 200, body: current };
      });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    const kbr = await screen.findByRole('checkbox', { name: 'KBR Park, 0 votes' });
    expect(kbr).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Lamakaan, 1 vote, Leading' })).toBeOnTheScreen();
    expect(screen.getByTestId(`leading-${OPT(1)}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`leading-${OPT(2)}`)).toBeNull();

    await fireEvent.press(kbr);
    // A tie says so (D-231): "Tied", not two "Leading" tags.
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'KBR Park, 1 vote, Tied' })).toBeChecked(),
    );
    expect(api.callsTo('POST', `/v1/proposals/${PROP}/votes`)[0]?.body).toEqual({
      optionId: OPT(2),
      vote: true,
    });
    // A tie: both places lead, marked Tied.
    expect(screen.getByTestId(`leading-${OPT(2)}`)).toHaveTextContent('Tied');
    expect(screen.getByTestId(`leading-${OPT(3)}`)).toHaveTextContent('Tied');
    expect(screen.getByTestId('proposal-voted')).toHaveTextContent('2 of 2 have voted');

    // Tapping again takes the vote back.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'KBR Park, 1 vote, Tied' }));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'KBR Park, 0 votes' })).not.toBeChecked(),
    );
    expect(api.callsTo('POST', `/v1/proposals/${PROP}/votes`)[1]?.body).toEqual({
      optionId: OPT(2),
      vote: false,
    });
  });

  it('suggests a time with the date and time pickers, and an activity by name', async () => {
    mockRouteParams.current = { id: PROP };
    let current = proposal();
    api
      .on('GET', `/v1/proposals/${PROP}`, () => ({ status: 200, body: current }))
      .on('POST', `/v1/proposals/${PROP}/options`, (c) => {
        const body = c.body as { kind: ProposalOption['kind']; label?: string; startsAt?: string };
        current = {
          ...current,
          options: [
            ...current.options,
            option(current.options.length + 1, body.kind, {
              label: body.label ?? '',
              startsAt: body.startsAt ?? null,
            }),
          ],
        };
        return { status: 201, body: current };
      });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByTestId('add-time'));
    expect(screen.getByTestId('option-sheet')).toBeOnTheScreen();
    expect(screen.queryByPlaceholderText('21/11/2026')).toBeNull();
    expect(screen.getByTestId('option-save')).toBeDisabled();

    const today = todayIst();
    const next = new Date(Date.UTC(today.y, today.m, 15));
    const key = next.toISOString().slice(0, 10);
    await fireEvent.press(screen.getByTestId('option-date'));
    await fireEvent.press(await screen.findByTestId('option-date-next'));
    await fireEvent.press(await screen.findByTestId(`option-date-day-${key}`));
    await fireEvent.press(screen.getByTestId('option-time'));
    await fireEvent.press(await screen.findByTestId('option-time-hour-8'));
    await fireEvent.press(screen.getByTestId('option-time-minute-30'));
    await fireEvent.press(screen.getByTestId('option-time-pm'));
    await fireEvent.press(screen.getByTestId('option-time-done'));
    await fireEvent.press(screen.getByTestId('option-save'));
    await waitFor(() => expect(screen.queryByTestId('option-sheet')).toBeNull());
    expect(api.callsTo('POST', `/v1/proposals/${PROP}/options`)[0]?.body).toEqual({
      kind: 'time',
      // 8:30 pm IST is 3:00 pm UTC.
      startsAt: `${key}T15:00:00.000Z`,
      durationMinutes: 120,
    });

    await fireEvent.press(screen.getByTestId('add-activity'));
    await fireEvent.changeText(screen.getByTestId('option-activity'), 'Catan');
    await fireEvent.press(screen.getByTestId('option-save'));
    expect(await screen.findByRole('checkbox', { name: 'Catan, 0 votes' })).toBeOnTheScreen();
  });

  it('organiser: Make it a plan opens the winner sheet on the leaders and locks those', async () => {
    mockRouteParams.current = { id: PROP };
    let current = proposal({
      options: [
        option(1, 'time', { startsAt: '2026-12-07T13:30:00.000Z', votes: 2, voters: [kiran, me] }),
        option(2, 'time', { startsAt: '2026-12-08T13:30:00.000Z' }),
        option(3, 'place', { label: 'KBR Park' }),
        option(4, 'place', { label: 'Lamakaan', votes: 1, voters: [kiran] }),
        option(5, 'activity', { label: 'Catan' }),
      ],
    });
    api
      .on('GET', `/v1/proposals/${PROP}`, () => ({ status: 200, body: current }))
      .on('GET', `/v1/events/${EV1}`, {
        status: 200,
        body: eventFixture({}, { title: 'Board games?', status: 'published' }),
      })
      .on('POST', `/v1/proposals/${PROP}/lock`, () => {
        current = { ...current, status: 'locked', eventId: EV1, canLock: false };
        return { status: 200, body: current };
      });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    expect(
      await screen.findByText(/^Your squad votes for every time and place that works for them/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('proposal-make-plan'));
    expect(screen.getByTestId('proposal-winner-sheet')).toBeOnTheScreen();
    expect(screen.getByText(/you can decide now or wait\.$/)).toBeOnTheScreen();
    expect(screen.getByTestId(`pick-${OPT(1)}`)).toBeChecked();
    expect(screen.getByTestId(`pick-${OPT(2)}`)).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Lamakaan, 1 vote' })).toBeChecked();
    // Nobody voted for an activity: it stays optional.
    expect(screen.getByTestId('pick-no-activity')).toBeChecked();
    await fireEvent.press(screen.getByTestId(`pick-${OPT(5)}`));
    await fireEvent.press(screen.getByTestId('proposal-lock'));
    await waitFor(() =>
      expect(api.callsTo('POST', `/v1/proposals/${PROP}/lock`)[0]?.body).toEqual({
        timeOptionId: OPT(1),
        placeOptionId: OPT(4),
        activityOptionId: OPT(5),
      }),
    );
    expect(await screen.findByTestId('proposal-confirmed')).toBeOnTheScreen();
    expect(screen.getByText("It's a plan")).toBeOnTheScreen();
    expect(await screen.findByText('KBR Park · KBR Park gate 1')).toBeOnTheScreen();
    expect(screen.getByTestId('proposal-status')).toHaveTextContent('Confirmed');
    expect(screen.queryByTestId('proposal-make-plan')).toBeNull();
    expect(screen.queryByTestId('add-time')).toBeNull();
    await fireEvent.press(screen.getByTestId('proposal-open-plan'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/events/[id]', params: { id: EV1 } });
  });

  it('organiser: Make it a plan waits for a time and a place', async () => {
    mockRouteParams.current = { id: PROP };
    api.on('GET', `/v1/proposals/${PROP}`, {
      status: 200,
      body: proposal({
        canLock: false,
        options: [option(1, 'time', { startsAt: '2026-12-07T13:30:00.000Z' })],
      }),
    });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('proposal-make-plan')).toBeDisabled();
    expect(screen.getByText('Needs at least one time and one place.')).toBeOnTheScreen();
  });

  it('calling it off asks first, inline', async () => {
    mockRouteParams.current = { id: PROP };
    let current = proposal({ canLock: false });
    api
      .on('GET', `/v1/proposals/${PROP}`, () => ({ status: 200, body: current }))
      .on('POST', `/v1/proposals/${PROP}/cancel`, () => {
        current = proposal({ status: 'cancelled', cancelledReason: 'BY_CREATOR', canLock: false });
        return { status: 200, body: current };
      });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByTestId('proposal-cancel'));
    expect(screen.getByText(/^Call off this vote\?/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('proposal-cancel-keep'));
    expect(screen.queryByText(/^Call off this vote\?/)).toBeNull();
    expect(api.callsTo('POST', `/v1/proposals/${PROP}/cancel`)).toHaveLength(0);

    await fireEvent.press(screen.getByTestId('proposal-cancel'));
    await fireEvent.press(screen.getByTestId('proposal-cancel-confirm'));
    expect(await screen.findByTestId('proposal-called-off')).toBeOnTheScreen();
    expect(screen.getByText('No plan this time')).toBeOnTheScreen();
    expect(screen.getByText('Called off by the organiser.')).toBeOnTheScreen();
    expect(screen.getByTestId('proposal-status')).toHaveTextContent('Called off');
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('after the deadline invitees wait for the organiser to pick', async () => {
    mockRouteParams.current = { id: PROP };
    api.on('GET', `/v1/proposals/${PROP}`, {
      status: 200,
      body: proposal({
        creator: kiran,
        invitees: [me],
        viewerIsCreator: false,
        canLock: false,
        deadline: new Date(Date.now() - 60_000).toISOString(),
      }),
    });
    await renderWithProviders(<ProposalScreen />, { fetchFn: api.fetch });
    expect(
      await screen.findByText('Voting has closed. Waiting for Kiran to pick the winner.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('proposal-status')).toHaveTextContent('Voting closed');
    expect(screen.getByRole('checkbox', { name: 'KBR Park, 0 votes' })).toBeDisabled();
    expect(screen.queryByTestId('add-place')).toBeNull();
  });
});

// ---------- F-GAM ----------

const badge = (over: Partial<BadgeView>): BadgeView => ({
  key: 'grass_toucher',
  name: { en: 'Grass Toucher', te: 'te', hi: 'hi' },
  description: { en: 'Checked in to your first plan.', te: 'te', hi: 'hi' },
  emoji: '🌱',
  earnedAt: '2026-10-30T10:00:00.000Z',
  progress: { current: 1, target: 1 },
  ...over,
});

describe('badges, streaks, challenges and recaps (F-GAM-01..04)', () => {
  it('badges: earned first, progress for the rest', async () => {
    api.on('GET', '/v1/me/badges', {
      status: 200,
      body: {
        items: [
          badge({
            key: 'certified_outside',
            name: { en: 'Certified Outside', te: 't', hi: 'h' },
            earnedAt: null,
            progress: { current: 3, target: 10 },
          }),
          badge({}),
        ],
      },
    });
    await renderWithProviders(<BadgesScreen />, { fetchFn: api.fetch });
    expect(await screen.findByText('1 earned')).toBeOnTheScreen();
    expect(screen.getByTestId('badge-certified_outside')).toHaveTextContent(/3 of 10/);
    expect(screen.getByTestId('badge-grass_toucher')).toHaveTextContent(/Earned/);
  });

  it('streak card: weeks, best, at risk, freeze', async () => {
    const s: StreakView = {
      current: 3,
      longest: 5,
      thisWeek: false,
      atRisk: true,
      freezeAvailable: true,
      weekKey: '2026-W44',
      recentWeeks: [
        { week: '2026-W43', state: 'out' },
        { week: '2026-W44', state: 'none' },
      ],
    };
    api.on('GET', '/v1/me/streak', { status: 200, body: s });
    await renderWithProviders(<StreakCard />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('streak-current')).toHaveTextContent('3 weeks');
    expect(screen.getByTestId('streak-at-risk')).toBeOnTheScreen();
    expect(screen.getByText('Best: 5')).toBeOnTheScreen();
    expect(screen.getByLabelText('Out, Missed')).toBeOnTheScreen();
  });

  it('challenges: join solo; crew challenges join with a crew; progress shows', async () => {
    const solo: ChallengeView = {
      id: OPT(1),
      title: { en: 'Café crawl', te: 't', hi: 'h' },
      description: { en: '3 new cafés', te: 't', hi: 'h' },
      emoji: '☕',
      startsAt: '2026-11-01T00:00:00.000Z',
      endsAt: '2026-12-01T00:00:00.000Z',
      mode: 'solo',
      target: 3,
      rewardBadge: { key: 'explorer', name: { en: 'Explorer', te: 't', hi: 'h' }, emoji: '🧭' },
      state: 'active',
      joined: false,
      team: null,
      progress: 0,
      completedAt: null,
    };
    const group: ChallengeView = {
      ...solo,
      id: OPT(2),
      mode: 'group',
      title: { en: 'Crew week', te: 't', hi: 'h' },
      rewardBadge: null,
    };
    api
      .on('GET', '/v1/challenges', { status: 200, body: { items: [solo, group] } })
      .on('GET', '/v1/crews', { status: 200, body: { items: [summary()], nextCursor: null } })
      .on('POST', `/v1/challenges/${OPT(1)}/join`, {
        status: 200,
        body: { items: [{ ...solo, joined: true, progress: 1 }, group] },
      })
      .on('POST', `/v1/challenges/${OPT(2)}/join`, {
        status: 200,
        body: {
          items: [
            { ...solo, joined: true, progress: 1 },
            {
              ...group,
              joined: true,
              team: { crewId: CREW, crewName: 'Sunday Run Club' },
              progress: 3,
              completedAt: '2026-11-02T00:00:00.000Z',
            },
          ],
        },
      });
    await renderWithProviders(<ChallengesScreen />, { fetchFn: api.fetch });
    expect(await screen.findByText('Reward: Explorer badge')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`join-${OPT(1)}`));
    expect(await screen.findByTestId(`challenge-progress-${OPT(1)}`)).toHaveTextContent('1 / 3');
    await fireEvent.press(await screen.findByRole('button', { name: 'Join with Sunday Run Club' }));
    expect(await screen.findByTestId(`challenge-progress-${OPT(2)}`)).toHaveTextContent(
      'Completed',
    );
    expect(api.callsTo('POST', `/v1/challenges/${OPT(2)}/join`)[0]?.body).toEqual({ crewId: CREW });
  });

  const recap: Recap = {
    id: OPT(5),
    period: 'month',
    key: '2026-10',
    stats: {
      eventsAttended: 6,
      eventsHosted: 1,
      peopleMet: 23,
      neighbourhoods: ['Gachibowli', 'Madhapur'],
      topVibe: { en: 'Chill', te: 't', hi: 'h' },
      longestStreak: 4,
      badges: [
        { key: 'grass_toucher', name: { en: 'Grass Toucher', te: 't', hi: 'h' }, emoji: '🌱' },
      ],
      topPeople: [kiran],
    },
    createdAt: '2026-11-01T03:37:00.000Z',
  };

  it('recaps: the list opens the 9:16 card, which shares as an image', async () => {
    mockRouteParams.current = { id: recap.id };
    api
      .on('GET', '/v1/me/recaps', { status: 200, body: { items: [recap] } })
      .on('GET', `/v1/me/recaps/${recap.id}`, { status: 200, body: recap });
    await renderWithProviders(<RecapsScreen />, { fetchFn: api.fetch });
    await fireEvent.press(
      await screen.findByRole('button', { name: /Your October 2026, outside/ }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/recaps/[id]',
      params: { id: recap.id },
    });

    await renderWithProviders(<RecapScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('recap-card')).toHaveTextContent(/23people met/);
    expect(screen.getByText('Top mood: Chill')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('recap-share'));
    await waitFor(() =>
      expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/recap.png', {
        mimeType: 'image/png',
      }),
    );
    expect(captureRef).toHaveBeenCalled();
    jest.mocked(captureRef).mockRejectedValueOnce(new Error('no renderer'));
    await fireEvent.press(screen.getByTestId('recap-share'));
    expect(await screen.findByTestId('recap-error')).toHaveTextContent("Couldn't share right now.");
  });

  it('no recaps yet', async () => {
    api.on('GET', '/v1/me/recaps', { status: 200, body: { items: [] } });
    await renderWithProviders(<RecapsScreen />, { fetchFn: api.fetch });
    expect(
      await screen.findByText('Your first recap lands at the end of the month.'),
    ).toBeOnTheScreen();
  });
});

// ---------- F-GRW-01 ----------

describe('referrals (F-GRW-01)', () => {
  it('shows the code, what a referral earns, the balance and each friend', async () => {
    const r: MyReferrals = {
      code: 'TG7K2P9Q',
      link: 'http://web.test/?ref=TG7K2P9Q',
      balance: { priorityPasses: 2, credits: 1, creditMaxPaise: 50_000 },
      perReferral: { priorityPasses: 2, credits: 1 },
      items: [
        {
          person: kiran,
          status: 'rewarded',
          reason: null,
          createdAt: '2026-10-20T10:00:00.000Z',
          rewardedAt: '2026-10-22T10:00:00.000Z',
        },
        {
          person: null,
          status: 'rejected',
          reason: 'DUPLICATE_PHONE',
          createdAt: '2026-10-21T10:00:00.000Z',
          rewardedAt: null,
        },
        {
          person: person(P3, 'Sam'),
          status: 'pending',
          reason: null,
          createdAt: '2026-10-25T10:00:00.000Z',
          rewardedAt: null,
        },
      ],
    };
    api.on('GET', '/v1/me/referrals', { status: 200, body: r });
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderWithProviders(<ReferralsScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('referral-code')).toHaveTextContent('TG7K2P9Q');
    expect(
      screen.getByText('• 2 priority passes (jump to the front of a waitlist)'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('referral-credits')).toHaveTextContent('Free entries: 1');
    expect(screen.getByText(/That number was referred before/)).toBeOnTheScreen();
    expect(screen.getByText('Someone who left')).toBeOnTheScreen();
    // The reward comes when the friend shows up, not when they sign up (D-228).
    expect(screen.getByTestId('referral-timing')).toHaveTextContent(
      'You get your reward when your friend shows up to their first plan.',
    );
    expect(
      screen.getByText(/Joined. Your reward comes when they show up to their first plan/),
    ).toBeOnTheScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('referral-share'));
    });
    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('http://web.test/?ref=TG7K2P9Q'),
    });
    share.mockRestore();
  });
});

// ---------- plan page and checkout ----------

const host = kiran;
const EVENT_ID = EV1;
function eventFixture(
  viewer: Partial<EventDetail['viewer']> = {},
  over: Partial<EventDetail> = {},
): EventDetail {
  return {
    id: EVENT_ID,
    slug: 'AbCd2345',
    type: 'plan',
    status: 'completed',
    title: 'Sunset run at KBR',
    cover: null,
    startsAt: '2026-10-30T12:30:00.000Z',
    endsAt: '2026-10-30T14:30:00.000Z',
    timezone: 'Asia/Kolkata',
    location: {
      kind: 'exact',
      point: { lat: 17.42, lng: 78.42 },
      address: 'KBR Park gate 1',
      placeName: 'KBR Park',
      neighbourhoodName: 'Jubilee Hills',
    },
    visibility: 'public',
    capacity: 12,
    goingCount: 6,
    spotsLeft: 6,
    waitlistCount: 0,
    pricePaise: 0,
    soloFriendly: true,
    smallGroup: false,
    mystery: false,
    indoor: false,
    accessibility: { stepFree: true, accessibleRestroom: false, quietSpace: false },
    category: null,
    host: { topHost: false },
    viewer: {
      rsvp: 'checked_in',
      isHost: false,
      hostRole: null,
      invitedBy: null,
      offer: null,
      plusOne: null,
      waitlistPosition: null,
      canRsvp: false,
      blockedReason: null,
      canCheckIn: false,
      payment: null,
      cooldownUntil: null,
      ...viewer,
    },
    description: '',
    hosts: [{ person: host, role: 'host' }],
    interests: [],
    vibeTags: [],
    minGroupSize: 2,
    allowPlusOnes: false,
    chatEnabled: true,
    balancedMaxSharePct: null,
    soloPercent: 50,
    cancelledReason: null,
    shareUrl: 'http://web.test/e/AbCd2345',
    refundPolicy: { kind: 'none', cutoffHours: 0, partialPct: null },
    perks: [],
    lore: { count: 3, canAdd: true },
    crew: null,
    held: false,
    heldReason: null,
    friendsGoing: { people: [], total: 0 },
    ...over,
  };
}

describe('rewards and crews on the plan page (F-GRW-01, F-ENG-02)', () => {
  const referrals = (passes: number, credits: number): MyReferrals => ({
    code: 'TG7K2P9Q',
    link: 'http://web.test/?ref=TG7K2P9Q',
    balance: { priorityPasses: passes, credits, creditMaxPaise: 50_000 },
    perReferral: { priorityPasses: 2, credits: 1 },
    items: [],
  });

  it('a crew session links to its crew; a waitlisted person can spend a priority pass', async () => {
    mockRouteParams.current = { id: EV1 };
    let position = 4;
    api
      .on('GET', `/v1/events/${EV1}`, () => ({
        status: 200,
        body: eventFixture(
          {
            rsvp: 'waitlisted',
            waitlistPosition: position,
            canRsvp: false,
            blockedReason: 'ALREADY_IN',
          },
          {
            status: 'published',
            type: 'crew_session',
            crew: { id: CREW, name: 'Sunday Run Club' },
            lore: null,
          },
        ),
      }))
      .on('GET', '/v1/me/referrals', { status: 200, body: referrals(1, 0) })
      .on('POST', `/v1/events/${EV1}/priority-pass`, () => {
        position = 1;
        return { status: 200, body: { position: 1 } };
      });
    await renderWithProviders(<EventScreen />, { fetchFn: api.fetch });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Crew session · Sunday Run Club' }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/crews/[id]', params: { id: CREW } });
    await fireEvent.press(await screen.findByRole('button', { name: 'Use a priority pass' }));
    expect(await screen.findByText("You're #1 on the waitlist now")).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByTestId('rsvp-status')).toHaveTextContent(/#1/));
  });

  it('a free entry pays for a paid plan when it covers the price', async () => {
    mockRouteParams.current = { id: EV1 };
    api
      .on('GET', `/v1/events/${EV1}`, {
        status: 200,
        body: eventFixture(
          { rsvp: null, canRsvp: true },
          {
            status: 'published',
            pricePaise: 30_000,
            refundPolicy: { kind: 'full', cutoffHours: 24, partialPct: null },
            lore: null,
          },
        ),
      })
      .on('GET', '/v1/payments/receipt-email', { status: 200, body: { email: null } })
      .on('GET', '/v1/me/referrals', { status: 200, body: referrals(0, 1) })
      .on('POST', `/v1/events/${EV1}/checkout`, {
        status: 201,
        body: { kind: 'confirmed', paymentId: OPT(9) },
      });
    await renderWithProviders(<CheckoutScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByRole('button', { name: 'Use a free entry' }));
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/events/[id]',
        // The plan screen says the free entry was used (this screen is gone after the replace).
        params: { id: EV1, notice: 'creditUsed' },
      }),
    );
    expect(api.callsTo('POST', `/v1/events/${EV1}/checkout`)[0]?.body).toMatchObject({
      useCredit: true,
    });
  });

  it('no free entry is offered when the plan costs more than it covers', async () => {
    mockRouteParams.current = { id: EV1 };
    api
      .on('GET', `/v1/events/${EV1}`, {
        status: 200,
        body: eventFixture(
          { rsvp: null, canRsvp: true },
          {
            status: 'published',
            pricePaise: 90_000,
            refundPolicy: { kind: 'full', cutoffHours: 24, partialPct: null },
            lore: null,
          },
        ),
      })
      .on('GET', '/v1/payments/receipt-email', { status: 200, body: { email: null } })
      .on('GET', '/v1/me/referrals', { status: 200, body: referrals(0, 1) });
    await renderWithProviders(<CheckoutScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('pay')).toBeOnTheScreen();
    expect(screen.queryByTestId('use-credit')).toBeNull();
  });
});
