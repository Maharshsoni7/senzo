import { FoodProfile } from '@senzo/schemas';
import { Button, Chip, IconButton, noWebOutline, StateMessage, Text, theme } from '@senzo/ui';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMe, useSaveFoodProfile } from '../../features/account/queries';
import { useOnline } from '../../lib/useOnline';

const COMMON = ['peanut', 'tree_nuts', 'dairy', 'gluten', 'shellfish', 'egg', 'soy', 'sesame'];
const MAX_JAIN = 50;
const label = (key: string) => key.replace('_', ' ');

export default function FoodProfileScreen() {
  const { t } = useTranslation();
  const online = useOnline();
  const me = useMe();
  const save = useSaveFoodProfile();
  const [allergies, setAllergies] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [jainCount, setJainCount] = useState(0);
  const [noOnionGarlic, setNoOnionGarlic] = useState(false);
  const [notes, setNotes] = useState('');

  const loaded = me.data?.foodProfile;
  useEffect(() => {
    if (!loaded) return;
    setAllergies(loaded.allergies);
    setJainCount(loaded.jainCount);
    setNoOnionGarlic(loaded.noOnionGarlic);
    setNotes(loaded.notes ?? '');
  }, [loaded]);

  if (!me.data) {
    return (
      <SafeAreaView style={styles.screen}>
        {me.isPending ? null : (
          <StateMessage
            title={t('common.error')}
            body={t('common.errorBody')}
            actionLabel={t('common.retry')}
            onAction={() => void me.refetch()}
          />
        )}
      </SafeAreaView>
    );
  }

  const toggle = (a: string) =>
    setAllergies(allergies.includes(a) ? allergies.filter((x) => x !== a) : [...allergies, a]);
  const addOther = () => {
    const a = other.trim().toLowerCase();
    if (a.length >= 2 && !allergies.includes(a)) setAllergies([...allergies, a]);
    setOther('');
  };
  const extra = allergies.filter((a) => !COMMON.includes(a.replace(' ', '_')));
  const parsed = FoodProfile.safeParse({
    allergies,
    jainCount,
    noOnionGarlic,
    notes: notes.trim() || null,
  });

  return (
    <SafeAreaView style={styles.screen}>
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
              {t('account.foodTitle')}
            </Text>
          </View>

          <Text variant="label" tone="secondary">
            {t('account.allergies')}
          </Text>
          <View style={styles.wrap}>
            {COMMON.map((key) => (
              <Chip
                key={key}
                label={t(`account.common.${key}`)}
                selected={allergies.includes(label(key))}
                onPress={() => toggle(label(key))}
              />
            ))}
            {extra.map((a) => (
              <Chip key={a} label={a} selected onPress={() => toggle(a)} />
            ))}
          </View>
          <View style={styles.otherRow}>
            <TextInput
              value={other}
              onChangeText={setOther}
              onSubmitEditing={addOther}
              placeholder={t('account.otherAllergy')}
              placeholderTextColor={theme.color.textMuted}
              maxLength={30}
              accessibilityLabel={t('account.otherAllergy')}
              style={[styles.input, styles.flex, noWebOutline]}
            />
            <Button title={t('account.add')} variant="secondary" onPress={addOther} />
          </View>

          <Text variant="label" tone="secondary" style={styles.section}>
            {t('account.jainCount')}
          </Text>
          <View style={styles.stepper}>
            <IconButton
              icon="minus"
              accessibilityLabel={t('account.fewer')}
              onPress={() => setJainCount(Math.max(0, jainCount - 1))}
            />
            <Text variant="title" style={styles.count} accessibilityLiveRegion="polite">
              {jainCount}
            </Text>
            <IconButton
              icon="plus"
              accessibilityLabel={t('account.more')}
              onPress={() => setJainCount(Math.min(MAX_JAIN, jainCount + 1))}
            />
          </View>

          <View style={[styles.switchRow, styles.section]}>
            <Text weight="semibold" style={styles.flex}>
              {t('account.nog')}
            </Text>
            <Switch
              value={noOnionGarlic}
              onValueChange={setNoOnionGarlic}
              accessibilityLabel={t('account.nog')}
              trackColor={{ true: theme.color.primary, false: theme.color.border }}
            />
          </View>

          <Text variant="label" tone="secondary" style={styles.section}>
            {t('account.notes')}
          </Text>
          <TextInput
            value={notes}
            onChangeText={(v) => setNotes(v.slice(0, 200))}
            placeholder={t('account.notesPlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            multiline
            accessibilityLabel={t('account.notes')}
            style={[styles.input, styles.textarea, noWebOutline]}
          />
          <Text variant="small" tone="muted">
            {t('account.foodNote')}
          </Text>

          <Button
            title={t('account.save')}
            disabled={!parsed.success || !online}
            loading={save.isPending}
            onPress={() => {
              if (parsed.success) save.mutate(parsed.data, { onSuccess: () => router.back() });
            }}
            style={styles.section}
          />
          {save.isError ? (
            <Text variant="small" tone="primary">
              {t('common.errorBody')}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  content: { padding: theme.spacing.screenX, gap: 10, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  section: { marginTop: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  otherRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    alignSelf: 'flex-start',
    backgroundColor: theme.color.surface,
    borderRadius: 16,
    padding: 8,
  },
  count: { minWidth: 32, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
