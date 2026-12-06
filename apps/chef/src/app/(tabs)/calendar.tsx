import {
  ApiError,
  type ChefMonthAvailability,
  type PartnerBookingSummary,
} from '@senzo/api-client';
import {
  IconButton,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel, screenFor } from '../../features/jobs/format';
import { useMyAvailability, usePartnerBookings, useSetDay } from '../../features/jobs/queries';
import { useOnline } from '../../lib/useOnline';

const MONTHS_AHEAD = 2;
const istNow = () => new Date(Date.now() + 5.5 * 3_600_000);
const istToday = () => istNow().toISOString().slice(0, 10);

function monthAt(offset: number) {
  const d = istNow();
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
  return m.toISOString().slice(0, 7);
}
const monthName = (month: string) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

type Day = ChefMonthAvailability['days'][number];
type Status = 'booked' | 'open' | 'off' | 'past';

function statusOf(d: Day, today: string): Status {
  if (Object.values(d.slots).includes('booked')) return 'booked';
  if (d.date < today) return 'past';
  return d.open ? 'open' : 'off';
}

const CELL: Record<Status, { bg: string; fg: string; border: string }> = {
  booked: { bg: theme.color.dark, fg: theme.color.onDark, border: theme.color.dark },
  open: {
    bg: theme.color.successSoft,
    fg: theme.color.successText,
    border: theme.color.successText,
  },
  off: { bg: theme.color.surfaceSubtle, fg: theme.color.textSecondary, border: 'transparent' },
  past: { bg: 'transparent', fg: theme.color.textMuted, border: 'transparent' },
};

function JobRow({ b }: { b: PartnerBookingSummary }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(screenFor(b))}
      style={({ pressed }) => [styles.job, pressed && styles.pressed]}
    >
      <Text variant="small" style={styles.flex}>
        {t('calendar.job', {
          day: dayLabel(b.startsAt),
          name: b.guestName,
          slot: t(`slot.${b.slot}`).toLowerCase(),
        })}
      </Text>
      <Text variant="small" tone="secondary">
        {t('calendar.guests', { count: b.guests })}
      </Text>
    </Pressable>
  );
}

// C10.
export default function Calendar() {
  const { t } = useTranslation();
  const online = useOnline();
  const [offset, setOffset] = useState(0);
  const month = monthAt(offset);
  const today = istToday();
  const cal = useMyAvailability(month);
  const setDay = useSetDay(month);
  const requests = usePartnerBookings('requests');
  const upcoming = usePartnerBookings('upcoming');
  const weekdays = t('calendar.weekdays', { returnObjects: true }) as string[];

  const jobs = [...(requests.data?.items ?? []), ...(upcoming.data?.items ?? [])]
    .filter((b) => b.date.startsWith(month))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  let grid;
  if (cal.isPending) {
    grid = <Skeleton height={280} radius={16} />;
  } else if (!cal.data) {
    grid = (
      <StateMessage
        title={t('common.error')}
        body={t('common.errorBody')}
        actionLabel={t('common.retry')}
        onAction={() => void cal.refetch()}
      />
    );
  } else {
    const lead = new Date(`${month}-01T00:00:00Z`).getUTCDay();
    const cells: (Day | null)[] = [...Array<null>(lead).fill(null), ...cal.data.days];
    grid = (
      <View style={styles.card}>
        <View style={styles.week}>
          {weekdays.map((w, i) => (
            <Text key={i} variant="small" tone="secondary" style={styles.weekday}>
              {w}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {cells.map((d, i) => {
            if (!d) return <View key={`blank-${i}`} style={styles.cell} />;
            const status = statusOf(d, today);
            const locked = status === 'booked' || status === 'past' || !online;
            const n = Number(d.date.slice(8));
            const c = CELL[status];
            return (
              <View key={d.date} style={styles.cell}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.dayLabel', {
                    day: n,
                    month: monthName(month).split(' ')[0],
                    status: t(`calendar.${status}`).toLowerCase(),
                  })}
                  accessibilityState={{ disabled: locked, selected: status === 'open' }}
                  disabled={locked}
                  onPress={() => setDay.mutate({ date: d.date, open: status === 'off' })}
                  style={[styles.day, { backgroundColor: c.bg, borderColor: c.border }]}
                >
                  <Text
                    weight="semibold"
                    style={[{ color: c.fg }, status === 'off' ? styles.struck : null]}
                  >
                    {n}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        <View style={styles.legend}>
          {(['booked', 'open', 'off'] as const).map((s) => (
            <View key={s} style={styles.legendItem}>
              <View
                style={[styles.dot, { backgroundColor: CELL[s].bg, borderColor: CELL[s].border }]}
              />
              <Text variant="small" tone="secondary">
                {t(`calendar.${s}`)}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <View style={styles.flex}>
            <Text variant="titleLarge" accessibilityRole="header">
              {monthName(month)}
            </Text>
            <Text variant="small" tone="secondary">
              {t('calendar.hint')}
            </Text>
          </View>
        </View>
        <View style={styles.monthNav}>
          {offset > 0 ? (
            <IconButton
              icon="back"
              accessibilityLabel={t('calendar.prev')}
              onPress={() => setOffset(offset - 1)}
            />
          ) : (
            <View style={styles.navSpacer} />
          )}
          {offset < MONTHS_AHEAD ? (
            <IconButton
              icon="forward"
              accessibilityLabel={t('calendar.next')}
              onPress={() => setOffset(offset + 1)}
            />
          ) : null}
        </View>

        {grid}
        {setDay.isError ? (
          <Text variant="small" tone="primary" accessibilityRole="alert">
            {(setDay.error instanceof ApiError && setDay.error.problem?.detail) ||
              t('common.errorBody')}
          </Text>
        ) : null}

        <Text variant="label" tone="secondary" style={styles.section}>
          {t('calendar.bookedList')}
        </Text>
        {jobs.length > 0 ? (
          jobs.map((b) => <JobRow key={b.id} b={b} />)
        ) : (
          <Text variant="small" tone="secondary">
            {t('calendar.noBookings')}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 10, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  monthNav: { flexDirection: 'row', justifyContent: 'space-between' },
  navSpacer: { width: 44 },
  card: { backgroundColor: theme.color.surface, borderRadius: 16, padding: 12, gap: 8 },
  week: { flexDirection: 'row' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  day: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  struck: { textDecorationLine: 'line-through' },
  legend: { flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 4, borderWidth: 1.5 },
  section: { marginTop: 14 },
  job: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    backgroundColor: theme.color.surface,
    borderRadius: 12,
  },
  pressed: { opacity: 0.85 },
});
