import { ApiError, type BookingDetail, type CancellationQuote } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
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
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useBooking,
  useCancelBooking,
  useCancellationQuote,
  useRescheduleBooking,
} from '../../../features/bookings/queries';
import { useAvailability } from '../../../features/chef/queries';
import { dayLabel, timeLabel } from '../../../features/bookings/stage';
import { useMockupY } from '../../../lib/layout';
import { useOnline } from '../../../lib/useOnline';

const REASONS = ['plans', 'other_option', 'guests', 'price', 'other'] as const;
const WINDOWS = ['full', 'half', 'none'] as const;

function Policy({ window }: { window: CancellationQuote['window'] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.gap}>
      <Text variant="label" tone="muted">
        {t('change.policy')}
      </Text>
      {WINDOWS.map((w) => {
        const here = w === window;
        return (
          <View key={w} style={[styles.policyRow, here && styles.policyHere]}>
            <View style={styles.flex}>
              <Text variant="small" weight="bold">
                {t(`change.when.${w}`)}
              </Text>
              <Text variant="small" tone="secondary">
                {t(`change.what.${w}`)}
              </Text>
            </View>
            {here ? (
              <Text variant="label" tone="success">
                {t('change.youAreHere')}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Done({ refundPaise }: { refundPaise: number }) {
  const { t } = useTranslation();
  return (
    <Card style={styles.done}>
      <Text weight="bold" tone="primary">
        {refundPaise > 0 ? t('change.doneTitle') : t('change.doneTitleNoRefund')}
      </Text>
      {refundPaise > 0 ? (
        <Text tone="secondary">{t('change.doneBody', { amount: formatINR(refundPaise) })}</Text>
      ) : null}
    </Card>
  );
}

function Cancel({ b }: { b: BookingDetail }) {
  const { t } = useTranslation();
  const quote = useCancellationQuote(b.id);
  const key = useRef(`${b.id}-${Date.now().toString(36)}`).current;
  const cancel = useCancelBooking(b.id, key);
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);

  if (cancel.data) {
    return (
      <>
        <Done refundPaise={cancel.data.refund.totalPaise} />
        <Button title={t('change.backToBookings')} onPress={() => router.navigate('/bookings')} />
      </>
    );
  }
  if (quote.isPending) return <Skeleton height={240} />;
  if (!quote.data) {
    const closed = quote.error instanceof ApiError && quote.error.status === 409;
    return closed ? (
      <StateMessage title={t('change.closedTitle')} body={t('change.closedBody')} />
    ) : (
      <StateMessage
        title={t('common.error')}
        actionLabel={t('common.retry')}
        onAction={() => void quote.refetch()}
      />
    );
  }

  const q = quote.data;
  const fee = q.paidPaise - q.refund.totalPaise;
  return (
    <>
      <Policy window={q.window} />
      <Card style={styles.gap}>
        <View style={styles.row}>
          <Text tone="secondary">{t('change.paid')}</Text>
          <Text variant="mono">{formatINR(q.paidPaise)}</Text>
        </View>
        <View style={styles.row}>
          <Text tone="secondary">{t('change.fee')}</Text>
          <Text variant="mono">{formatINR(fee)}</Text>
        </View>
        <View style={styles.row}>
          <Text weight="bold">{t('change.youGet')}</Text>
          <Text variant="mono" weight="bold">
            {formatINR(q.refund.totalPaise)}
          </Text>
        </View>
        {q.refund.totalPaise > 0 ? (
          <Text variant="small" tone="muted">
            {q.refund.toWalletPaise > 0
              ? t('change.toCardAndWallet', {
                  card: formatINR(q.refund.toCardPaise),
                  wallet: formatINR(q.refund.toWalletPaise),
                })
              : t('change.toCard')}
          </Text>
        ) : null}
      </Card>

      <View style={styles.gap}>
        <Text weight="bold">{t('change.why')}</Text>
        <View style={styles.chips}>
          {REASONS.map((r) => (
            <Chip
              key={r}
              label={t(`change.reason.${r}`)}
              selected={reason === r}
              onPress={() => setReason(r)}
            />
          ))}
        </View>
      </View>

      {cancel.error ? (
        <Text variant="small" weight="bold" tone="primary" style={styles.center}>
          {cancel.error instanceof ApiError && cancel.error.status === 409
            ? t('change.closedBody')
            : t('common.error')}
        </Text>
      ) : null}
      <Button
        title={
          q.refund.totalPaise > 0
            ? t('change.cta', { amount: formatINR(q.refund.totalPaise) })
            : t('change.ctaNoRefund')
        }
        loading={cancel.isPending}
        onPress={() =>
          cancel.mutate(reason ? t(`change.reason.${reason}`, { lng: 'en' }) : undefined)
        }
      />
    </>
  );
}

const SLOTS = ['lunch', 'dinner', 'late'] as const;
type SlotName = (typeof SLOTS)[number];

const istMonth = (offset: number) => {
  const [y, m] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .split('-')
    .map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + offset, 1));
  return d.toISOString().slice(0, 7);
};
const shortDay = (date: string) => dayLabel(`${date}T06:30:00.000Z`);

function Reschedule({ b }: { b: BookingDetail }) {
  const { t } = useTranslation();
  const first = useAvailability(b.chef.id, istMonth(0));
  const second = useAvailability(b.chef.id, istMonth(1));
  const reschedule = useRescheduleBooking(b.id);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<SlotName | null>(null);
  const chef = b.chef.displayName.split(' ')[0];
  const r = b.reschedule;

  if (r?.status === 'pending') {
    return (
      <Card style={styles.done}>
        <Text weight="bold">{t('change.sentTitle', { name: chef })}</Text>
        <Text tone="secondary">
          {t('change.sentBody', {
            when: `${shortDay(r.date)}, ${t(`when.${r.slot}`)}`,
            until: timeLabel(r.expiresAt),
          })}
        </Text>
      </Card>
    );
  }
  if (!b.canReschedule) {
    return (
      <StateMessage
        title={t('change.noRescheduleTitle')}
        body={r?.status === 'accepted' ? t('change.alreadyMoved') : t('change.rescheduleRule')}
      />
    );
  }

  const days = [...(first.data?.days ?? []), ...(second.data?.days ?? [])].filter(
    (d) => d.open && Date.parse(`${d.date}T23:59:59+05:30`) > Date.now(),
  );
  const picked = days.find((d) => d.date === date);
  const sameAsNow = date === b.date && slot === b.slot;

  return (
    <>
      {r && r.status !== 'accepted' ? (
        <Text variant="small" tone="secondary">
          {t(r.status === 'declined' ? 'change.lastDeclined' : 'change.lastExpired', {
            name: chef,
          })}
        </Text>
      ) : null}
      <Text tone="secondary">{t('change.rescheduleRule', { name: chef })}</Text>
      <View style={styles.gap}>
        <Text weight="bold">{t('change.freeDays', { name: chef })}</Text>
        {first.isPending ? (
          <Skeleton height={40} />
        ) : days.length === 0 ? (
          <Text tone="secondary">{t('change.noDays')}</Text>
        ) : (
          <View style={styles.chips}>
            {days.slice(0, 12).map((d) => (
              <Chip
                key={d.date}
                label={shortDay(d.date)}
                selected={date === d.date}
                onPress={() => {
                  setDate(d.date);
                  setSlot(null);
                }}
              />
            ))}
          </View>
        )}
      </View>
      {picked ? (
        <View style={styles.gap}>
          <Text weight="bold">{t('change.time')}</Text>
          <View style={styles.chips}>
            {SLOTS.filter((s) => picked.slots[s] === 'open').map((s) => (
              <Chip
                key={s}
                label={t(`when.${s}`)}
                selected={slot === s}
                onPress={() => setSlot(s)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {reschedule.error ? (
        <Text variant="small" weight="bold" tone="primary" style={styles.center}>
          {reschedule.error instanceof ApiError &&
          (reschedule.error.code === 'SLOT_TAKEN' || reschedule.error.code === 'SLOT_UNAVAILABLE')
            ? t('when.slotGone')
            : t('common.error')}
        </Text>
      ) : null}
      <Button
        title={t('change.sendRequest')}
        variant="secondary"
        disabled={!date || !slot || sameAsNow}
        loading={reschedule.isPending}
        onPress={() => date && slot && reschedule.mutate({ date, slot })}
      />
    </>
  );
}

// G16.
export default function ChangeBooking() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const topPad = useMockupY()(52);
  const b = booking.data;
  const [tab, setTab] = useState<'cancel' | 'reschedule'>('cancel');

  return (
    <SafeAreaView style={styles.screen}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: topPad }]}>
        <View style={styles.header}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <View style={styles.flex}>
            <Text variant="titleLarge" accessibilityRole="header">
              {t('change.title')}
            </Text>
            {b ? (
              <Text variant="small" tone="secondary">
                {`${b.code} · ${b.chef.displayName} · ${dayLabel(b.startsAt)}, ${timeLabel(b.startsAt)}`}
              </Text>
            ) : null}
          </View>
        </View>
        {booking.isPending ? (
          <Skeleton height={240} />
        ) : b ? (
          <>
            <View style={styles.chips} accessibilityRole="tablist">
              <Chip
                label={t('change.tabCancel')}
                selected={tab === 'cancel'}
                onPress={() => setTab('cancel')}
              />
              <Chip
                label={t('change.tabReschedule')}
                selected={tab === 'reschedule'}
                onPress={() => setTab('reschedule')}
              />
            </View>
            {tab === 'cancel' ? <Cancel b={b} /> : <Reschedule b={b} />}
          </>
        ) : (
          <StateMessage
            title={t('common.error')}
            actionLabel={t('common.retry')}
            onAction={() => void booking.refetch()}
          />
        )}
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
  policyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.color.borderSoft,
    backgroundColor: theme.color.surface,
  },
  policyHere: { borderColor: theme.color.success, backgroundColor: theme.color.successSoft },
  done: { gap: 6, borderWidth: 1, borderColor: theme.color.primary },
});
