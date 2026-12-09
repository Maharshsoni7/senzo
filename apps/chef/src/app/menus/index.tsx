import type { PartnerMenu } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import {
  Button,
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
import { useMyMenus } from '../../features/menus/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

function MenuRow({ m }: { m: PartnerMenu }) {
  const { t } = useTranslation();
  const dishes = m.courses.reduce((n, c) => n + c.options.length, 0);
  const from = Math.min(...m.bands.map((b) => b.pricePerGuestPaise));
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/menus/[id]', params: { id: m.id } })}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={styles.row}>
        <View style={styles.flex}>
          <Text weight="bold">{m.name}</Text>
          <Text variant="small" tone="secondary">
            {dishes > 0
              ? t('menus.summary', { count: dishes, price: formatINR(from) })
              : t('menus.empty')}
          </Text>
        </View>
        <View style={[styles.badge, m.isLive ? styles.live : styles.hidden]}>
          <Text variant="label" tone={m.isLive ? 'success' : 'muted'}>
            {m.isLive ? t('menus.live') : t('menus.hidden')}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

// C20.
export default function Menus() {
  const { t } = useTranslation();
  const online = useOnline();
  const menus = useMyMenus();
  const topPad = useMockupY()(52);
  const items = menus.data?.items ?? [];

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
              {t('menus.title')}
            </Text>
            <Text variant="small" tone="secondary">
              {t('menus.subtitle')}
            </Text>
          </View>
        </View>
        {menus.isPending ? (
          <Skeleton height={160} />
        ) : !menus.data ? (
          <StateMessage
            title={t('common.error')}
            actionLabel={t('common.retry')}
            onAction={() => void menus.refetch()}
          />
        ) : (
          <>
            {items.length === 0 ? (
              <StateMessage title={t('menus.noneTitle')} body={t('menus.noneBody')} />
            ) : (
              items.map((m) => <MenuRow key={m.id} m={m} />)
            )}
            <Text variant="small" tone="muted">
              {t('menus.liveCount', { count: items.filter((m) => m.isLive).length })}
            </Text>
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          title={t('menus.create')}
          onPress={() => router.push({ pathname: '/menus/[id]', params: { id: 'new' } })}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 12, paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  live: { backgroundColor: theme.color.successSoft },
  hidden: { backgroundColor: theme.color.surfaceSubtle },
  pressed: { opacity: 0.85 },
  footer: { paddingHorizontal: 20, paddingBottom: 24 },
});
