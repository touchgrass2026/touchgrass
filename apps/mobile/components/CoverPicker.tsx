import {
  type CategoryLike,
  type CoverPhotoName,
  coverPhotoFor,
  media,
  suggestedCoverPhotos,
} from '@touchgrass/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { stockCoverUrl } from '../src/features/events/cover';
import {
  GifTooLargeError,
  pickCover,
  uploadImage,
  waitUntilReady,
} from '../src/features/media/upload';
import { useApi } from '../src/providers/api-context';
import { useTheme } from '../src/theme/theme';
import { Sheet } from './DateTimeFields';
import { Check, Grid, Photo, X } from './icons';
import { Icon, Pressable, Text } from './ui';

export interface CoverValue {
  /** Uploaded, ready cover to send as `coverMediaId`; null when there is none. */
  id: string | null;
  /** What to show: a local file just picked, or the plan's current cover. */
  uri: string | null;
}

/** Light text on a dark scrim stays readable over any photo (as the kit's dark Pill). */
const SCRIM = media.scrim;
const ON_SCRIM = media.text;
const GRID_SIZE = 9;

/**
 * The plan's cover photo (D-196), shown large at the top of Plot (D-199). Without an upload of their own, the
 * host sees a real stock photo for the plan's category, already chosen (D-231); they can pick another from a
 * small grid or upload their own. Before a category is picked it is one big "Add a cover photo" target. An
 * uploaded photo is cropped 16:9 and compressed; a GIF goes as it is and stays animated (D-203). Either is
 * uploaded as an `event_cover` and awaited until the server has scanned and resized it.
 */
