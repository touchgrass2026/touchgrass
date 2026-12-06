import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../src/theme/theme';
import { Icon, type GlyphIcon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
  disabled?: boolean;
  /** "radio" for single choice groups, "checkbox" for multi-select. */
  kind?: 'checkbox' | 'radio';
  /** A small leading glyph (categories). */
  icon?: GlyphIcon;
  testID?: string;
}

/** How tall the chip looks; the pressable around it still meets the platform touch target. */
export const CHIP_HEIGHT = 34;

/**
 * Selectable chip for interests, vibes, quick filters and single-choice lists (D-231): compact, one line, a
 * 10 pt corner (not a pill, so it never reads as a button). Unselected sits on the raised surface with a hairline,
 * selected is neutral ink (D-233), never the lime, which is kept for each screen's one primary action. The visible chip is 34 pt tall; its pressable keeps the 44/48 pt
 * target around it.
 */
export function Chip({
  label,
  selected,
  onToggle,
  disabled = false,
  kind = 'checkbox',
  icon,
  testID,
}: ChipProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const fg = selected ? theme.colors.onSelected : theme.colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={kind}
      accessibilityLabel={label}
      accessibilityHint={t('a11y.toggleHint')}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onToggle}
      style={[styles.target, { minHeight: theme.minTouchTarget }]}
    >
      <View
        style={[
          styles.chip,
          {
            minHeight: CHIP_HEIGHT,
            borderRadius: theme.radii.chip,
            backgroundColor: selected ? theme.colors.selected : theme.colors.surfaceRaised,
            borderColor: selected ? theme.colors.selected : theme.colors.hairline,
            opacity: disabled && !selected ? 0.5 : 1,
          },
        ]}
      >
        {icon ? <Icon icon={icon} size={15} color={fg} /> : null}
        <Text
          variant="label"
          numberOfLines={1}
          style={{ color: fg, fontWeight: selected ? '600' : '500' }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { justifyContent: 'center' },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
