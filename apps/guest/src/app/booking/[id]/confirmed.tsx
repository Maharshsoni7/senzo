import { formatINR } from '@senzo/schemas';
import { Button, Skeleton, StateMessage, Text, theme } from '@senzo/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePaymentStatus } from '../../../features/booking/checkout';
import { useBooking } from '../../../features/bookings/queries';

type Step = { title: string; body: string; state: 'done' | 'now' | 'next' };

// G10. The mockup shows the chef already accepted; right after paying the booking waits for them.
export default function Confirmed() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const payment = usePaymentStatus(id);

  if (payment.isError) {
    return (
      <SafeAreaView style={styles.screen}>
        <StateMessage
          title={t('common.error')}
          body={t('common.errorBody')}
          actionLabel={t('common.retry')}
          onAction={() => void payment.refetch()}
        />
      </SafeAreaView>
    );
  }

  if (payment.data?.state === 'expired') {
    return (
      <SafeAreaView style={styles.screen}>
        <StateMessage
          title={t('booked.expired')}
          body={t('booked.expiredBody')}
          actionLabel={t('booked.home')}
          onAction={() => router.replace('/')}
        />
      </SafeAreaView>
    );
  }

  if (!payment.data?.paid) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.center} accessibilityLiveRegion="polite">
          <Skeleton width={64} height={64} radius={32} />
          <Text variant="title">{t('booked.confirming')}</Text>
          <Text tone="muted" style={styles.centerText}>
            {t('booked.confirmingBody')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return <Booked id={id} />;
}

function Booked({ id }: { id: string }) {
  const { t } = useTranslation();
  const b = useBooking(id).data;
  const chef = b?.chef.displayName.split(' ')[0] ?? '';
  const accepted = b ? b.state !== 'requested' : false;
  const steps: Step[] = [
    { title: t('booked.stepPaid'), body: t('booked.stepPaidBody'), state: 'done' },
    {
      title: t('booked.stepWait', { chef }),
      body: t('booked.stepWaitBody'),
      state: accepted ? 'done' : 'now',
    },
    {
      title: t('booked.stepArrive'),
      body: t('booked.stepArriveBody'),
      state: accepted ? 'now' : 'next',
    },
    { title: t('booked.stepCook'), body: t('booked.stepCookBody'), state: 'next' },
    { title: t('booked.stepFinish'), body: t('booked.stepFinishBody'), state: 'next' },
  ];

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text variant="title" accessibilityRole="header">
          {t('booked.title')}
        </Text>
        {b ? (
          <Text variant="mono" tone="muted">
            {t('booked.paid', { price: formatINR(b.price.totalPaise), code: b.code })}
          </Text>
        ) : (
          <Skeleton width={200} height={18} />
        )}

        <View style={styles.steps}>
          {steps.map((s, i) => (
            <View key={s.title} style={styles.step}>
              <View style={styles.rail}>
                <View
                  style={[
                    styles.dot,
                    s.state === 'done' && styles.dotDone,
                    s.state === 'now' && styles.dotNow,
                  ]}
                />
                {i < steps.length - 1 ? (
                  <View style={[styles.line, s.state === 'done' && styles.lineDone]} />
                ) : null}
              </View>
              <View style={styles.stepText}>
                <Text weight={s.state === 'next' ? undefined : 'bold'}>{s.title}</Text>
                <Text variant="small" tone="muted">
                  {s.body}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={t('booked.track')} onPress={() => router.replace(`/booking/${id}`)} />
        <Button title={t('booked.home')} variant="light" onPress={() => router.replace('/')} />
      </View>
    </SafeAreaView>
  );
}

const DOT = 18;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  centerText: { textAlign: 'center' },
  body: { padding: theme.spacing.screenX, gap: 12 },
  steps: { marginTop: 12 },
  step: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: DOT },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  dotDone: { backgroundColor: theme.color.success, borderColor: theme.color.success },
  dotNow: { borderColor: theme.color.primary },
  line: { flex: 1, width: 2, minHeight: 28, backgroundColor: theme.color.border },
  lineDone: { backgroundColor: theme.color.success },
  stepText: { flex: 1, gap: 2, paddingBottom: 18 },
  footer: { padding: theme.spacing.screenX, gap: 10 },
});
