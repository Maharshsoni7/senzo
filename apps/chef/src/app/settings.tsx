import { formatINR } from '@senzo/schemas';
import {
  Button,
  Card,
  Chip,
  IconButton,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  Text,
  theme,
} from '@senzo/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useDeleteAccount,
  useDeletionCheck,
  usePause,
  useResume,
} from '../features/account/queries';
import { dayLabel } from '../features/jobs/format';
import { usePartnerMe } from '../features/jobs/queries';
import { useMockupY } from '../lib/layout';
import { useOnline } from '../lib/useOnline';

const DURATIONS = ['1w', '2w', 'until_resumed'] as const;

function Pause() {
  const { t } = useTranslation();
  const me = usePartnerMe().data;
  const pause = usePause();
  const resume = useResume();
  if (!me) return <Skeleton height={120} />;

  const paused = me.status === 'paused';
  const canPause = me.status === 'live' || paused;
  return (
    <Card style={styles.gap}>
      <Text variant="label" tone="muted">
        {t('settings.breakLabel')}
      </Text>
      <Text weight="bold">
        {paused
          ? me.pausedUntil
            ? t('settings.pausedUntil', { date: dayLabel(me.pausedUntil) })
            : t('settings.pausedOpen')
          : t('settings.pauseTitle')}
      </Text>
      <Text variant="small" tone="secondary">
        {t('settings.pauseNote')}
      </Text>
      {canPause ? (
        <View style={styles.chips}>
          {DURATIONS.map((d) => (
            <Chip key={d} label={t(`settings.duration.${d}`)} onPress={() => pause.mutate(d)} />
          ))}
        </View>
      ) : (
        <Text variant="small" tone="muted">
          {t('settings.notLive')}
        </Text>
      )}
      {paused ? (
        <Button
          title={t('settings.resume')}
          loading={resume.isPending}
          onPress={() => resume.mutate(undefined)}
        />
      ) : null}
      {pause.isError || resume.isError ? (
        <Text variant="small" weight="bold" tone="primary">
          {t('common.error')}
        </Text>
      ) : null}
    </Card>
  );
}

function DeleteAccount() {
  const { t } = useTranslation();
  const check = useDeletionCheck();
  const remove = useDeleteAccount();
  const [typed, setTyped] = useState('');
  const c = check.data;
  const confirmed = typed.trim() === 'DELETE';

  return (
    <Card style={styles.gap}>
      <Text variant="label" tone="muted">
        {t('settings.deleteLabel')}
      </Text>
      {!c ? (
        <Skeleton height={60} />
      ) : c.canDelete ? null : (
        <View style={styles.gap}>
          <Text weight="semibold">{t('settings.before')}</Text>
          {c.upcoming.map((b) => (
            <Text key={b.code} variant="small" tone="primary">
              {t('settings.blockBooking', {
                code: b.code,
                date: dayLabel(`${b.date}T06:30:00.000Z`),
              })}
            </Text>
          ))}
          {c.pendingPayoutPaise > 0 ? (
            <Text variant="small" tone="primary">
              {t('settings.blockPayout', { amount: formatINR(c.pendingPayoutPaise) })}
            </Text>
          ) : null}
        </View>
      )}
      <Text variant="small" tone="secondary">
        {t('settings.deleteNote')}
      </Text>
      <TextInput
        accessibilityLabel={t('settings.typeDelete')}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        placeholder={t('settings.typeDelete')}
        placeholderTextColor={theme.color.textMuted}
        style={styles.input}
      />
      {remove.isError ? (
        <Text variant="small" weight="bold" tone="primary">
          {t('common.error')}
        </Text>
      ) : null}
      <Button
        title={c && !c.canDelete ? t('settings.finishFirst') : t('settings.delete')}
        variant="secondary"
        disabled={!c?.canDelete || !confirmed}
        loading={remove.isPending}
        onPress={() => remove.mutate()}
      />
    </Card>
  );
}

// C19. Edit profile & bank (C12) and tax statements (C18) aren't built yet.
export default function Settings() {
  const { t } = useTranslation();
  const online = useOnline();
  const topPad = useMockupY()(52);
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
          <Text variant="titleLarge" accessibilityRole="header">
            {t('settings.title')}
          </Text>
        </View>
        <Pause />
        <DeleteAccount />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 16, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gap: { gap: 8 },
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
