import { ApiError, type PlaceDetails } from '@senzo/api-client';
import { AddAddressBody } from '@senzo/schemas';
import {
  Button,
  Chip,
  Icon,
  IconButton,
  noWebOutline,
  OfflineBanner,
  Text,
  theme,
} from '@senzo/ui';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddAddress, usePickPlace, usePlaceSearch } from '../../features/account/queries';
import { useOnline } from '../../lib/useOnline';

const LABELS = ['home', 'work', 'other'] as const;
const SEARCH_DELAY_MS = 300;
/** Groups one search's requests for Places billing; not a secret. */
const newSession = () =>
  Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join('');

type Fields = { flat: string; floor: string; building: string; gate: string; landmark: string };
const EMPTY: Fields = { flat: '', floor: '', building: '', gate: '', landmark: '' };

function Field({
  label,
  value,
  onChange,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
}) {
  return (
    <View style={styles.field}>
      <Text variant="small" weight="semibold">
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={max}
        accessibilityLabel={label}
        style={[styles.input, noWebOutline]}
      />
    </View>
  );
}

// G18. No map (docs/screens.md, known gaps): search or one location read, then typed details.
export default function NewAddress() {
  const { t } = useTranslation();
  const online = useOnline();
  const [session] = useState(newSession);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [place, setPlace] = useState<{ details: PlaceDetails; fromGps: boolean } | null>(null);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [label, setLabel] = useState<(typeof LABELS)[number]>('home');
  const [locationOff, setLocationOff] = useState(false);
  const suggestions = usePlaceSearch(q, session);
  const pick = usePickPlace();
  const save = useAddAddress();

  useEffect(() => {
    const id = setTimeout(() => setQ(text), SEARCH_DELAY_MS);
    return () => clearTimeout(id);
  }, [text]);

  const choose = (args: Parameters<typeof pick.mutate>[0], fromGps: boolean) =>
    pick.mutate(args, { onSuccess: (details) => setPlace({ details, fromGps }) });

  const locateMe = async () => {
    setLocationOff(false);
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setLocationOff(true);
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    choose({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true);
  };

  const d = place?.details;
  const inArea = !!d?.serviceArea;
  const where =
    d && place
      ? place.fromGps
        ? { lat: d.lat, lng: d.lng }
        : { placeId: d.placeId ?? undefined, session }
      : {};
  const parsed = AddAddressBody.safeParse({
    ...where,
    flat: fields.flat,
    floor: fields.floor || undefined,
    building: fields.building,
    gate: fields.gate || undefined,
    landmark: fields.landmark || undefined,
    label,
  });
  const set = (k: keyof Fields) => (v: string) => setFields({ ...fields, [k]: v });

  return (
    <SafeAreaView style={styles.screen}>
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            <IconButton
              icon="back"
              accessibilityLabel={t('common.back')}
              onPress={() => router.back()}
            />
            <Text variant="title" accessibilityRole="header">
              {t('addresses.newTitle')}
            </Text>
          </View>

          {!d ? (
            <>
              <Text variant="small" weight="semibold">
                {t('addresses.search')}
              </Text>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={t('addresses.searchPlaceholder')}
                placeholderTextColor={theme.color.textMuted}
                autoCorrect={false}
                accessibilityLabel={t('addresses.search')}
                style={[styles.input, noWebOutline]}
              />
              {(suggestions.data ?? []).map((s) => (
                <Pressable
                  key={s.placeId}
                  accessibilityRole="button"
                  onPress={() => choose({ placeId: s.placeId, session }, false)}
                  style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
                >
                  <Text weight="semibold">{s.primary}</Text>
                  <Text variant="small" tone="secondary">
                    {s.secondary}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => void locateMe()}
                style={({ pressed }) => [styles.locate, pressed && styles.pressed]}
              >
                <Icon name="pin" color={theme.color.primary} />
                <Text weight="semibold" tone="primary">
                  {t('addresses.useLocation')}
                </Text>
              </Pressable>
              {locationOff ? (
                <Text variant="small" tone="secondary">
                  {t('addresses.locationDenied')}
                </Text>
              ) : null}
              {pick.isError ? (
                <Text variant="small" tone="primary">
                  {(pick.error instanceof ApiError && pick.error.problem?.detail) ||
                    t('common.errorBody')}
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <View
                style={[styles.banner, inArea ? styles.ok : styles.notOk]}
                accessibilityRole="alert"
              >
                <View style={styles.flex}>
                  <Text weight="bold">
                    {d.area}, {d.city} {d.pincode}
                  </Text>
                  <Text variant="small" tone="secondary">
                    {inArea
                      ? t('addresses.inArea', { area: d.serviceArea!.name })
                      : t('addresses.outside', { place: d.city || d.area })}
                  </Text>
                  {!inArea ? (
                    <Text variant="small" tone="secondary">
                      {t('addresses.outsideBody')}
                    </Text>
                  ) : null}
                </View>
                <Chip label={t('addresses.change')} onPress={() => setPlace(null)} />
              </View>

              {inArea ? (
                <>
                  <View style={styles.pair}>
                    <Field
                      label={t('addresses.flat')}
                      value={fields.flat}
                      onChange={set('flat')}
                      max={40}
                    />
                    <Field
                      label={t('addresses.floor')}
                      value={fields.floor}
                      onChange={set('floor')}
                      max={40}
                    />
                  </View>
                  <Field
                    label={t('addresses.building')}
                    value={fields.building}
                    onChange={set('building')}
                    max={80}
                  />
                  <Field
                    label={t('addresses.gate')}
                    value={fields.gate}
                    onChange={set('gate')}
                    max={120}
                  />
                  <Field
                    label={t('addresses.landmark')}
                    value={fields.landmark}
                    onChange={set('landmark')}
                    max={80}
                  />
                  <View style={styles.wrap}>
                    {LABELS.map((l) => (
                      <Chip
                        key={l}
                        label={t(`addresses.labels.${l}`)}
                        selected={label === l}
                        onPress={() => setLabel(l)}
                      />
                    ))}
                  </View>
                  <Text variant="small" tone="muted">
                    {t('addresses.privacy')}
                  </Text>
                </>
              ) : null}
            </>
          )}
        </ScrollView>
        {d ? (
          <View style={styles.bottom}>
            {save.isError ? (
              <Text variant="small" tone="primary">
                {(save.error instanceof ApiError && save.error.problem?.detail) ||
                  t('common.errorBody')}
              </Text>
            ) : null}
            <Button
              title={t(inArea ? 'addresses.save' : 'addresses.outsideButton')}
              disabled={!inArea || !parsed.success || !online}
              loading={save.isPending}
              onPress={() => {
                if (parsed.success) save.mutate(parsed.data, { onSuccess: () => router.back() });
              }}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  content: { padding: theme.spacing.screenX, gap: 10, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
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
  suggestion: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: theme.color.surface,
    borderRadius: 12,
    gap: 2,
  },
  locate: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  pressed: { opacity: 0.85 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14 },
  ok: { backgroundColor: theme.color.successSoft },
  notOk: { backgroundColor: theme.color.warningSoft },
  pair: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, gap: 6 },
  wrap: { flexDirection: 'row', gap: 6 },
  bottom: {
    padding: theme.spacing.screenX,
    gap: 6,
    borderTopWidth: 1,
    borderColor: theme.color.borderSoft,
  },
});
