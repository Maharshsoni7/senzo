import { logout, type FoodProfile } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import {
  Button,
  Card,
  IconButton,
  initialsOf,
  KitchenBg,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMe } from '../../features/account/queries';
import { queryClient } from '../../lib/query';
import { signOut } from '../../lib/session';
import { useOnline } from '../../lib/useOnline';

/** "+91 98000 00101" */
const phoneLabel = (e164: string) =>
  e164.startsWith('+91') && e164.length === 13 ? `+91 ${e164.slice(3, 8)} ${e164.slice(8)}` : e164;

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function foodChips(p: FoodProfile, t: TFunction) {
  return [
    ...p.allergies.map((a) => t('account.allergy', { name: capitalise(a) })),
    p.jainCount > 0 ? t('account.jain', { count: p.jainCount }) : null,
    p.noOnionGarlic ? t('account.noOnionGarlic') : null,
    p.notes,
  ].filter((x): x is string => !!x);
}

// G14. Payments, favourites, invoices, help and chef mode join when their screens exist.
export default function Account() {
  const { t } = useTranslation();
  const online = useOnline();
  const me = useMe();
  const out = useMutation({
    // Sign out locally even if the server call fails (offline, expired token).
    mutationFn: () => logout().catch(() => undefined),
    onSettled: async () => {
      queryClient.clear();
      await signOut();
    },
  });

  const header = (
    <View style={styles.top}>
      <IconButton icon="back" accessibilityLabel={t('common.back')} onPress={() => router.back()} />
      <Text variant="titleLarge" accessibilityRole="header">
        {t('account.title')}
      </Text>
    </View>
  );
  const logOut = (
    <Button
      title={t('account.signOut')}
      variant="secondary"
      loading={out.isPending}
      onPress={() => out.mutate()}
      style={styles.logOut}
    />
  );

  let body;
  if (me.isPending) {
    body = (
      <>
        <Skeleton height={84} radius={16} />
        <Skeleton height={120} radius={16} />
        <Skeleton height={56} radius={16} />
      </>
    );
  } else if (!me.data) {
    body = (
      <StateMessage
        title={t('common.error')}
        body={t('common.errorBody')}
        actionLabel={t('common.retry')}
        onAction={() => void me.refetch()}
      />
    );
  } else {
    const m = me.data;
    const chips = foodChips(m.foodProfile, t);
    body = (
      <>
        <Card style={styles.profile}>
          <View style={styles.initials}>
            <Text weight="extrabold" tone="primary">
              {initialsOf(m.name ?? '?')}
            </Text>
          </View>
          <View style={styles.flex}>
            <Text variant="bodyLarge" weight="bold">
              {m.name ?? t('account.noName')}
            </Text>
            <Text variant="small" tone="secondary">
              {phoneLabel(m.phone)}
            </Text>
          </View>
          <View style={styles.wallet}>
            <Text variant="mono" weight="semibold">
              {formatINR(m.walletPaise)}
            </Text>
            <Text variant="small" tone="secondary">
              {t('account.wallet')}
            </Text>
          </View>
        </Card>

        <Card style={styles.food}>
          <View style={styles.row}>
            <Text weight="bold">{t('account.food')}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('account.edit')} ${t('account.food')}`}
              onPress={() => router.push('/account/food-profile')}
              hitSlop={10}
            >
              <Text variant="small" weight="bold" tone="primary">
                {t('account.edit')}
              </Text>
            </Pressable>
          </View>
          {chips.length > 0 ? (
            <View style={styles.chips}>
              {chips.map((c) => (
                <View key={c} style={styles.chip}>
                  <Text variant="small" weight="semibold">
                    {c}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text variant="small" tone="secondary">
              {t('account.foodNone')}
            </Text>
          )}
          <Text variant="small" tone="muted">
            {t('account.foodNote')}
          </Text>
        </Card>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/addresses')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text weight="semibold">{t('account.addresses')}</Text>
          <Text tone="secondary">{m.addressCount} →</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/plan')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text weight="semibold">{t('account.plan')}</Text>
          <Text tone="secondary">→</Text>
        </Pressable>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={me.isRefetching} onRefresh={() => void me.refetch()} />
        }
      >
        {header}
        {body}
        {logOut}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: theme.spacing.screenX, gap: 12, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  initials: {
    width: 48,
    height: 48,
    borderRadius: 999,
    backgroundColor: theme.color.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  wallet: { alignItems: 'flex-end' },
  food: { gap: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    backgroundColor: theme.color.surfaceSubtle,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  link: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 16,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.color.borderSoft,
  },
  pressed: { opacity: 0.85 },
  logOut: { marginTop: 12 },
});
