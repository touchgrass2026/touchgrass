import { PayoutDetailsBody } from '@touchgrass/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Chip,
  ErrorState,
  LoadingState,
  Screen,
  Text,
  TextField,
} from '../../../components/ui';
import {
  useHostEarnings,
  usePayoutDetails,
  useSetPayoutDetails,
} from '../../../src/features/payments/api';
import { errorMessage } from '../../../src/lib/errors';

type Kind = 'bank' | 'upi';

/**
 * Payout details (D-236): a bank account (holder, number twice, IFSC) or a UPI ID; PAN and email only when
 * Cashfree Easy Split pays hosts automatically. Saved sealed on the server and shown masked; changing them
 * while a payout waits holds it for our team (the screen says so).
 */
export default function PayoutDetailsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const current = usePayoutDetails();
  const earnings = useHostEarnings();
  const save = useSetPayoutDetails();
  const [kind, setKind] = useState<Kind>('bank');
  const [form, setForm] = useState({
    holderName: '',
    accountNumber: '',
    confirm: '',
    ifsc: '',
    upiId: '',
    pan: '',
    email: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  if (current.isPending || earnings.isPending) return <LoadingState />;
  if (current.isError)
    return (
      <ErrorState
        message={errorMessage(t, current.error) ?? undefined}
        onRetry={() => void current.refetch()}
      />
    );
  const needsKyc = earnings.data?.needsVendorKyc === true;
  const existing = current.data.details;
  const set = (k: keyof typeof form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
  };
  const submit = async (): Promise<void> => {
    setFormError(null);
    if (
      kind === 'bank' &&
      form.accountNumber.replace(/\s/g, '') !== form.confirm.replace(/\s/g, '')
    ) {
      setErrors({ confirm: t('hosting.accountMismatch') });
      return;
    }
    const kyc = needsKyc ? { pan: form.pan, email: form.email } : {};
    const parsed = PayoutDetailsBody.safeParse(
      kind === 'bank'
        ? {
            kind,
            holderName: form.holderName,
            accountNumber: form.accountNumber,
            ifsc: form.ifsc,
            ...kyc,
          }
        : { kind, holderName: form.holderName, upiId: form.upiId, ...kyc },
    );
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync(parsed.data);
      router.back();
    } catch (err) {
      setFormError(errorMessage(t, err));
    }
  };
  const field = (
    k: keyof typeof form,
    label: string,
    opts: {
      hint?: string;
      numeric?: boolean;
      caps?: 'none' | 'characters' | 'words';
      email?: boolean;
    } = {},
  ) => (
    <TextField
      label={label}
      value={form[k]}
      onChangeText={set(k)}
      error={errors[k] ?? null}
      hint={opts.hint}
      autoCapitalize={opts.caps ?? 'none'}
      autoCorrect={false}
      keyboardType={opts.numeric ? 'number-pad' : opts.email ? 'email-address' : 'default'}
      testID={`payout-${k}`}
    />
  );
  return (
    <Screen testID="payout-details-screen">
      <Text variant="title" accessibilityRole="header">
        {t('hosting.payoutMethod')}
      </Text>
      <Text tone="muted">{t('hosting.payoutMethodBody')}</Text>
      {existing ? (
        <Text tone="muted" testID="payout-change-warning">
          {t('hosting.changeWarning')}
        </Text>
      ) : null}
      <View style={styles.kinds} accessibilityRole="radiogroup">
        {(['bank', 'upi'] as const).map((k) => (
          <Chip
            key={k}
            kind="radio"
            label={t(`hosting.methodKinds.${k}`)}
            selected={kind === k}
            onToggle={() => {
              setKind(k);
              setErrors({});
            }}
            testID={`payout-kind-${k}`}
          />
        ))}
      </View>
      {field('holderName', t('hosting.holderName'), { caps: 'words' })}
      {kind === 'bank' ? (
        <>
          {field('accountNumber', t('hosting.accountNumber'), { numeric: true })}
          {field('confirm', t('hosting.confirmAccountNumber'), { numeric: true })}
          {field('ifsc', t('hosting.ifsc'), { hint: t('hosting.ifscHint'), caps: 'characters' })}
        </>
      ) : (
        field('upiId', t('hosting.upiId'), { hint: t('hosting.upiHint') })
      )}
      {needsKyc ? (
        <>
          {field('pan', t('hosting.pan'), { hint: t('hosting.panHint'), caps: 'characters' })}
          {field('email', t('hosting.payoutEmail'), { email: true })}
        </>
      ) : null}
      {formError ? (
        <Text tone="danger" accessibilityLiveRegion="assertive">
          {formError}
        </Text>
      ) : null}
      <Button
        label={t('hosting.savePayoutMethod')}
        loading={save.isPending}
        onPress={() => void submit()}
        testID="payout-save"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ kinds: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' } });
