import { ApiError } from '@senzo/api-client';
import { formatINR, type ReportBody } from '@senzo/schemas';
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
import { useBooking, useReportProblem } from '../../../features/bookings/queries';
import { SosButton } from '../../../features/bookings/SosButton';
import { useMockupY } from '../../../lib/layout';
import { useOnline } from '../../../lib/useOnline';

type ReportCategory = ReportBody['category'];

const CATEGORIES: ReportCategory[] = [
  'food',
  'hygiene',
  'damage',
  'cash_request',
  'safety',
  'other',
];

// G19. Photos wait for a `report` upload kind; "Call support" waits for a support line (Exotel).
export default function Report() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const send = useReportProblem(id);
  const topPad = useMockupY()(52);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState('');
  const b = booking.data;
  const chef = b?.chef.displayName.split(' ')[0] ?? '';

  let content;
  if (booking.isPending) content = <Skeleton height={240} />;
  else if (!b) {
    content = (
      <StateMessage
        title={t('common.error')}
        actionLabel={t('common.retry')}
        onAction={() => void booking.refetch()}
      />
    );
  } else if (send.data) {
    content = (
      <>
        <Card style={styles.gap}>
          <Text variant="label" tone="muted">
            {t('report.ticket', { code: send.data.code })}
          </Text>
          <Text weight="bold" variant="title">
            {t('report.onIt')}
          </Text>
          <Text tone="secondary">{t('report.callBack', { name: chef })}</Text>
          <View style={styles.row}>
            <Text tone="secondary">{t('report.payment')}</Text>
            <Text variant="mono">{t('report.onHold', { amount: formatINR(b.totalPaise) })}</Text>
          </View>
        </Card>
        <Button title={t('change.backToBookings')} onPress={() => router.navigate('/bookings')} />
      </>
    );
  } else {
    const tooLate = send.error instanceof ApiError && send.error.code === 'POLICY_WINDOW_CLOSED';
    content = (
      <>
        <View style={styles.warn}>
          <Text variant="small" weight="bold" style={styles.warnText}>
            {t('report.holdWarning')}
          </Text>
        </View>
        <View style={styles.gap}>
          <Text variant="small" tone="secondary">
            {t('report.unsafe')}
          </Text>
          <SosButton bookingId={b.id} />
        </View>
        <View style={styles.gap}>
          <Text weight="bold">{t('report.what')}</Text>
          <View style={styles.chips}>
            {CATEGORIES.map((c) => (
              <Chip
                key={c}
                label={t(`report.category.${c}`)}
                selected={category === c}
                onPress={() => setCategory(c)}
              />
            ))}
          </View>
        </View>
        <View style={styles.gap}>
          <Text weight="bold">{t('report.more')}</Text>
          <TextInput
            accessibilityLabel={t('report.more')}
            value={details}
            onChangeText={setDetails}
            maxLength={1000}
            multiline
            placeholder={t('report.placeholder')}
            placeholderTextColor={theme.color.textMuted}
            style={styles.input}
          />
        </View>
        {send.error ? (
          <Text variant="small" weight="bold" tone="primary" style={styles.center}>
            {tooLate ? t('report.tooLate') : t('common.error')}
          </Text>
        ) : null}
        <Button
          title={t('report.send')}
          disabled={!category}
          loading={send.isPending}
          onPress={() =>
            category && send.mutate({ category, ...(details.trim() ? { details } : {}) })
          }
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
              {t('report.title')}
            </Text>
            {b ? (
              <Text variant="small" tone="secondary">
                {`${b.code} · ${b.chef.displayName}`}
              </Text>
            ) : null}
          </View>
        </View>
        {content}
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
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  center: { textAlign: 'center' },
  warn: { backgroundColor: theme.color.primarySoft, borderRadius: 12, padding: 12 },
  warnText: { color: theme.color.primaryOnSoft },
  input: {
    minHeight: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    padding: 12,
    textAlignVertical: 'top',
    color: theme.color.text,
  },
});
