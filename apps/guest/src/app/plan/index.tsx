import { ApiError } from '@senzo/api-client';
import { BUDGET_RANGES, formatINR, type CreateMenuRequestBody } from '@senzo/schemas';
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
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddresses } from '../../features/account/queries';
import { dayLabel } from '../../features/bookings/stage';
import { useCreateMenuRequest, useMyMenuRequests } from '../../features/plan/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

const OCCASIONS = ['birthday', 'kittyParty', 'familyDinner', 'festival'] as const;
const CUISINES = ['Gujarati', 'Kathiyawadi', 'Punjabi', 'South Indian', 'Chinese', 'Italian'];
const SLOTS = ['lunch', 'dinner', 'late'] as const;
const RULES = ['regular', 'jain', 'no_onion_garlic'] as const;
const TIERS = ['simple', 'special', 'premium'] as const;

/** The next 14 IST days from tomorrow, as YYYY-MM-DD. */
const nextDays = () =>
  Array.from({ length: 14 }, (_, i) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + (i + 1) * 86_400_000),
    ),
  );

function tierRange(tier: (typeof TIERS)[number]) {
  const r = BUDGET_RANGES[tier];
  return r.maxPaise === null
    ? `${formatINR(r.minPaise)}+`
    : `${formatINR(r.minPaise)}–${formatINR(r.maxPaise)}`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.gap}>
      <Text weight="bold">{title}</Text>
      {children}
    </View>
  );
}

function PastRequests() {
  const { t } = useTranslation();
  const list = useMyMenuRequests();
  const items = list.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Section title={t('plan.yours')}>
      {items.slice(0, 3).map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/plan/[requestId]', params: { requestId: r.id } })
          }
        >
          <Card style={styles.row}>
            <View style={styles.flex}>
              <Text weight="bold">{`${r.occasion} · ${t('plan.guests', { count: r.guests })}`}</Text>
              <Text variant="small" tone="secondary">
                {t('plan.menusIn', { count: r.proposalCount })}
              </Text>
            </View>
            <Text variant="label" tone="muted">
              {r.code}
            </Text>
          </Card>
        </Pressable>
      ))}
    </Section>
  );
}

