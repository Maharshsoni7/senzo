import type { PartnerBookingSummary } from '@senzo/api-client';
import { formatINR, type PartnerJobOutcome } from '@senzo/schemas';
import { Chip, IconButton, OfflineBanner, Skeleton, StateMessage, Text, theme } from '@senzo/ui';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel } from '../../features/jobs/format';
import { usePartnerMe, usePastJobs } from '../../features/jobs/queries';
import { useOnline } from '../../lib/useOnline';

const FILTERS = ['all', 'completed', 'cancelled', 'no_show'] as const;
type Filter = (typeof FILTERS)[number];

const BADGE: Record<PartnerJobOutcome, { bg: string; fg: string }> = {
  completed: { bg: theme.color.successSoft, fg: theme.color.successText },
  cancelled: { bg: theme.color.surfaceSubtle, fg: theme.color.textSecondary },
  no_show: { bg: theme.color.primarySoft, fg: theme.color.primaryOnSoft },
};

function note(b: PartnerBookingSummary, t: TFunction) {
  if (b.outcome === 'no_show') return t('past.noShow');
  if (b.outcome === 'cancelled') {
    if (b.state === 'declined') return t('past.youDeclined');
    if (b.state === 'refunded') return t('past.refunded');
    return t('past.guestCancelled');
  }
  return [
    b.guestStars ? t('past.stars', { stars: b.guestStars }) : t('past.noRating'),
    b.tipPaise > 0 ? t('past.tip', { amount: formatINR(b.tipPaise) }) : null,
    b.foodRule === 'jain' ? t('past.jain') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function JobRow({ b }: { b: PartnerBookingSummary }) {
  const { t } = useTranslation();
  const outcome = b.outcome ?? 'completed';
  const earned = b.earningsPaise + b.tipPaise;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text variant="mono" tone="secondary" style={styles.small}>
          {dayLabel(b.startsAt)} · {b.code}
        </Text>
        <View style={[styles.badge, { backgroundColor: BADGE[outcome].bg }]}>
          <Text variant="small" weight="extrabold" style={{ color: BADGE[outcome].fg }}>
            {t(`past.status.${outcome}`)}
          </Text>
        </View>
      </View>
      <View style={[styles.row, styles.baseline]}>
        <Text variant="bodyLarge" weight="extrabold" style={styles.flex}>
          {t('past.guests', { name: b.guestName, count: b.guests })}
        </Text>
        <Text variant="mono" weight="semibold">
          {earned > 0 ? `+${formatINR(earned)}` : formatINR(0)}
        </Text>
      </View>
      <Text variant="small" tone="secondary">
        {note(b, t)}
      </Text>
    </View>
  );
}

// C16.
export default function PastJobs() {
  const { t } = useTranslation();
  const online = useOnline();
  const [filter, setFilter] = useState<Filter>('all');
  const me = usePartnerMe();
  const jobs = usePastJobs(filter === 'all' ? undefined : filter);
  const items = jobs.data?.pages.flatMap((p) => p.items) ?? [];

  const stats = me.data
    ? me.data.ratingAvg !== null
      ? t('past.stats', { count: me.data.jobsDone, rating: me.data.ratingAvg.toFixed(1) })
      : t('past.statsNoRating', { count: me.data.jobsDone })
    : null;

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <IconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
        />
        <View style={styles.flex}>
          <Text variant="title" accessibilityRole="header">
            {t('past.title')}
          </Text>
          {stats ? (
            <Text variant="small" tone="secondary">
              {stats}
            </Text>
          ) : null}
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}
      >
        {FILTERS.map((f) => (
          <Chip
            key={f}
            label={t(`past.filter.${f}`)}
            selected={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
    </View>
  );

  let body;
  if (jobs.isPending) {
    body = (
      <View style={styles.list}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={92} radius={14} />
        ))}
      </View>
    );
  } else if (!jobs.data) {
    body = (
      <StateMessage
        title={t('common.error')}
        body={t('common.errorBody')}
        actionLabel={t('common.retry')}
        onAction={() => void jobs.refetch()}
      />
    );
  } else {
    body = (
      <FlashList
        data={items}
        keyExtractor={(b) => b.id}
        renderItem={({ item }) => <JobRow b={item} />}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        onEndReached={() => {
          if (jobs.hasNextPage && !jobs.isFetchingNextPage) void jobs.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl refreshing={jobs.isRefetching} onRefresh={() => void jobs.refetch()} />
        }
        ListEmptyComponent={
          filter === 'all' ? (
            <StateMessage title={t('past.empty')} body={t('past.emptyBody')} />
          ) : (
            <StateMessage title={t('past.emptyFilter')} body={t('past.emptyFilterBody')} />
          )
        }
      />
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      {header}
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  header: { paddingHorizontal: 20, paddingTop: 16, gap: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  filters: { gap: 6, paddingBottom: 14 },
  list: { paddingHorizontal: 20, paddingBottom: 24, gap: 10 },
  separator: { height: 10 },
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.color.borderSoft,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 6,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  baseline: { alignItems: 'baseline' },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  small: { fontSize: 11 },
  flex: { flex: 1 },
});
