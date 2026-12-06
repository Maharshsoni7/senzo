import { SaveProfileBody, type ChefFigure } from '@senzo/schemas';
import {
  Button,
  ChefFig,
  Chip,
  IconButton,
  initialsOf,
  KitchenBg,
  noWebOutline,
  OfflineBanner,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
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
import { jobErrorMessage } from '../../features/jobs/format';
import { useOnboarding, useSaveProfile } from '../../features/onboarding/queries';
import { signOut } from '../../lib/session';
import { useOnline } from '../../lib/useOnline';

const SKINS = ['#E8BE98', '#D9A273', '#B67A4E', '#9C6440', '#7A4A2C'];
const APRONS = ['#B8361F', '#2F6B4F', '#2D4E86', '#6B2D5C', '#24282C'];
const HAIR = '#1E1612';
type HairStyle = 'short' | 'long' | 'beard';

const DEFAULT: ChefFigure = {
  skin: SKINS[1]!,
  hair: HAIR,
  apron: APRONS[0]!,
  longHair: true,
  beard: false,
};
const styleOf = (f: ChefFigure): HairStyle => (f.beard ? 'beard' : f.longHair ? 'long' : 'short');

function Swatch({
  color,
  selected,
  label,
  onPress,
}: {
  color: string;
  selected: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      style={[styles.swatch, { borderColor: selected ? theme.color.dark : theme.color.surface }]}
    >
      <View style={[styles.swatchFill, { backgroundColor: color }]} />
    </Pressable>
  );
}

// C01. Step 1 of 2 until C02 (verification) exists.
export default function ProfileStep() {
  const { t } = useTranslation();
  const online = useOnline();
  const state = useOnboarding();
  const save = useSaveProfile();
  const [name, setName] = useState('');
  const [figure, setFigure] = useState<ChefFigure>(DEFAULT);
  const [touched, setTouched] = useState(false);

  const chef = state.data?.chef;
  useEffect(() => {
    if (!chef) return;
    setName(chef.displayName);
    if (chef.figure) setFigure(chef.figure);
  }, [chef]);

  if (state.isPending) return <SafeAreaView style={styles.screen} />;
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

  const parsed = SaveProfileBody.safeParse({ displayName: name, figure });
  const submit = () => {
    setTouched(true);
    if (!parsed.success) return;
    save.mutate(parsed.data, { onSuccess: () => router.replace('/onboarding/specialties') });
  };
  const pickHair = (h: HairStyle) =>
    setFigure({ ...figure, longHair: h === 'long', beard: h === 'beard' });

  return (
    <SafeAreaView style={styles.screen}>
      <KitchenBg floor={430} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            <IconButton
              icon="back"
              accessibilityLabel={t('common.signOut')}
              onPress={() => void signOut()}
            />
            <Text variant="label" tone="secondary">
              {t('onboarding.step', { n: 1, total: 2 })}
            </Text>
          </View>
          <Text variant="titleLarge" accessibilityRole="header">
            {t('onboarding.profileTitle')}
          </Text>
          <View style={styles.preview}>
            <ChefFig look={figure} initials={initialsOf(name || '?')} width={120} />
          </View>

          <View style={styles.panel}>
            <Text variant="small" weight="semibold">
              {t('onboarding.name')}
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              onBlur={() => setTouched(true)}
              autoCapitalize="words"
              autoComplete="name"
              maxLength={60}
              accessibilityLabel={t('onboarding.name')}
              style={[styles.input, noWebOutline]}
            />
            {touched && !parsed.success ? (
              <Text variant="small" tone="primary">
                {t('onboarding.nameError')}
              </Text>
            ) : null}

            <Text variant="small" weight="semibold" style={styles.gapTop}>
              {t('onboarding.skin')}
            </Text>
            <View style={styles.row}>
              {SKINS.map((c, i) => (
                <Swatch
                  key={c}
                  color={c}
                  selected={figure.skin === c}
                  label={t('onboarding.skinTone', { n: i + 1 })}
                  onPress={() => setFigure({ ...figure, skin: c })}
                />
              ))}
            </View>

            <Text variant="small" weight="semibold" style={styles.gapTop}>
              {t('onboarding.apron')}
            </Text>
            <View style={styles.row}>
              {APRONS.map((c, i) => (
                <Swatch
                  key={c}
                  color={c}
                  selected={figure.apron === c}
                  label={t('onboarding.apronColour', { n: i + 1 })}
                  onPress={() => setFigure({ ...figure, apron: c })}
                />
              ))}
            </View>

            <Text variant="small" weight="semibold" style={styles.gapTop}>
              {t('onboarding.hair')}
            </Text>
            <View style={styles.row}>
              {(['short', 'long', 'beard'] as const).map((h) => (
                <Chip
                  key={h}
                  label={t(`onboarding.hairStyle.${h}`)}
                  selected={styleOf(figure) === h}
                  onPress={() => pickHair(h)}
                />
              ))}
            </View>
          </View>

          {save.isError ? (
            <Text variant="small" tone="primary">
              {jobErrorMessage(save.error, t)}
            </Text>
          ) : null}
          <Button
            title={t('onboarding.next')}
            onPress={submit}
            loading={save.isPending}
            disabled={!online}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  content: { padding: 20, gap: 14, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  preview: { alignItems: 'center', paddingVertical: 8 },
  panel: {
    backgroundColor: theme.color.surface,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontFamily: theme.fonts.semibold,
    fontSize: 16,
    color: theme.color.text,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gapTop: { marginTop: 6 },
  swatch: { width: 44, height: 44, borderRadius: 999, borderWidth: 3, padding: 3 },
  swatchFill: { flex: 1, borderRadius: 999 },
});
