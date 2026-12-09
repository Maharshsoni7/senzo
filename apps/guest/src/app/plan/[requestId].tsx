import type { MenuRequest } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import {
  Button,
  Card,
  ChefFig,
  IconButton,
  initialsOf,
  KitchenBg,
  lookOf,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel, timeLabel } from '../../features/bookings/stage';
import { useOpenChat } from '../../features/chat/queries';
import { useMenuRequest } from '../../features/plan/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

type Proposal = MenuRequest['proposals'][number];

function ProposalCard({ p, guests }: { p: Proposal; guests: number }) {
  const { t } = useTranslation();
  const held = p.status === 'sent';
  const openChat = useOpenChat();
  return (
    <Card style={[styles.gap, !held && styles.faded]}>
      <View style={styles.row}>
        <View style={styles.avatar}>
          <ChefFig
            look={lookOf(p.chef)}
            initials={initialsOf(p.chef.displayName)}
            width={48}
            bust
          />
        </View>
        <View style={styles.flex}>
          <Text weight="bold">{p.chef.displayName}</Text>
          {p.chef.ratingAvg !== null ? (
            <Text variant="small" tone="secondary">
              {t('proposals.rating', { rating: p.chef.ratingAvg, count: p.chef.ratingCount })}
            </Text>
          ) : null}
        </View>
      </View>
      <Text weight="bold">{p.menu.name}</Text>
      <Text variant="small" tone="secondary">
        {p.menu.dishes.map((d) => d.name).join(' · ')}
      </Text>
      {p.bringsHelper ? (
        <Text variant="small" tone="success">
          {t('proposals.helper')}
        </Text>
      ) : null}
      {p.note ? <Text variant="small">{`“${p.note}”`}</Text> : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text variant="mono" weight="semibold">
            {t('proposals.perGuest', { price: formatINR(p.pricePerGuestPaise) })}
          </Text>
          <Text variant="small" tone="muted">
            {t('proposals.total', { total: formatINR(p.menuTotalPaise), count: guests })}
          </Text>
        </View>
        <Text variant="small" tone={held ? 'secondary' : 'muted'}>
          {held
            ? t('proposals.heldUntil', { time: timeLabel(p.heldUntil) })
            : t(`proposals.status.${p.status}`)}
        </Text>
      </View>
      <Button
        title={t('chat.withChef', { name: p.chef.displayName.split(' ')[0] })}
        variant="light"
        loading={openChat.isPending}
        onPress={() => openChat.mutate({ proposalId: p.id })}
      />
      <Button
        title={t('proposals.book')}
        variant="secondary"
        disabled
        accessibilityHint={t('proposals.bookSoon')}
      />
    </Card>
  );
}

// G24. Booking a proposal goes through checkout, which waits for payments; chat waits for G15.
export default function Proposals() {
  const { t } = useTranslation();
  const online = useOnline();
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const request = useMenuRequest(requestId);
  const topPad = useMockupY()(52);
  const r = request.data;

  let body;
  if (request.isPending) body = <Skeleton height={320} />;
  else if (!r) {
    body = (
      <StateMessage
        title={t('common.error')}
        actionLabel={t('common.retry')}
        onAction={() => void request.refetch()}
      />
    );
  } else {
    const n = r.proposals.length;
    const status =
      r.status === 'open'
        ? t('proposals.waiting', {
            count: n,
            invited: r.invitedChefs,
            time: timeLabel(r.replyDeadlineAt),
          })
        : r.status === 'expired'
          ? t('proposals.noReplies')
          : t('proposals.allIn', { count: n });
    body = (
      <>
        <Text tone="secondary">
          {`${r.occasion} · ${t('plan.guests', { count: r.guests })} · ${dayLabel(`${r.date}T06:30:00.000Z`)} ${t(`when.${r.slot}`)}`}
        </Text>
        <Text weight="semibold" accessibilityLiveRegion="polite">
          {status}
        </Text>
        {n === 0 && r.status === 'open' ? (
          <StateMessage title={t('proposals.emptyTitle')} body={t('proposals.emptyBody')} />
        ) : null}
        {r.proposals.map((p) => (
          <ProposalCard key={p.id} p={p} guests={r.guests} />
        ))}
        {n > 0 ? (
          <Text variant="small" tone="muted">
            {t('proposals.bookSoon')}
          </Text>
        ) : null}
      </>
    );
  }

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
              {t('proposals.title')}
            </Text>
            {r ? (
              <Text variant="small" tone="secondary">
                {r.code}
              </Text>
            ) : null}
          </View>
        </View>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { padding: 20, gap: 16, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
  gap: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  faded: { opacity: 0.6 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: theme.color.primarySoft,
  },
});
