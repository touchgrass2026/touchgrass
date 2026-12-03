import { ScrollView, StyleSheet, View } from 'react-native';
import { Chip, type GlyphIcon } from './ui';

export interface ChipOption {
  id: string;
  label: string;
  disabled?: boolean;
  icon?: GlyphIcon;
}

export interface ChipGroupProps {
  label: string;
  options: ChipOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  mode: 'single' | 'multi';
  max?: number;
  testIDPrefix?: string;
  /** One sideways-scrolling row instead of wrapping lines (long lists like categories). */
  scroll?: boolean;
}

/** Accessible single (radio) or multi (checkbox) selection of chips with an optional maximum. */
export function ChipGroup({
  label,
  options,
  selected,
  onChange,
  mode,
  max,
  testIDPrefix = 'chip',
  scroll = false,
}: ChipGroupProps) {
  const atMax = max !== undefined && selected.length >= max;
  const group = (
    <View
      accessibilityRole={mode === 'single' ? 'radiogroup' : 'list'}
      accessibilityLabel={label}
      style={scroll ? styles.row : styles.wrap}
    >
      {options.map((o) => {
        const isSelected = selected.includes(o.id);
        return (
          <Chip
            key={o.id}
            label={o.label}
            icon={o.icon}
            kind={mode === 'single' ? 'radio' : 'checkbox'}
            selected={isSelected}
            disabled={o.disabled === true || (!isSelected && mode === 'multi' && atMax)}
            onToggle={() => {
              if (mode === 'single') onChange([o.id]);
              else onChange(isSelected ? selected.filter((s) => s !== o.id) : [...selected, o.id]);
            }}
            testID={`${testIDPrefix}-${o.id}`}
          />
        );
      })}
    </View>
  );
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroller}>
      {group}
    </ScrollView>
  ) : (
    group
  );
}

const styles = StyleSheet.create({
  // Chips carry their own touch-target padding, so wrapped lines need no extra gap between them.
  wrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  row: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  scroller: { flexGrow: 0 },
});