export function CoverPicker({
  value,
  onChange,
  stock,
  onStockChange,
  category,
}: {
  value: CoverValue;
  onChange: (next: CoverValue) => void;
  /** The stock photo the host picked; null shows the category's own as the suggestion. */
  stock: CoverPhotoName | null;
  onStockChange: (next: CoverPhotoName | null) => void;
  category: CategoryLike | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { client } = useApi();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [grid, setGrid] = useState(false);
  const suggested = coverPhotoFor(category);
  const shownStock = stock ?? suggested;

  const choose = async (): Promise<void> => {
    setFailed(null);
    try {
      const picked = await pickCover();
      if (!picked) return;
      setBusy(true);
      const asset = await uploadImage(
        client,
        'event_cover',
        picked.image,
        picked.kind === 'gif' ? 'image/gif' : 'image/jpeg',
      );
      // Animated covers take longer to resize: allow them more checks.
      if (!(await waitUntilReady(client, asset, picked.kind === 'gif' ? 75 : 40)))
        throw new Error('not ready');
      onChange({ id: asset.id, uri: picked.image.uri });
    } catch (err) {
      setFailed(
        err instanceof GifTooLargeError ? t('events.coverGifTooLarge') : t('events.coverFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const frame = [styles.frame, { borderRadius: theme.radii.lg }];
  const uploading = busy ? (
    <View
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.colors.overlay }]}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator
        color={ON_SCRIM}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text variant="caption" style={{ color: ON_SCRIM }}>
        {t('events.coverUploading')}
      </Text>
    </View>
  ) : null;
  const overlayButton = (
    label: string,
    a11y: string,
    icon: typeof Photo,
    onPress: () => void,
    testID: string,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={[
        styles.overlayButton,
        { minHeight: theme.minTouchTarget, borderRadius: theme.radii.md, backgroundColor: SCRIM },
      ]}
    >
      <Icon icon={icon} size={16} color={ON_SCRIM} />
      <Text variant="overline" style={{ color: ON_SCRIM }}>
        {label}
      </Text>
    </Pressable>
  );

  let body;
  if (value.uri)
    body = (
      <View style={[frame, { backgroundColor: theme.colors.surfaceAlt }]}>
        <Image
          source={{ uri: value.uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessible
          accessibilityLabel={t('events.coverLabel')}
          accessibilityIgnoresInvertColors
          testID="plot-cover-preview"
        />
        {busy ? null : (
          <View style={styles.actions}>
            {overlayButton(
              t('events.plotUiCoverChange'),
              t('events.coverChange'),
              Photo,
              () => void choose(),
              'plot-cover-add',
            )}
            <Pressable
              testID="plot-cover-remove"
              accessibilityRole="button"
              accessibilityLabel={t('events.coverRemove')}
              onPress={() => {
                onChange({ id: null, uri: null });
              }}
              style={[
                styles.center,
                {
                  width: theme.minTouchTarget,
                  height: theme.minTouchTarget,
                  borderRadius: theme.radii.md,
                  backgroundColor: SCRIM,
                },
              ]}
            >
              <Icon icon={X} size={18} color={ON_SCRIM} />
            </Pressable>
          </View>
        )}
        {uploading}
      </View>
    );
  else if (shownStock)
    body = (
      <View style={[frame, { backgroundColor: theme.colors.surfaceAlt }]}>
        <Image
          source={{ uri: stockCoverUrl(shownStock) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessible
          accessibilityLabel={t('events.coverStockLabel', { name: t(`covers.${shownStock}`) })}
          accessibilityIgnoresInvertColors
          testID="plot-cover-stock"
        />
        <View style={[styles.note, { backgroundColor: SCRIM, borderRadius: theme.radii.sm }]}>
          <Text variant="caption" style={{ color: ON_SCRIM }}>
            {stock ? t('events.coverStockPicked') : t('events.coverSuggested')}
          </Text>
        </View>
        {busy ? null : (
          <View style={styles.actions}>
            {overlayButton(
              t('events.coverOther'),
              t('events.coverOther'),
              Grid,
              () => {
                setGrid(true);
              },
              'plot-cover-other',
            )}
            {overlayButton(
              t('events.coverUpload'),
              t('events.coverUpload'),
              Photo,
              () => void choose(),
              'plot-cover-add',
            )}
          </View>
        )}
        {uploading}
      </View>
    );
  else
    body = (
      <Pressable
        testID="plot-cover-add"
        accessibilityRole="button"
        accessibilityLabel={t('events.coverAdd')}
        accessibilityHint={t('events.coverHint')}
        accessibilityState={{ busy }}
        disabled={busy}
        onPress={() => void choose()}
        style={[
          styles.center,
          styles.empty,
          { borderRadius: theme.radii.lg },
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.inputBorder },
        ]}
      >
        <Icon icon={Photo} size={22} color={theme.colors.text} />
        <Text variant="label">{t('events.coverAdd')}</Text>
        <Text variant="caption" tone="muted" style={styles.hint}>
          {t('events.coverHintStock')}
        </Text>
        {uploading}
      </Pressable>
    );

  return (
    <View style={styles.wrap} testID="plot-cover">
      {body}
      {failed ? (
        <Text tone="danger" variant="caption" accessibilityRole="alert" testID="plot-cover-error">
          {failed}
        </Text>
      ) : null}
      {grid ? (
        <Sheet
          title={t('events.coverOther')}
          onClose={() => {
            setGrid(false);
          }}
          testID="plot-cover-grid"
        >
          <View style={styles.grid} accessibilityRole="radiogroup">
            {suggestedCoverPhotos(category, GRID_SIZE).map((name) => {
              const selected = name === shownStock;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="radio"
                  accessibilityLabel={t(`covers.${name}`)}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    // The category's own photo is the default: picking it back clears the choice.
                    onStockChange(name === suggested ? null : name);
                    onChange({ id: null, uri: null });
                    setGrid(false);
                  }}
                  style={[
                    styles.cell,
                    {
                      borderRadius: theme.radii.sm,
                      borderColor: selected ? theme.colors.selected : 'transparent',
                    },
                  ]}
                  testID={`plot-cover-stock-${name}`}
                >
                  <Image
                    source={{ uri: stockCoverUrl(name) }}
                    style={[StyleSheet.absoluteFill, { borderRadius: theme.radii.sm - 2 }]}
                    contentFit="cover"
                    accessible={false}
                    importantForAccessibility="no"
                    accessibilityIgnoresInvertColors
                  />
                  {selected ? (
                    <View
                      style={[
                        styles.tick,
                        { backgroundColor: theme.colors.selected, borderRadius: theme.radii.pill },
                      ]}
                    >
                      <Icon icon={Check} size={14} color={theme.colors.onSelected} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <Text variant="caption" tone="muted">
            {t('events.coverCredit')}
          </Text>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  frame: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  // Grows past 16:9 when large text needs the room.
  empty: {
    width: '100%',
    minHeight: 150,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
  },
  hint: { textAlign: 'center' },
  note: { position: 'absolute', left: 12, top: 12, paddingHorizontal: 8, paddingVertical: 3 },
  actions: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
  },
  overlayButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '31%', aspectRatio: 4 / 3, borderWidth: 2, overflow: 'hidden' },
  tick: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
