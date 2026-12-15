import type { PayoutDetailsView } from '@touchgrass/shared';
import { useTranslation } from 'react-i18next';
import { Button, Card, Text } from '../ui';

/** The host's payout method, masked, with add / change (D-236). */
export function PayoutMethodCard({
  details,
  onEdit,
}: {
  details: PayoutDetailsView | null;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card testID="payout-method-card">
      <Text variant="heading" accessibilityRole="header">
        {t('hosting.payoutMethod')}
      </Text>
      <Text tone={details ? 'default' : 'muted'} testID="payout-method">
        {details
          ? t('hosting.payoutMethodMasked', {
              kind: t(`hosting.methodKinds.${details.kind}`),
              masked: details.masked,
              name: details.holderName,
            })
          : t('hosting.noPayoutMethod')}
      </Text>
      {details?.vendorStatus ? (
        <Text
          tone={details.vendorStatus === 'rejected' ? 'danger' : 'muted'}
          testID="vendor-status"
        >
          {t(`hosting.vendorStatuses.${details.vendorStatus}`)}
        </Text>
      ) : null}
      <Text tone="muted">{t('hosting.payoutMethodBody')}</Text>
      <Button
        label={details ? t('hosting.editPayoutMethod') : t('hosting.addPayoutMethod')}
        variant={details ? 'tertiary' : 'secondary'}
        onPress={onEdit}
        testID="edit-payout-method"
      />
    </Card>
  );
}