// G23. Weekly meal prep comes later.
export default function Plan() {
  const { t } = useTranslation();
  const online = useOnline();
  const addresses = useAddresses();
  const create = useCreateMenuRequest();
  const topPad = useMockupY()(52);
  const days = nextDays();

  const [occasion, setOccasion] = useState('');
  const [guests, setGuests] = useState(10);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<(typeof SLOTS)[number]>('dinner');
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [foodRule, setFoodRule] = useState<(typeof RULES)[number]>('regular');
  const [tier, setTier] = useState<(typeof TIERS)[number]>('special');
  const [mustHaves, setMustHaves] = useState('');
  const [groceries, setGroceries] = useState<'chef' | 'guest'>('chef');
  const [addressId, setAddressId] = useState<string | null>(null);

  const saved = addresses.data?.items ?? [];
  const address = saved.find((a) => a.id === addressId) ?? saved[0];
  const ready = occasion.trim() && date && address;

  const submit = () => {
    if (!ready) return;
    const body: CreateMenuRequestBody = {
      occasion: occasion.trim(),
      guests,
      date,
      slot,
      cuisines,
      foodRule,
      budgetTier: tier,
      mustHaves: mustHaves.trim() || null,
      groceries,
      addressId: address.id,
    };
    create.mutate(body, {
      onSuccess: ({ id }) =>
        router.replace({ pathname: '/plan/[requestId]', params: { requestId: id } }),
    });
  };

  let form;
  if (addresses.isPending) form = <Skeleton height={320} />;
  else if (saved.length === 0) {
    form = (
      <StateMessage
        title={t('plan.noAddressTitle')}
        body={t('plan.noAddressBody')}
        actionLabel={t('plan.addAddress')}
        onAction={() => router.push('/addresses/new')}
      />
    );
  } else {
    form = (
      <>
        <Section title={t('plan.occasion')}>
          <TextInput
            accessibilityLabel={t('plan.occasion')}
            value={occasion}
            onChangeText={setOccasion}
            maxLength={40}
            placeholder={t('plan.occasionPlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            style={styles.input}
          />
          <View style={styles.chips}>
            {OCCASIONS.map((o) => (
              <Chip
                key={o}
                label={t(`plan.occasions.${o}`)}
                selected={occasion === t(`plan.occasions.${o}`)}
                onPress={() => setOccasion(t(`plan.occasions.${o}`))}
              />
            ))}
          </View>
        </Section>

        <Section title={t('plan.howMany')}>
          <View style={styles.row}>
            <IconButton
              icon="minus"
              accessibilityLabel={t('plan.fewer')}
              onPress={() => setGuests((g) => Math.max(2, g - 1))}
            />
            <Text variant="titleLarge" style={styles.count}>
              {guests}
            </Text>
            <IconButton
              icon="plus"
              accessibilityLabel={t('plan.more')}
              onPress={() => setGuests((g) => Math.min(100, g + 1))}
            />
          </View>
        </Section>

        <Section title={t('plan.when')}>
          <View style={styles.chips}>
            {days.map((d) => (
              <Chip
                key={d}
                label={dayLabel(`${d}T06:30:00.000Z`)}
                selected={date === d}
                onPress={() => setDate(d)}
              />
            ))}
          </View>
          <View style={styles.chips}>
            {SLOTS.map((s) => (
              <Chip
                key={s}
                label={t(`when.${s}`)}
                selected={slot === s}
                onPress={() => setSlot(s)}
              />
            ))}
          </View>
        </Section>

        <Section title={t('plan.food')}>
          <View style={styles.chips}>
            {CUISINES.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={cuisines.includes(c)}
                onPress={() =>
                  setCuisines((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))
                }
              />
            ))}
          </View>
          <View style={styles.chips}>
            {RULES.map((r) => (
              <Chip
                key={r}
                label={t(`plan.rules.${r}`)}
                selected={foodRule === r}
                onPress={() => setFoodRule(r)}
              />
            ))}
          </View>
        </Section>

        <Section title={t('plan.budget')}>
          <View style={styles.chips}>
            {TIERS.map((tr) => (
              <Chip
                key={tr}
                label={`${t(`plan.tiers.${tr}`)} · ${tierRange(tr)}`}
                selected={tier === tr}
                onPress={() => setTier(tr)}
              />
            ))}
          </View>
        </Section>

        <Section title={t('plan.mustHaves')}>
          <TextInput
            accessibilityLabel={t('plan.mustHaves')}
            value={mustHaves}
            onChangeText={setMustHaves}
            maxLength={200}
            placeholder={t('plan.mustHavesPlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            style={styles.input}
          />
        </Section>

        <Section title={t('plan.groceries')}>
          <View style={styles.chips}>
            <Chip
              label={t('plan.chefBrings')}
              selected={groceries === 'chef'}
              onPress={() => setGroceries('chef')}
            />
            <Chip
              label={t('plan.iBuy')}
              selected={groceries === 'guest'}
              onPress={() => setGroceries('guest')}
            />
          </View>
        </Section>

        {saved.length > 1 ? (
          <Section title={t('plan.where')}>
            <View style={styles.chips}>
              {saved.map((a) => (
                <Chip
                  key={a.id}
                  label={a.area}
                  selected={address?.id === a.id}
                  onPress={() => setAddressId(a.id)}
                />
              ))}
            </View>
          </Section>
        ) : null}

        <Text variant="small" tone="muted">
          {t('plan.privacy', { area: address?.area ?? '' })}
        </Text>
        {create.error ? (
          <Text variant="small" weight="bold" tone="primary">
            {create.error instanceof ApiError && create.error.status === 400
              ? t('plan.checkForm')
              : t('common.error')}
          </Text>
        ) : null}
        <Button
          title={t('plan.send')}
          disabled={!ready}
          loading={create.isPending}
          onPress={submit}
        />
      </>
    );
  }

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
          <View style={styles.flex}>
            <Text variant="titleLarge" accessibilityRole="header">
              {t('plan.title')}
            </Text>
            <Text variant="small" tone="secondary">
              {t('plan.subtitle')}
            </Text>
          </View>
        </View>
        <PastRequests />
        {form}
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  count: { minWidth: 48, textAlign: 'center' },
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
