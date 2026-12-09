import { ApiError, type PartnerMenu } from '@senzo/api-client';
import { formatINR, MAX_BANDS, MenuBody, MIN_BOOKING_STEP_PAISE } from '@senzo/schemas';
import {
  Button,
  Card,
  Chip,
  IconButton,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stepper } from '../../features/menus/Stepper';
import { useMyMenus, useSaveMenu } from '../../features/menus/queries';
import { useOnboarding } from '../../features/onboarding/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

const PRICE_STEP = 5_000;
const GROCERY_STEP = 5_000;
const ADDON_STEP = 1_000;
const JAIN_FLAGS = ['ok', 'jain_version', 'not_jain'] as const;

type Draft = Omit<PartnerMenu, 'id' | 'bands' | 'courses' | 'addons'> & {
  bands: { minGuests: number; maxGuests: number; pricePerGuestPaise: number }[];
  courses: {
    id?: string;
    name: string;
    options: (Omit<PartnerMenu['courses'][number]['options'][number], 'id'> & { id?: string })[];
  }[];
  addons: { id?: string; name: string; pricePerGuestPaise: number; note: string | null }[];
};

const blank = (): Draft => ({
  name: '',
  summary: null,
  isLive: false,
  minBookingPaise: 300_000,
  grocerySavingPaise: 0,
  offersJain: false,
  offersNog: false,
  bands: [{ minGuests: 2, maxGuests: 4, pricePerGuestPaise: 150_000 }],
  courses: [],
  addons: [],
});

const fromMenu = (m: PartnerMenu): Draft => ({
  ...m,
  bands: m.bands.map(({ earnPerGuestPaise: _, ...b }) => b),
});

const toBody = (d: Draft) => ({
  ...d,
  courses: d.courses.map((c) => ({
    ...c,
    options: c.options.map(({ dishName: _, ...o }) => o),
  })),
});

/** The first rule the draft breaks, as an i18n key. */
function problemOf(d: Draft) {
  const parsed = MenuBody.safeParse(toBody(d));
  if (parsed.success) return null;
  const field = String(parsed.error.issues[0]?.path[0] ?? '');
  return (
    {
      name: 'menus.errors.name',
      bands: 'menus.errors.bands',
      minBookingPaise: 'menus.errors.minimum',
      grocerySavingPaise: 'menus.errors.grocery',
      courses: 'menus.errors.courses',
      addons: 'menus.errors.addons',
    }[field] ?? 'menus.errors.other'
  );
}

