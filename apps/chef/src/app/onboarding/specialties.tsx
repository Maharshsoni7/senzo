import { mediaUrl, type SignatureDish } from '@senzo/api-client';
import {
  DishBody,
  formatINR,
  MAX_SIGNATURE_DISHES,
  MIN_SIGNATURE_DISHES,
  SignatureCourse,
} from '@senzo/schemas';
import {
  Button,
  Chip,
  DishArt,
  dishArtFor,
  IconButton,
  noWebOutline,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { useMutation } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { jobErrorMessage } from '../../features/jobs/format';
import {
  useAddDish,
  useDeleteDish,
  useGoLive,
  useOnboarding,
  useSaveDays,
  useSavePrice,
  useUpdateDish,
} from '../../features/onboarding/queries';
import { pickAndUploadDishPhoto } from '../../features/onboarding/photo';
import { useOnline } from '../../lib/useOnline';

type FoodType = DishBody['foodType'];

const FOOD_TYPES: FoodType[] = ['veg', 'jain', 'vegan', 'egg', 'non_veg'];
// Monday first, as in the mockup; the API counts 0 = Sunday.
const WEEK = [
  ['mon', 1],
  ['tue', 2],
  ['wed', 3],
  ['thu', 4],
  ['fri', 5],
  ['sat', 6],
  ['sun', 0],
] as const;
const PRICE_STEP = 10_000;
const PRICE_MIN = 50_000;
const PRICE_MAX = 1_000_000;
const SUGGESTED_PRICE = 180_000;
const SAVE_DELAY_MS = 400;

type Draft = {
  name: string;
  course: string;
  foodType: FoodType;
  description: string;
  /** Left out keeps the saved photo; null removes it. */
  photoKey?: string | null;
};
const EMPTY: Draft = { name: '', course: '', foodType: 'veg', description: '' };

function DishSheet({
  editing,
  onClose,
}: {
  editing: SignatureDish | 'new' | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const add = useAddDish();
  const update = useUpdateDish();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [preview, setPreview] = useState<string | null>(null);
  const photo = useMutation({ mutationFn: pickAndUploadDishPhoto });

  useEffect(() => {
    photo.reset();
    if (editing === 'new' || editing === null) {
      setDraft(EMPTY);
      setPreview(null);
    } else {
      setDraft({
        name: editing.name,
        course: editing.course,
        foodType: editing.foodType,
        description: editing.description ?? '',
      });
      setPreview(mediaUrl(editing.photoUrl));
    }
  }, [editing]);

  const parsed = DishBody.safeParse(draft);
  const busy = add.isPending || update.isPending || photo.isPending;
  const error = add.error ?? update.error ?? photo.error;
  const choosePhoto = () =>
    photo.mutate(undefined, {
      onSuccess: (picked) => {
        if (!picked) return;
        setDraft((d) => ({ ...d, photoKey: picked.key }));
        setPreview(picked.previewUri);
      },
    });
  const removePhoto = () => {
    setDraft((d) => ({ ...d, photoKey: null }));
    setPreview(null);
  };
  const save = () => {
    if (!parsed.success || editing === null) return;
    const done = { onSuccess: onClose };
    if (editing === 'new') add.mutate(parsed.data, done);
    else update.mutate({ id: editing.id, body: parsed.data }, done);
  };
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  return (
    <Modal visible={editing !== null} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHead}>
            <Text variant="title" accessibilityRole="header">
              {t(editing === 'new' ? 'onboarding.addDish' : 'onboarding.editDish')}
            </Text>
            <IconButton icon="close" accessibilityLabel={t('onboarding.close')} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(preview ? 'onboarding.changePhoto' : 'onboarding.addPhoto')}
              onPress={choosePhoto}
              disabled={photo.isPending}
              style={styles.photoTile}
            >
              {preview ? (
                <Image source={{ uri: preview }} style={styles.photo} contentFit="cover" />
              ) : (
                <View style={styles.photoEmpty}>
                  <Text weight="semibold">{t('onboarding.addPhoto')}</Text>
                  <Text variant="small" tone="secondary" style={styles.center}>
                    {t('onboarding.photoHint')}
                  </Text>
                </View>
              )}
              {photo.isPending ? (
                <View style={styles.photoBusy}>
                  <ActivityIndicator color={theme.color.onDark} />
                </View>
              ) : null}
            </Pressable>
            {preview ? <Chip label={t('onboarding.removePhoto')} onPress={removePhoto} /> : null}
            <Text variant="small" weight="semibold">
              {t('onboarding.dishName')}
            </Text>
            <TextInput
              value={draft.name}
              onChangeText={(name) => set({ name })}
              placeholder={t('onboarding.dishNamePlaceholder')}
              placeholderTextColor={theme.color.textMuted}
              maxLength={60}
              accessibilityLabel={t('onboarding.dishName')}
              style={[styles.input, noWebOutline]}
            />
            <Text variant="small" weight="semibold">
              {t('onboarding.course')}
            </Text>
            <View style={styles.wrap}>
              {SignatureCourse.options.map((c) => (
                <Chip
                  key={c}
                  label={t(`onboarding.courses.${c}`)}
                  selected={draft.course === c}
                  onPress={() => set({ course: c })}
                />
              ))}
            </View>
            <Text variant="small" weight="semibold">
              {t('onboarding.foodType')}
            </Text>
            <View style={styles.wrap}>
              {FOOD_TYPES.map((f) => (
                <Chip
                  key={f}
                  label={t(`onboarding.foodTypes.${f}`)}
                  selected={draft.foodType === f}
                  onPress={() => set({ foodType: f })}
                />
              ))}
            </View>
            <View style={styles.row}>
              <Text variant="small" weight="semibold">
                {t('onboarding.description')}
              </Text>
              <Text variant="small" tone="muted">
                {draft.description.length}/90
              </Text>
            </View>
            <TextInput
              value={draft.description}
              onChangeText={(description) => set({ description: description.slice(0, 90) })}
              placeholder={t('onboarding.descriptionPlaceholder')}
              placeholderTextColor={theme.color.textMuted}
              multiline
              accessibilityLabel={t('onboarding.description')}
              style={[styles.input, styles.textarea, noWebOutline]}
            />
            {error ? (
              <Text variant="small" tone="primary">
                {jobErrorMessage(error, t)}
              </Text>
            ) : null}
            <Button
              title={t(editing === 'new' ? 'onboarding.saveNew' : 'onboarding.saveEdit')}
              onPress={save}
              disabled={!parsed.success}
              loading={busy}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function DishCard({ d, onEdit }: { d: SignatureDish; onEdit: () => void }) {
  const { t } = useTranslation();
  const remove = useDeleteDish();
  return (
    <View style={styles.card}>
      {d.photoUrl ? (
        <Image
          source={{ uri: mediaUrl(d.photoUrl)! }}
          style={styles.thumb}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <DishArt {...dishArtFor(d.name, d.course)} size={74} />
      )}
      <View style={styles.flex}>
        <Text variant="label" tone="secondary">
          {d.course.toUpperCase()} · {t(`onboarding.foodTypes.${d.foodType}`).toUpperCase()}
        </Text>
        <Text variant="bodyLarge" weight="bold">
          {d.name}
        </Text>
        {d.description ? (
          <Text variant="small" tone="secondary">
            {d.description}
          </Text>
        ) : null}
        <View style={styles.cardActions}>
          <Chip label={t('onboarding.edit')} onPress={onEdit} />
          <Chip
            label={t('onboarding.remove')}
            onPress={() => remove.mutate(d.id)}
            accessibilityLabel={`${t('onboarding.remove')} ${d.name}`}
          />
        </View>
      </View>
    </View>
  );
}

// C03. Step 2 of 2 until C02 exists; "Create set menus" waits for C20.
export default function SpecialtiesStep() {
  const { t } = useTranslation();
  const online = useOnline();
  const state = useOnboarding();
  const savePrice = useSavePrice();
  const saveDays = useSaveDays();
  const goLive = useGoLive();
  const [editing, setEditing] = useState<SignatureDish | 'new' | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [days, setDays] = useState<number[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (state.isPending) {
    return (
      <SafeAreaView style={[styles.screen, styles.content]}>
        <Skeleton height={28} width="60%" />
        <Skeleton height={110} radius={14} />
        <Skeleton height={110} radius={14} />
      </SafeAreaView>
    );
  }
  if (!state.data) {
    return (
      <SafeAreaView style={styles.screen}>
        <StateMessage
          title={t('common.error')}
          body={t('common.errorBody')}
          actionLabel={t('common.retry')}
          onAction={() => void state.refetch()}
        />
      </SafeAreaView>
    );
  }

  const data = state.data;
  const dishes = data.dishes;
  const shownPrice = price ?? data.pricePerGuestPaise ?? SUGGESTED_PRICE;
  // Only the server's figure, and only for the price on screen.
  const earn =
    price === null
      ? data.earnPerGuestPaise
      : savePrice.data?.pricePerGuestPaise === price
        ? savePrice.data.earnPerGuestPaise
        : null;
  const shownDays = days ?? data.cookingDays;
  const missing = data.missing.filter((m) => m !== 'profile');
  const ready = missing.length === 0 && !savePrice.isPending && !saveDays.isPending;

  const stepPrice = (delta: number) => {
    const next = Math.min(PRICE_MAX, Math.max(PRICE_MIN, shownPrice + delta));
    setPrice(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => savePrice.mutate(next), SAVE_DELAY_MS);
  };
  const toggleDay = (weekday: number) => {
    const next = shownDays.includes(weekday)
      ? shownDays.filter((d) => d !== weekday)
      : [...shownDays, weekday];
    setDays(next);
    saveDays.mutate(next);
  };
  const need = missing.includes('dishes')
    ? 'onboarding.needDishes'
    : missing.includes('price')
      ? 'onboarding.needPrice'
      : 'onboarding.needDays';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.replace('/onboarding/profile')}
          />
          <Text variant="label" tone="secondary">
            {t('onboarding.step', { n: 2, total: 2 })}
          </Text>
        </View>
        <Text variant="titleLarge" accessibilityRole="header">
          {t('onboarding.specialtiesTitle')}
        </Text>
        <Text tone="secondary">{t('onboarding.specialtiesBody')}</Text>

        <View style={[styles.row, styles.section]}>
          <Text variant="label" tone="secondary">
            {t('onboarding.signature')}
          </Text>
          <Text
            variant="small"
            weight="bold"
            tone={dishes.length < MIN_SIGNATURE_DISHES ? 'primary' : 'success'}
          >
            {dishes.length < MIN_SIGNATURE_DISHES
              ? t('onboarding.countMore', {
                  count: dishes.length,
                  max: MAX_SIGNATURE_DISHES,
                  more: MIN_SIGNATURE_DISHES - dishes.length,
                })
              : t('onboarding.count', { count: dishes.length, max: MAX_SIGNATURE_DISHES })}
          </Text>
        </View>
        {dishes.map((d) => (
          <DishCard key={d.id} d={d} onEdit={() => setEditing(d)} />
        ))}
        {dishes.length < MAX_SIGNATURE_DISHES ? (
          <Button
            title={`+ ${t('onboarding.addDish')}`}
            variant="secondary"
            onPress={() => setEditing('new')}
            disabled={!online}
          />
        ) : null}

        <Text variant="label" tone="secondary" style={styles.section}>
          {t('onboarding.pricePerGuest')}
        </Text>
        <View style={styles.stepper}>
          <IconButton
            icon="minus"
            accessibilityLabel={t('onboarding.lower')}
            onPress={() => stepPrice(-PRICE_STEP)}
          />
          <View style={styles.priceBox}>
            <Text variant="titleLarge" style={styles.mono}>
              {formatINR(shownPrice)}
            </Text>
            {earn !== null ? (
              <Text variant="small" tone="success">
                {t('onboarding.youEarn', { amount: formatINR(earn) })}
              </Text>
            ) : null}
          </View>
          <IconButton
            icon="plus"
            accessibilityLabel={t('onboarding.raise')}
            onPress={() => stepPrice(PRICE_STEP)}
          />
        </View>
        <Text variant="small" tone="muted">
          {t('onboarding.priceNote')}
        </Text>

        <Text variant="label" tone="secondary" style={styles.section}>
          {t('onboarding.days')}
        </Text>
        <View style={styles.days}>
          {WEEK.map(([key, weekday]) => (
            <Chip
              key={key}
              label={t(`onboarding.weekdays.${key}`).charAt(0)}
              accessibilityLabel={t(`onboarding.weekdays.${key}`)}
              selected={shownDays.includes(weekday)}
              onPress={() => toggleDay(weekday)}
            />
          ))}
        </View>
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.flex}>
          <Text weight="bold" tone="onDark">
            {t(ready ? 'onboarding.ready' : 'onboarding.almost')}
          </Text>
          <Text variant="small" tone="onDarkMuted">
            {ready
              ? t('onboarding.readySub', {
                  count: dishes.length,
                  price: formatINR(shownPrice),
                  days: shownDays.length,
                })
              : t(need)}
          </Text>
          {goLive.isError ? (
            <Text variant="small" tone="onDark">
              {jobErrorMessage(goLive.error, t)}
            </Text>
          ) : null}
        </View>
        <Button
          title={t('onboarding.goLive')}
          disabled={!ready || !online}
          loading={goLive.isPending}
          onPress={() => goLive.mutate(undefined, { onSuccess: () => router.replace('/') })}
        />
      </View>

      <DishSheet editing={editing} onClose={() => setEditing(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: 20, gap: 10, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  section: { marginTop: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  flex: { flex: 1 },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: theme.color.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.color.borderSoft,
    padding: 12,
  },
  cardActions: { flexDirection: 'row', gap: 6, marginTop: 6 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.color.surface,
    borderRadius: 16,
    padding: 10,
    gap: 10,
  },
  priceBox: { flex: 1, alignItems: 'center' },
  mono: { fontFamily: theme.fonts.monoSemibold },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.color.dark,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: theme.color.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
  },
  sheetHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingBottom: 8,
  },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 32, gap: 10 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: theme.color.surface,
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    color: theme.color.text,
  },
  textarea: { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' },
  thumb: { width: 74, height: 74, borderRadius: 12 },
  photoTile: {
    height: 160,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  photo: { flex: 1 },
  photoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 16 },
  photoBusy: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  center: { textAlign: 'center' },
});
