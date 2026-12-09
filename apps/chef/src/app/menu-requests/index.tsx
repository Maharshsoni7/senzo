import type { PartnerMenuRequest } from '@senzo/api-client';
import {
  Card,
  IconButton,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel, timeLeft } from '../../features/jobs/format';
import { usePartnerRequests } from '../../features/requests/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

function RequestRow({ r }: { r: PartnerMenuRequest }) {
  const { t } = useTranslation();
  const left = r.status === 'open' && !r.myProposal ? timeLeft(r.replyDeadlineAt) : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/menu-requests/[id]', params: { id: r.id } })}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={styles.gap}>
        <View style={styles.row}>
          <Text variant="label" tone="muted">
            {`${r.code} · ${r.guestName}`}
          </Text>
          <Text variant="label" tone={left ? 'primary' : 'muted'}>
            {r.myProposal
              ? t('requests.sent')
              : left
                ? t('requests.replyIn', { time: left })
                : t(`requests.status.${r.status}`)}
          </Text>
        </View>
        <Text weight="bold">
          {t('requests.headline', { occasion: r.occasion, count: r.guests })}
        </Text>
        <Text variant="small" tone="secondary">
          {`${dayLabel(`${r.date}T06:30:00.000Z`)} · ${t(`slot.${r.slot}`)} · ${r.area}`}
        </Text>
      </Card>
    </Pressable>
  );
}

// C21 list; C04 links here until the home screen shows requests inline.
export default function MenuRequests() {
  const { t } = useTranslation();
  const online = useOnline();
  const list = usePartnerRequests();
  const topPad = useMockupY()(52);
  const items = list.data?.items ?? [];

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
          <Text variant="titleLarge" accessibilityRole="header" style={styles.flex}>
            {t('requests.title')}
          </Text>
        </View>
        {list.isPending ? (
          <Skeleton height={160} />
        ) : !list.data ? (
          <StateMessage
            title={t('common.error')}
            actionLabel={t('common.retry')}
            onAction={() => void list.refetch()}
          />
        ) : items.length === 0 ? (
          <StateMessage title={t('requests.noneTitle')} body={t('requests.noneBody')} />
        ) : (
          items.map((r) => <RequestRow key={r.id} r={r} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 12, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  flex: { flex: 1 },
  gap: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pressed: { opacity: 0.85 },
});
