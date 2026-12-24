import type { BookingDetail } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import {
  Button,
  Card,
  ChefFig,
  FloorShadow,
  IconButton,
  initialsOf,
  lookOf,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
  useKitchenScale,
  KitchenBg,
} from '@senzo/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBooking } from '../../../features/bookings/queries';
import { SosButton } from '../../../features/bookings/SosButton';
import { useOpenChat } from '../../../features/chat/queries';
import {
  dayLabel,
  stageOf,
  STEPS,
  stepIndex,
  timeLabel,
  type Stage,
} from '../../../features/bookings/stage';
import { useOnline } from '../../../lib/useOnline';

function subtitleArgs(b: BookingDetail) {
  const arriveAt =
    b.onTheWayAt && b.etaMinutes !== null
      ? timeLabel(Date.parse(b.onTheWayAt) + b.etaMinutes * 60_000)
      : null;
  return {
    name: b.chef.displayName,
    day: dayLabel(b.startsAt),
    time: timeLabel(b.startsAt),
    arriveAt: arriveAt ?? timeLabel(b.startsAt),
    startedAt: b.startedAt ? timeLabel(b.startedAt) : '',
    amount: formatINR(b.totalPaise),
  };
}

function Progress({ stage }: { stage: Stage }) {
  const { t } = useTranslation();
  const at = stepIndex(stage);
  return (
    <View style={styles.steps} accessibilityRole="progressbar">
      {STEPS.map((step, i) => (
        <View key={step} style={styles.step}>
          <View style={[styles.bar, i <= at && styles.barOn]} />
          <Text variant="label" tone={i <= at ? 'default' : 'muted'}>
            {t(`booking.stage.${step}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text tone={strong ? 'default' : 'secondary'} weight={strong ? 'bold' : undefined}>
        {label}
      </Text>
      <Text variant="mono" weight={strong ? 'semibold' : undefined}>
        {value}
      </Text>
    </View>
  );
}

// G12. Calls (Exotel) and tips (G13, needs payments) aren't built yet.
export default function LiveBooking() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useBooking(id);
  const openChat = useOpenChat();
  const k = useKitchenScale();
  const insets = useSafeAreaInsets();
  const b = query.data;

  const back = (
    <IconButton icon="back" accessibilityLabel={t('common.back')} onPress={() => router.back()} />
  );

  if (query.isPending) {
    return (
      <SafeAreaView style={styles.screen}>
        <KitchenBg floor={462} />
        {back}
        <View style={styles.skeleton}>
          <Skeleton width="50%" />
          <Skeleton height={220} />
          <Skeleton height={140} />
        </View>
      </SafeAreaView>
    );
  }
  if (!b) {
    return (
      <SafeAreaView style={styles.screen}>
        <KitchenBg floor={462} />
        {back}
        <StateMessage
          title={t('common.error')}
          actionLabel={t('common.retry')}
          onAction={() => void query.refetch()}
        />
      </SafeAreaView>
    );
  }

  const stage = stageOf(b);
  const args = subtitleArgs(b);
  const p = b.price;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Mockup positions (390 wide, y from the screen top) times k. */}
        <View style={{ height: 500 * k }}>
          <KitchenBg floor={462} />
          {!online ? (
            <View style={{ paddingTop: insets.top }}>
              <OfflineBanner message={t('common.offline')} />
            </View>
          ) : null}
          <View style={[styles.topBar, { top: Math.max(insets.top + 8, 52 * k) }]}>
            {back}
            <Text variant="label" tone="secondary">
              {t('booking.header', { code: b.code, day: args.day })}
            </Text>
            <View style={styles.spacer} />
          </View>
          {stepIndex(stage) >= 0 ? (
            <View style={[styles.progress, { top: Math.max(insets.top + 64, 118 * k) }]}>
              <Progress stage={stage} />
            </View>
          ) : null}
          <View style={[styles.floorShadow, { top: 458 * k }]}>
            <FloorShadow width={160 * k} height={24 * k} />
          </View>
          <View style={[styles.chef, { top: 170 * k }]}>
            <ChefFig
              look={lookOf(b.chef)}
              initials={initialsOf(b.chef.displayName)}
              width={144 * k}
            />
          </View>
        </View>

        <View style={styles.status}>
          <Text
            variant="titleLarge"
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={styles.center}
          >
            {t(`booking.title.${stage}`, args)}
          </Text>
          <Text tone="secondary" style={styles.center}>
            {t(`booking.sub.${stage}`, args)}
          </Text>
          {b.otp ? (
            <View
              style={styles.otp}
              accessible
              accessibilityLabel={t('booking.otpA11y', { code: b.otp.code.split('').join(' ') })}
            >
              <Text variant="label" tone="muted">
                {t(b.otp.kind === 'start' ? 'booking.startOtp' : 'booking.finishOtp')}
              </Text>
              <Text variant="mono" weight="semibold" style={styles.otpCode}>
                {b.otp.code}
              </Text>
            </View>
          ) : null}
          {b.otp?.kind === 'finish' ? (
            <View style={styles.warn}>
              <Text variant="small" weight="bold" style={styles.warnText}>
                {t('booking.dontShare')}
              </Text>
            </View>
          ) : null}
          {stage === 'finished' && b.myReview ? (
            <Text weight="semibold" tone="secondary" style={styles.center}>
              {t('rate.youRated', { stars: b.myReview.stars })}
            </Text>
          ) : null}
          {stage === 'finished' && !b.myReview ? (
            <Button
              title={t('rate.cta', { name: b.chef.displayName.split(' ')[0] })}
              onPress={() => router.push({ pathname: '/booking/[id]/rate', params: { id: b.id } })}
            />
          ) : null}
          {['booked', 'on_the_way', 'cooking', 'done', 'finished'].includes(stage) ? (
            <Button
              title={t('chat.withChef', { name: b.chef.displayName.split(' ')[0] })}
              variant="light"
              loading={openChat.isPending}
              onPress={() => openChat.mutate({ bookingId: b.id })}
            />
          ) : null}
          {stage === 'on_the_way' || stage === 'cooking' || stage === 'done' ? (
            <SosButton bookingId={b.id} />
          ) : null}
          {stage === 'cooking' ||
          stage === 'done' ||
          stage === 'finished' ||
          stage === 'no_show' ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={12}
              style={styles.changeLink}
              onPress={() =>
                router.push({ pathname: '/booking/[id]/report', params: { id: b.id } })
              }
            >
              <Text variant="small" weight="bold" tone="secondary" style={styles.center}>
                {t('report.link')}
              </Text>
            </Pressable>
          ) : null}
          {stage === 'waiting' || stage === 'booked' ? (
            <Pressable
              accessibilityRole="link"
              hitSlop={12}
              style={styles.changeLink}
              onPress={() =>
                router.push({ pathname: '/booking/[id]/change', params: { id: b.id } })
              }
            >
              <Text variant="small" weight="bold" tone="secondary" style={styles.center}>
                {t('change.link')}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <Card style={styles.card}>
          <Text variant="label" tone="muted">
            {t('booking.details')}
          </Text>
          <Text weight="bold">{b.menuName ?? t('booking.customMenu')}</Text>
          <Text tone="secondary">
            {t('bookings.when', { day: args.day, time: args.time, count: b.guests })}
          </Text>
          <Text tone="secondary">{b.address.area ?? b.address.line1}</Text>
          {b.items.length > 0 ? (
            <View style={styles.items}>
              {b.items.map((item) => (
                <Text key={`${item.course}-${item.dishName}`} variant="small" tone="secondary">
                  {item.course ? `${item.course} · ${item.dishName}` : item.dishName}
                </Text>
              ))}
            </View>
          ) : null}
        </Card>

        <Card style={styles.card}>
          <Text variant="label" tone="muted">
            {t('booking.payment')}
          </Text>
          <Line label={t('booking.menuTotal')} value={formatINR(p.menuTotalPaise)} />
          <Line
            label={t('booking.convenienceFee')}
            value={formatINR(p.convenienceFeePaise + p.feeGstPaise)}
          />
          {p.processingFeePaise > 0 ? (
            <Line label={t('booking.processingFee')} value={formatINR(p.processingFeePaise)} />
          ) : null}
          {p.promoPaise > 0 ? (
            <Line label={t('booking.promo')} value={`−${formatINR(p.promoPaise)}`} />
          ) : null}
          {p.walletPaise > 0 ? (
            <Line label={t('booking.wallet')} value={`−${formatINR(p.walletPaise)}`} />
          ) : null}
          <Line label={t('booking.total')} value={formatINR(p.totalPaise)} strong />
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  content: { gap: 16, paddingBottom: 40 },
  skeleton: { gap: 12, padding: 20 },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progress: { position: 'absolute', left: 20, right: 20 },
  chef: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  floorShadow: { position: 'absolute', alignSelf: 'center' },
  spacer: { width: theme.size.buttonHeight },
  steps: { flexDirection: 'row', gap: 6, paddingHorizontal: 4 },
  step: { flex: 1, gap: 6 },
  bar: { height: 5, borderRadius: 9, backgroundColor: theme.color.borderCool },
  barOn: { backgroundColor: theme.color.success },
  status: { alignItems: 'center', gap: 10, paddingHorizontal: 20, marginTop: 12 },
  center: { textAlign: 'center' },
  changeLink: { alignSelf: 'center', paddingVertical: 8 },
  otp: {
    backgroundColor: theme.color.surfaceTicket,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.color.textMuted,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  otpCode: { fontSize: 34, lineHeight: 42, letterSpacing: 10, paddingLeft: 10 },
  warn: {
    backgroundColor: theme.color.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  warnText: { color: theme.color.primaryOnSoft },
  card: { gap: 8, marginHorizontal: 20 },
  items: { gap: 2, marginTop: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
});
