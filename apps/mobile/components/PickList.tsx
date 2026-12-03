import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../src/theme/theme';
import { Check } from './icons';
import { Chip, type GlyphIcon, Icon, Text, TextField, Pressable } from './ui';

export interface PickOption {
  id: string;
  label: string;
  /** Small text on the right (e.g. "Waitlist"). */
  detail?: string;
  /** Options with the same group sit under one heading, in the order groups first appear. */
  group?: string;
  /** A leading glyph (categories, D-231). */
  icon?: GlyphIcon;
}

export interface PickListProps {
  label: string;
  options: PickOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  mode: 'single' | 'multi';
  max?: number;
  testIDPrefix?: string;
  searchLabel?: string;
  /** Shown when the search matches nothing. */
  emptyText?: string;
  /** Lists longer than this get a search box. */
  searchFrom?: number;
  /**
   * When set, a search that matches no option exactly offers "Use “…”": what was typed becomes the choice
   * (D-197). Called with the trimmed text.
   */
  onCreate?: (text: string) => void;
  /** `chips`: each group as a wrap of compact chips instead of rows (long multi-picks like interests, D-231). */
  display?: 'rows' | 'chips';
}

const fold = (s: string): string => s.toLocaleLowerCase().normalize('NFKD');

/**
 * One choice per row, with search for long lists (D-182): calmer than a wall of chips when there are
 * dozens of cities or interests. Single (radio) or multi (checkbox) selection with an optional maximum.
 */
export function PickList({
  label,
  options,
  selected,
  onChange,
  mode,
  max,
  testIDPrefix = 'pick',
  searchLabel,
  emptyText,
  searchFrom = 9,
  onCreate,
  display = 'rows',
}: PickListProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const atMax = max !== undefined && selected.length >= max;
  const searchable = options.length >= searchFrom;

  const groups = useMemo(() => {
    const q = fold(query.trim());
    const shown = q ? options.filter((o) => fold(o.label).includes(q)) : options;
    const out: { name: string | null; items: PickOption[] }[] = [];
    for (const o of shown) {
      const name = o.group ?? null;
      const g = out.find((x) => x.name === name);
      if (g) g.items.push(o);
      else out.push({ name, items: [o] });
    }
    return out;
  }, [options, query]);

  const typed = query.trim();
  const canCreate =
    onCreate !== undefined &&
    typed.length >= 2 &&
    !options.some((o) => fold(o.label) === fold(typed));

  return (
    <View style={styles.wrap}>
      {searchable ? (
        <TextField
          label={searchLabel ?? t('common.search')}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
          testID={`${testIDPrefix}-search`}
        />
      ) : null}
      {display === 'chips' ? (
        <View
          accessibilityRole={mode === 'single' ? 'radiogroup' : 'list'}
          accessibilityLabel={label}
          style={styles.wrap}
        >
          {groups.length === 0 ? (
            <Text tone="muted" testID={`${testIDPrefix}-empty`}>
              {emptyText ?? t('common.noMatches')}
            </Text>
          ) : null}
          {groups.map((g, gi) => (
            <View key={g.name ?? `group-${String(gi)}`} style={styles.chipGroup}>
              {g.name ? (
                <Text variant="overline" tone="muted" accessibilityRole="header">
                  {g.name}
                </Text>
              ) : null}
              <View style={styles.chips}>
                {g.items.map((o) => {
                  const isSelected = selected.includes(o.id);
                  return (
                    <Chip
                      key={o.id}
                      label={o.label}
                      icon={o.icon}
                      kind={mode === 'single' ? 'radio' : 'checkbox'}
                      selected={isSelected}
                      disabled={!isSelected && mode === 'multi' && atMax}
                      onToggle={() => {
                        if (mode === 'single') onChange([o.id]);
                        else
                          onChange(
                            isSelected ? selected.filter((x) => x !== o.id) : [...selected, o.id],
                          );
                      }}
                      testID={`${testIDPrefix}-${o.id}`}
                    />
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View
          accessibilityRole={mode === 'single' ? 'radiogroup' : 'list'}
          accessibilityLabel={label}
          style={[
            styles.list,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          {canCreate ? (
            <Pressable
              testID={`${testIDPrefix}-create`}
              accessibilityRole="button"
              accessibilityLabel={t('common.useTyped', { text: typed })}
              onPress={() => {
                onCreate(typed);
                setQuery('');
              }}
              style={[styles.row, { minHeight: theme.minTouchTarget + 4 }]}
            >
              <Text style={styles.grow} tone="primary" numberOfLines={2}>
                {t('common.useTyped', { text: typed })}
              </Text>
            </Pressable>
          ) : null}
          {groups.length === 0 && !canCreate ? (
            <Text tone="muted" style={styles.empty} testID={`${testIDPrefix}-empty`}>
              {emptyText ?? t('common.noMatches')}
            </Text>
          ) : null}
          {groups.map((g, gi) => (
            <View key={g.name ?? `group-${String(gi)}`}>
              {g.name ? (
                <Text
                  variant="overline"
                  tone="muted"
                  accessibilityRole="header"
                  style={[styles.heading, { backgroundColor: theme.colors.surfaceAlt }]}
                >
                  {g.name}
                </Text>
              ) : null}
              {g.items.map((o, i) => {
                const isSelected = selected.includes(o.id);
                const disabled = !isSelected && mode === 'multi' && atMax;
                return (
                  <Pressable
                    key={o.id}
                    testID={`${testIDPrefix}-${o.id}`}
                    accessibilityRole={mode === 'single' ? 'radio' : 'checkbox'}
                    accessibilityLabel={o.detail ? `${o.label}, ${o.detail}` : o.label}
                    accessibilityHint={t('a11y.toggleHint')}
                    accessibilityState={{ checked: isSelected, disabled }}
                    disabled={disabled}
                    onPress={() => {
                      if (mode === 'single') onChange([o.id]);
                      else
                        onChange(
                          isSelected ? selected.filter((s) => s !== o.id) : [...selected, o.id],
                        );
                    }}
                    style={[
                      styles.row,
                      {
                        minHeight: theme.minTouchTarget + 4,
                        borderTopColor: theme.colors.border,
                        borderTopWidth:
                          i === 0 && !g.name && gi === 0 ? 0 : StyleSheet.hairlineWidth,
                        opacity: disabled ? 0.45 : 1,
                      },
                    ]}
                  >
                    {o.icon ? (
                      <Icon icon={o.icon} size={18} color={theme.colors.textMuted} />
                    ) : null}
                    <Text style={styles.grow} numberOfLines={2}>
                      {o.label}
                    </Text>
                    {o.detail ? (
                      <Text variant="caption" tone="muted">
                        {o.detail}
                      </Text>
                    ) : null}
                    <View
                      style={[
                        styles.mark,
                        {
                          borderRadius: mode === 'single' ? theme.radii.pill : 6,
                          // Neutral ink for a choice made, not the lime (D-231).
                          borderColor: isSelected
                            ? theme.colors.selected
                            : theme.colors.inputBorder,
                          backgroundColor: isSelected ? theme.colors.selected : 'transparent',
                        },
                      ]}
                    >
                      {isSelected ? (
                        <Icon icon={Check} size={14} color={theme.colors.onSelected} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  list: { borderWidth: 1, overflow: 'hidden' },
  heading: { paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  grow: { flexGrow: 1, flexShrink: 1 },
  mark: { width: 22, height: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 14 },
  chipGroup: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
});
