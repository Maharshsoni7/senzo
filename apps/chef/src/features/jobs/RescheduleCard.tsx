import type { PartnerBookingDetail } from '@senzo/api-client';
import { Button, Card, Text } from '@senzo/ui';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { dayLabel, jobErrorMessage, timeLabel } from './format';
import { useAnswerReschedule } from './queries';

/** G16 from the chef's side; shown only while the guest's request is waiting. */
export function RescheduleCard({ b }: { b: PartnerBookingDetail }) {
  const { t } = useTranslation();
  const answer = useAnswerReschedule(b.id);
  const r = b.reschedule;
  if (r?.status !== 'pending') return null;

  return (
    <Card style={styles.card} accessibilityLiveRegion="polite">
      <Text weight="bold">{t('reschedule.title', { name: b.guestName })}</Text>
      <Text tone="secondary">
        {t('reschedule.body', {
          from: `${dayLabel(b.startsAt)}, ${t(`slot.${b.slot}`)}`,
          to: `${dayLabel(`${r.date}T06:30:00.000Z`)}, ${t(`slot.${r.slot}`)}`,
        })}
      </Text>
      <Text variant="small" tone="muted">
        {t('reschedule.answerBy', { time: timeLabel(r.expiresAt) })}
      </Text>
      {answer.error ? (
        <Text variant="small" weight="bold" tone="primary">
          {jobErrorMessage(answer.error, t)}
        </Text>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button
            title={t('reschedule.keep')}
            variant="light"
            disabled={answer.isPending}
            onPress={() => answer.mutate(false)}
          />
        </View>
        <View style={styles.flex}>
          <Button
            title={t('reschedule.accept')}
            loading={answer.isPending}
            onPress={() => answer.mutate(true)}
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  flex: { flex: 1 },
});