function Editor({ menu }: { menu: PartnerMenu | null }) {
  const { t } = useTranslation();
  const dishes = useOnboarding().data?.dishes ?? [];
  const save = useSaveMenu(menu?.id ?? null);
  const [d, setD] = useState<Draft>(() => (menu ? fromMenu(menu) : blank()));
  const [addonName, setAddonName] = useState('');
  const set = (patch: Partial<Draft>) => {
    save.reset();
    setD((cur) => ({ ...cur, ...patch }));
  };
  const savedEarn = (b: Draft['bands'][number]) =>
    menu?.bands.find(
      (s) => s.minGuests === b.minGuests && s.pricePerGuestPaise === b.pricePerGuestPaise,
    )?.earnPerGuestPaise;

  const step = (lower: string, raise: string) => ({
    lowerLabel: t(lower),
    raiseLabel: t(raise),
  });

  const setBand = (i: number, patch: Partial<Draft['bands'][number]>) => {
    const bands = d.bands.map((b, j) => (j === i ? { ...b, ...patch } : b));
    // Each band starts right after the previous one.
    for (let j = 1; j < bands.length; j++)
      bands[j] = { ...bands[j]!, minGuests: bands[j - 1]!.maxGuests + 1 };
    set({ bands });
  };
  const setCourse = (i: number, patch: Partial<Draft['courses'][number]>) =>
    set({ courses: d.courses.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  const problem = problemOf(d);
  const serverError =
    save.error instanceof ApiError && save.error.status === 400
      ? 'menus.errors.other'
      : save.error
        ? 'common.error'
        : null;

  return (
    <>
      <View style={styles.gap}>
        <Text weight="bold">{t('menus.name')}</Text>
        <TextInput
          accessibilityLabel={t('menus.name')}
          value={d.name}
          onChangeText={(name) => set({ name })}
          maxLength={60}
          placeholder={t('menus.namePlaceholder')}
          placeholderTextColor={theme.color.textMuted}
          style={styles.input}
        />
      </View>

      <View style={styles.gap}>
        <Text weight="bold">{t('menus.dishes')}</Text>
        {d.courses.map((c, i) => (
          <Card key={c.id ?? `new-${i}`} style={styles.gap}>
            <View style={styles.row}>
              <TextInput
                accessibilityLabel={t('menus.courseName')}
                value={c.name}
                onChangeText={(name) => setCourse(i, { name })}
                maxLength={30}
                placeholder={t('menus.coursePlaceholder')}
                placeholderTextColor={theme.color.textMuted}
                style={[styles.input, styles.flex]}
              />
              <IconButton
                icon="close"
                accessibilityLabel={t('menus.removeCourse', { name: c.name })}
                onPress={() => set({ courses: d.courses.filter((_, j) => j !== i) })}
              />
            </View>
            {c.options.map((o, k) => (
              <View key={o.id ?? o.dishId} style={styles.row}>
                <Text style={styles.flex}>{o.dishName}</Text>
                <Chip
                  label={t(`menus.jain.${o.jainFlag}`)}
                  accessibilityLabel={t('menus.jainFor', {
                    name: o.dishName,
                    flag: t(`menus.jain.${o.jainFlag}`),
                  })}
                  onPress={() => {
                    const next =
                      JAIN_FLAGS[(JAIN_FLAGS.indexOf(o.jainFlag) + 1) % JAIN_FLAGS.length]!;
                    setCourse(i, {
                      options: c.options.map((x, j) => (j === k ? { ...x, jainFlag: next } : x)),
                    });
                  }}
                />
                <IconButton
                  icon="close"
                  accessibilityLabel={t('menus.removeDish', { name: o.dishName })}
                  onPress={() => setCourse(i, { options: c.options.filter((_, j) => j !== k) })}
                />
              </View>
            ))}
            <View style={styles.chips}>
              {dishes
                .filter((dish) => !c.options.some((o) => o.dishId === dish.id))
                .map((dish) => (
                  <Chip
                    key={dish.id}
                    label={`+ ${dish.name}`}
                    onPress={() =>
                      setCourse(i, {
                        options: [
                          ...c.options,
                          {
                            dishId: dish.id,
                            dishName: dish.name,
                            extraPaise: 0,
                            jainFlag: 'ok',
                            needsOven: false,
                            ovenAltText: null,
                          },
                        ],
                      })
                    }
                  />
                ))}
            </View>
          </Card>
        ))}
        {dishes.length === 0 ? (
          <Text variant="small" tone="muted">
            {t('menus.noDishes')}
          </Text>
        ) : null}
        <Button
          title={t('menus.addCourse')}
          variant="light"
          onPress={() => set({ courses: [...d.courses, { name: '', options: [] }] })}
        />
      </View>

      <View style={styles.gap}>
        <Text weight="bold">{t('menus.bands')}</Text>
        {d.bands.map((b, i) => {
          const earn = savedEarn(b);
          return (
            <Card key={i} style={styles.gap}>
              <View style={styles.row}>
                <Text weight="semibold" style={styles.flex}>
                  {t('menus.bandGuests', { min: b.minGuests, max: b.maxGuests })}
                </Text>
                <Stepper
                  label={t('menus.maxGuests')}
                  value={String(b.maxGuests)}
                  onStep={(dir) =>
                    setBand(i, { maxGuests: Math.max(b.minGuests, b.maxGuests + dir) })
                  }
                  {...step('menus.fewerGuests', 'menus.moreGuests')}
                />
              </View>
              <View style={styles.row}>
                <Text variant="small" tone="success" style={styles.flex}>
                  {earn !== undefined ? t('menus.youEarn', { amount: formatINR(earn) }) : ''}
                </Text>
                <Stepper
                  label={t('menus.pricePerGuest')}
                  value={formatINR(b.pricePerGuestPaise)}
                  onStep={(dir) =>
                    setBand(i, {
                      pricePerGuestPaise: Math.max(
                        PRICE_STEP,
                        b.pricePerGuestPaise + dir * PRICE_STEP,
                      ),
                    })
                  }
                  {...step('menus.lower', 'menus.raise')}
                />
              </View>
            </Card>
          );
        })}
        <View style={styles.row}>
          {d.bands.length < MAX_BANDS ? (
            <Button
              title={t('menus.addBand')}
              variant="light"
              onPress={() => {
                const last = d.bands.at(-1)!;
                set({
                  bands: [
                    ...d.bands,
                    {
                      minGuests: last.maxGuests + 1,
                      maxGuests: last.maxGuests + 5,
                      pricePerGuestPaise: last.pricePerGuestPaise,
                    },
                  ],
                });
              }}
            />
          ) : null}
          {d.bands.length > 1 ? (
            <Button
              title={t('menus.removeBand')}
              variant="light"
              onPress={() => set({ bands: d.bands.slice(0, -1) })}
            />
          ) : null}
        </View>
        <Text variant="small" tone="muted">
          {t('menus.bandTip')}
        </Text>
      </View>

      <Card style={styles.gap}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text weight="bold">{t('menus.minimum')}</Text>
            <Text variant="small" tone="secondary">
              {t('menus.minimumNote')}
            </Text>
          </View>
          <Stepper
            label={t('menus.minimum')}
            value={formatINR(d.minBookingPaise)}
            onStep={(dir) =>
              set({
                minBookingPaise: Math.max(0, d.minBookingPaise + dir * MIN_BOOKING_STEP_PAISE),
              })
            }
            {...step('menus.lower', 'menus.raise')}
          />
        </View>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text weight="bold">{t('menus.grocery')}</Text>
            <Text variant="small" tone="secondary">
              {t('menus.groceryNote')}
            </Text>
          </View>
          <Stepper
            label={t('menus.grocery')}
            value={formatINR(d.grocerySavingPaise)}
            onStep={(dir) =>
              set({ grocerySavingPaise: Math.max(0, d.grocerySavingPaise + dir * GROCERY_STEP) })
            }
            {...step('menus.lower', 'menus.raise')}
          />
        </View>
      </Card>

      <View style={styles.gap}>
        <Text weight="bold">{t('menus.addons')}</Text>
        {d.addons.map((a, i) => (
          <View key={a.id ?? `new-${i}`} style={styles.row}>
            <Text style={styles.flex}>{a.name}</Text>
            <Stepper
              label={t('menus.addonPrice', { name: a.name })}
              value={formatINR(a.pricePerGuestPaise)}
              onStep={(dir) =>
                set({
                  addons: d.addons.map((x, j) =>
                    j === i
                      ? {
                          ...x,
                          pricePerGuestPaise: Math.max(
                            ADDON_STEP,
                            x.pricePerGuestPaise + dir * ADDON_STEP,
                          ),
                        }
                      : x,
                  ),
                })
              }
              {...step('menus.lower', 'menus.raise')}
            />
            <IconButton
              icon="close"
              accessibilityLabel={t('menus.removeAddon', { name: a.name })}
              onPress={() => set({ addons: d.addons.filter((_, j) => j !== i) })}
            />
          </View>
        ))}
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={t('menus.addonName')}
            value={addonName}
            onChangeText={setAddonName}
            maxLength={40}
            placeholder={t('menus.addonPlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            style={[styles.input, styles.flex]}
          />
          <Button
            title={t('menus.addAddon')}
            variant="light"
            disabled={!addonName.trim()}
            onPress={() => {
              set({
                addons: [
                  ...d.addons,
                  { name: addonName.trim(), pricePerGuestPaise: 5_000, note: null },
                ],
              });
              setAddonName('');
            }}
          />
        </View>
      </View>

      <View style={styles.gap}>
        <View style={styles.chips}>
          <Chip
            label={t('menus.offersJain')}
            selected={d.offersJain}
            onPress={() => set({ offersJain: !d.offersJain })}
          />
          <Chip
            label={t('menus.offersNog')}
            selected={d.offersNog}
            onPress={() => set({ offersNog: !d.offersNog })}
          />
          <Chip
            label={t('menus.showOnProfile')}
            selected={d.isLive}
            onPress={() => set({ isLive: !d.isLive })}
          />
        </View>
        <Text variant="small" tone="muted">
          {t('menus.jainNote')}
        </Text>
      </View>

      {problem || serverError ? (
        <Text variant="small" weight="bold" tone="primary" accessibilityLiveRegion="polite">
          {t(problem ?? serverError!)}
        </Text>
      ) : null}
      {save.isSuccess ? (
        <Text variant="small" weight="bold" tone="success">
          {t('menus.saved')}
        </Text>
      ) : null}
      <Button
        title={t('menus.save')}
        disabled={problem !== null}
        loading={save.isPending}
        onPress={() =>
          save.mutate(MenuBody.parse(toBody(d)), {
            onSuccess: (saved) => {
              if (!menu) router.replace({ pathname: '/menus/[id]', params: { id: saved.id } });
            },
          })
        }
      />
    </>
  );
}

// C20 editor. Per-option extras and oven needs are kept as they are; editing them comes later.
export default function MenuEditor() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const menus = useMyMenus();
  const topPad = useMockupY()(52);
  const isNew = id === 'new';
  const menu = menus.data?.items.find((m) => m.id === id) ?? null;

  let body;
  if (!isNew && menus.isPending) body = <Skeleton height={320} />;
  else if (!isNew && !menu) {
    body = (
      <StateMessage
        title={t('common.error')}
        actionLabel={t('common.retry')}
        onAction={() => void menus.refetch()}
      />
    );
  } else body = <Editor key={menu?.id ?? 'new'} menu={menu} />;

  return (
    <SafeAreaView style={styles.screen}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: topPad }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <Text variant="titleLarge" accessibilityRole="header" style={styles.flex}>
            {isNew ? t('menus.createTitle') : (menu?.name ?? t('menus.title'))}
          </Text>
        </View>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  gap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.color.text,
  },
});
