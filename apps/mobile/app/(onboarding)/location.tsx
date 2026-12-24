import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { OnboardingStep } from '../../components/OnboardingStep';
import { ME_KEY, useCompleteOnboarding, useRecordConsent } from '../../src/features/me/api';
import {
  PERMISSION_CONSENT_VERSION,
  requestLocationPermission,
} from '../../src/features/permissions';
import { ApiError } from '../../src/lib/api-client';
import { errorMessage } from '../../src/lib/errors';

/** Last step: records the location decision and completes onboarding (account becomes active). */
export default function LocationStep() {
  const { t } = useTranslation();
  const consent = useRecordConsent();
  const complete = useCompleteOnboarding();
  const router = useRouter();
  const queryClient = useQueryClient();
  const finish = useMutation({
    mutationFn: async () => {
      // Always the system prompt (Apple 5.1.1(iv)): whatever the answer, the flow goes on.
      const granted = await requestLocationPermission();
      await consent.mutateAsync({ kind: 'location', granted, version: PERMISSION_CONSENT_VERSION });
      await complete.mutateAsync();
    },
    // A required step is still missing (name, photo, birthday...): go back to it instead of stopping here.
    onError: async (err) => {
      if (!(err instanceof ApiError) || err.code !== 'ONBOARDING_INCOMPLETE') return;
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      router.replace('/start');
    },
  });
  return (
    <OnboardingStep
      step="location"
      title={t('onboarding.locationTitle')}
      body={t('onboarding.locationBody')}
      primaryLabel={t('common.continue')}
      loading={finish.isPending}
      error={errorMessage(t, finish.error)}
      onPrimary={() => {
        finish.mutate();
      }}
    />
  );
}
