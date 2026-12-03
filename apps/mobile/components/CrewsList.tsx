import type { CrewListQuery } from '@touchgrass/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCrews } from '../src/features/engagement/api';
import { formatWhen } from '../src/features/events/format';
import { useIsOffline } from '../src/hooks/use-is-offline';
import { errorMessage } from '../src/lib/errors';
import { SegmentedTabs } from './SegmentedTabs';
import { Button, EmptyState, ErrorState, ListRow, LoadingState, OfflineState } from './ui';

/**
 * Crews (F-ENG-02): yours (including invites and requests) and open crews in your city, with a way to start
 * one. Shown on the Crews screen and inline in the Squad tab's Crews section (D-230).
 */
export function CrewsList({ scopeTestIDPrefix }: { scopeTestIDPrefix?: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const offline = useIsOffline();
  const [scope, setScope] = useState<CrewListQuery['scope']>('mine');
  const q = useCrews(scope);
  return (
    <>
      <SegmentedTabs<CrewListQuery['scope']>
        tabs={[
          { key: 'mine', label: t('crews.mine') },
          { key: 'discover', label: t('crews.discover') },
        ]}
        value={scope}
        onChange={setScope}
        testIDPrefix={scopeTestIDPrefix}
      />
      <Button
        label={t('crews.create')}
        variant="secondary"
        onPress={() => {
          router.push('/crews/new');
        }}
        testID="crew-create"
      />
      {q.isPending ? (
        <LoadingState />
      ) : q.isError ? (
        offline ? (
          <OfflineState onRetry={() => void q.refetch()} />
        ) : (
          <ErrorState
            message={errorMessage(t, q.error) ?? undefined}
            onRetry={() => void q.refetch()}
          />
        )
      ) : q.data.items.length === 0 ? (
        <EmptyState title={scope === 'mine' ? t('crews.empty') : t('crews.discoverEmpty')} />
      ) : (
        q.data.items.map((c) => (
          <ListRow
            key={c.id}
            label={c.name}
            detail={[
              t('crews.members', { count: c.memberCount }),
              c.viewer.status === 'invited'
                ? t('crews.invited')
                : c.viewer.status === 'requested'
                  ? t('crews.requested')
                  : null,
              c.nextSession ? formatWhen(c.nextSession.startsAt, i18n.language) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => {
              router.push({ pathname: '/crews/[id]', params: { id: c.id } });
            }}
            stacked
            testID={`crew-${c.id}`}
          />
        ))
      )}
    </>
  );
}
