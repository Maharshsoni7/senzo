import type { Notification } from '@senzo/api-client';
import {
  IconButton,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { FlashList } from '@shopify/flash-list';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarkRead, useNotifications } from '../features/notifications/queries';
import { useMockupY } from '../lib/layout';
import { useOnline } from '../lib/useOnline';

const c = theme.color;
const BADGES: Record<string, { label: string; bg: string; fg: string }> = {
  'booking.confirmed': { label: 'OK', bg: c.successSoft, fg: c.successText },
  'booking.on_the_way': { label: 'ETA', bg: c.successSoft, fg: c.successText },
  'booking.done': { label: 'OTP', bg: c.primarySoft, fg: c.primaryOnSoft },
  'booking.completed': { label: '★', bg: c.warningSoft, fg: c.warningText },
  'booking.reminder': { label: '⏰', bg: c.surfaceSubtle, fg: c.text },
};
const OTHER = { label: '!', bg: c.primarySoft, fg: c.primaryOnSoft };

const ist = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...opts });
const dayKey = ist({ year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = ist({ hour: 'numeric', minute: '2-digit', hour12: true });
const dayFmt = ist({ weekday: 'short', day: 'numeric', month: 'short' });

type Row =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'item'; key: string; n: Notification; today: boolean };

function Item({ n, today, onOpen }: { n: Notification; today: boolean; onOpen: () => void }) {
  const badge = BADGES[n.event] ?? OTHER;
  const at = new Date(n.createdAt);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !n.read }}
      onPress={onOpen}
      style={({ pressed }) => [styles.item, !n.read && styles.unread, pressed && styles.pressed]}
    >
      <View style={[styles.badge, { backgroundColor: badge.bg }]}>
        <Text variant="label" weight="bold" style={{ color: badge.fg }}>
          {badge.label}
        </Text>
      </View>
      <View style={styles.flex}>
        <Text weight="bold">{n.title}</Text>
        <Text variant="small" tone="secondary">
          {n.body}
        </Text>
        <Text variant="small" tone="muted">
          {today ? timeFmt.format(at) : dayFmt.format(at)}
        </Text>
      </View>
      {!n.read ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

// G20. English copy comes from the server until it follows the user's language.
export default function Notifications() {
  const { t } = useTranslation();
  const online = useOnline();
  const list = useNotifications();
  const markRead = useMarkRead();
  const topPad = useMockupY()(52);

  const header = (
    <View style={[styles.header, { paddingTop: topPad }]}>
      <IconButton icon="back" accessibilityLabel={t('common.back')} onPress={() => router.back()} />
      <Text variant="titleLarge" accessibilityRole="header" style={styles.flex}>
        {t('notifications.title')}
      </Text>
      {list.data?.pages[0]?.unread ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => markRead.mutate(undefined)}
        >
          <Text variant="small" weight="bold" tone="primary">
            {t('notifications.readAll')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  if (list.isPending) {
    return (
      <SafeAreaView style={styles.screen}>
        <KitchenBg variant="header" strip={100} />
        <View style={styles.pad}>{header}</View>
        <View style={styles.skeleton}>
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      </SafeAreaView>
    );
  }
  if (!list.data) {
    return (
      <SafeAreaView style={styles.screen}>
        <KitchenBg variant="header" strip={100} />
        <View style={styles.pad}>{header}</View>
        <StateMessage
          title={t('common.error')}
          actionLabel={t('common.retry')}
          onAction={() => void list.refetch()}
        />
      </SafeAreaView>
    );
  }

  const items = list.data.pages.flatMap((p) => p.items);
  if (items.length === 0) {
    return (
      <SafeAreaView style={styles.screen}>
        <KitchenBg variant="header" strip={100} />
        <View style={styles.pad}>{header}</View>
        <StateMessage title={t('notifications.emptyTitle')} body={t('notifications.emptyBody')} />
      </SafeAreaView>
    );
  }

  const today = dayKey.format(new Date());
  const rows: Row[] = [];
  let section: 'today' | 'earlier' | null = null;
  for (const n of items) {
    const isToday = dayKey.format(new Date(n.createdAt)) === today;
    const next = isToday ? 'today' : 'earlier';
    if (next !== section) {
      section = next;
      rows.push({ kind: 'header', key: `h-${next}`, title: t(`notifications.${next}`) });
    }
    rows.push({ kind: 'item', key: n.id, n, today: isToday });
  }

  const open = (n: Notification) => {
    if (!n.read) markRead.mutate([n.id]);
    if (n.deepLink) router.push(n.deepLink as Href);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        onEndReached={() => {
          if (list.hasNextPage) void list.fetchNextPage();
        }}
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <Text variant="label" tone="secondary" style={styles.section}>
              {item.title}
            </Text>
          ) : (
            <Item n={item.n} today={item.today} onOpen={() => open(item.n)} />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8 },
  skeleton: { gap: 12, paddingHorizontal: 20, marginTop: 40 },
  list: { paddingHorizontal: 20, paddingBottom: 32 },
  section: { marginTop: 32, marginBottom: 12 },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: theme.color.surfaceSubtle,
  },
  unread: { backgroundColor: theme.color.surface },
  pressed: { opacity: 0.85 },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
    backgroundColor: theme.color.primary,
  },
  flex: { flex: 1, gap: 2 },
});
