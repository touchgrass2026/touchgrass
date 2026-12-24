import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../components/ui';

/** Any link the app doesn't know (an old share, a typo) lands here instead of the router's debug screen. */
export default function NotFound() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen testID="screen-not-found">
      <Stack.Screen options={{ headerShown: false }} />
      <EmptyState
        title={t('share.linkNotFoundTitle')}
        body={t('share.linkNotFoundBody')}
        actionLabel={t('share.linkNotFoundAction')}
        onAction={() => {
          router.replace('/');
        }}
      />
    </Screen>
  );
}
