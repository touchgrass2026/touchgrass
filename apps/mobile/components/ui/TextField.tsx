import { useTranslation } from 'react-i18next';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { fontFamilyFor } from '../../src/theme/fonts';
import { useTheme } from '../../src/theme/theme';
import { Text } from './Text';

export interface TextFieldProps extends TextInputProps {
  label: string;
  /** Keep the label for screen readers only, where the screen's title already says it (D-231). */
  hideLabel?: boolean;
  hint?: string;
  error?: string | null;
}

/** Labelled input: visible label, hint and error, all exposed to screen readers. */
export function TextField({
  label,
  hideLabel = false,
  hint,
  error,
  style,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  const { i18n } = useTranslation();
  return (
    <View style={styles.wrap}>
      {hideLabel ? null : (
        <Text variant="overline" tone="muted">
          {label}
        </Text>
      )}
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ disabled: rest.editable === false }}
        placeholderTextColor={theme.colors.textFaint}
        maxFontSizeMultiplier={2}
        style={[
          theme.typography.body,
          styles.input,
          {
            minHeight: FIELD_HEIGHT,
            color: theme.colors.text,
            backgroundColor: theme.colors.surfaceAlt,
            fontFamily: fontFamilyFor(theme.typography.body.fontWeight, {
              language: i18n.language,
            }),
            borderColor: error ? theme.colors.danger : theme.colors.inputBorder,
            borderRadius: theme.radii.md,
          },
          style,
        ]}
        {...rest}
      />
      {hint && !error ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
      {error ? (
        <Text
          variant="caption"
          tone="danger"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const FIELD_HEIGHT = 46;

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  input: { borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 11 },
});
