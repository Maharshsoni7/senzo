import { ApiError, type CreateBookingBody, type QuoteRequest } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import {
  Button,
  Chip,
  IconButton,
  noWebOutline,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  Ticket,
  TicketRule,
  theme,
} from '@senzo/ui';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddresses } from '../../features/account/queries';
import { PaymentCancelled, useCheckout } from '../../features/booking/checkout';
import { useDraft, type Slot } from '../../features/booking/draft';
import { useQuote } from '../../features/chef/queries';
import { prettyDate } from '../../features/discovery/filters';
import { useOnline } from '../../lib/useOnline';

const SLOT_START: Record<Slot, string> = { lunch: '12:30', dinner: '19:30', late: '21:30' };
const FREE_CANCEL_BEFORE_MS = 48 * 3_600_000;

const istTime = (ms: number) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(ms));

function errorKey(err: unknown) {
  if (err instanceof PaymentCancelled) return 'checkout.cancelled';
  if (err instanceof ApiError) {
    if (err.code && ['SLOT_TAKEN', 'SLOT_UNAVAILABLE', 'SLOT_LOCKED'].includes(err.code)) {
      return 'checkout.slotGone';
    }
    if (err.code === 'BELOW_CHEF_MINIMUM') return 'checkout.belowMinimum';
    if (err.code === 'PROMO_INVALID') return 'checkout.promoInvalid';
  }
  return 'common.errorBody';
}

// G09. Razorpay shows the payment methods itself, so the mockup's method list isn't rebuilt.
export default function Checkout() {
  const { t } = useTranslation();
  const online = useOnline();
  const draft = useDraft();
  const addresses = useAddresses();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<string | undefined>();

  const saved = addresses.data?.items ?? [];
  const address = saved.find((a) => a.id === addressId) ?? saved[0];

  const request = useMemo<QuoteRequest | null>(
    () =>
      draft.menuId && draft.date && draft.slot
        ? {
            menuId: draft.menuId,
            guests: draft.guests,
            foodRule: draft.foodRule,
            options: Object.values(draft.options),
            addons: draft.addons,
            groceriesBy: draft.groceriesBy,
            kitchen: draft.kitchen,
            date: draft.date,
            slot: draft.slot,
            promo,
          }
        : null,
    [draft, promo],
  );
  const quote = useQuote(request);
  const promoRejected = quote.error instanceof ApiError && quote.error.code === 'PROMO_INVALID';

  const body = useMemo<CreateBookingBody | null>(
    () =>
      request?.date && request.slot && address
        ? { ...request, date: request.date, slot: request.slot, addressId: address.id }
        : null,
    [request, address],
  );
  const pay = useCheckout(body);

  if (!draft.menuId || !draft.date || !draft.slot) {
    return (
      <SafeAreaView style={styles.screen}>
        <StateMessage
          title={t('when.pickDay')}
          actionLabel={t('common.back')}
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }

  const q = quote.data;
  const freeCancelUntil =
    Date.parse(`${draft.date}T${SLOT_START[draft.slot]}:00+05:30`) - FREE_CANCEL_BEFORE_MS;

  const onPay = () =>
    pay.mutate(undefined, {
      onSuccess: (r) => router.replace(`/booking/${r.bookingId}/confirmed`),
    });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {!online ? <OfflineBanner message={t('checkout.offline')} /> : null}
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
        />
        <View style={styles.flex}>
          <Text variant="title" accessibilityRole="header">
            {t('checkout.title')}
          </Text>
          <Text variant="small" tone="muted">
            {t('checkout.subtitle', { chef: draft.chefName, guests: draft.guests })}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Ticket style={styles.ticket}>
          <View style={styles.row}>
            <Text variant="label" tone="muted">
              {t('checkout.when')}
            </Text>
            <Text weight="semibold">
              {`${prettyDate(draft.date)} · ${t(`when.${draft.slot}`)}`}
            </Text>
          </View>
          <View style={styles.row}>
            <Text variant="label" tone="muted">
              {t('checkout.where')}
            </Text>
            {addresses.isPending ? (
              <Skeleton width={120} height={18} />
            ) : address ? (
              <Text weight="semibold">{`${t(`addresses.labels.${address.label}`)} · ${address.area}`}</Text>
            ) : null}
          </View>
          {saved.length > 1 ? (
            <View style={styles.chips}>
              {saved.map((a) => (
                <Chip
                  key={a.id}
                  label={a.area}
                  selected={address?.id === a.id}
                  onPress={() => setAddressId(a.id)}
                />
              ))}
            </View>
          ) : null}
          {!addresses.isPending && !address ? (
            <StateMessage
              title={t('checkout.noAddress')}
              actionLabel={t('checkout.addAddress')}
              onAction={() => router.push('/addresses/new')}
            />
          ) : null}

          <TicketRule />

          {quote.isPending && !q ? (
            <Skeleton height={120} />
          ) : q ? (
            <View style={styles.lines}>
              <PriceLine
                label={t('checkout.menu', {
                  guests: q.guests,
                  price: formatINR(q.perGuestPaise),
                })}
                value={formatINR(q.menuTotalPaise)}
              />
              <PriceLine
                label={t('checkout.platformFee')}
                value={formatINR(q.convenienceFeePaise + q.convenienceFeeGstPaise)}
              />
              <PriceLine label={t('checkout.processing')} value={formatINR(q.processingFeePaise)} />
              {q.promo ? (
                <PriceLine label={q.promo.code} value={`−${formatINR(q.promo.discountPaise)}`} />
              ) : null}
              <PriceLine label={t('checkout.total')} value={formatINR(q.totalPaise)} strong />
            </View>
          ) : (
            <StateMessage
              title={t(errorKey(quote.error))}
              actionLabel={
                promoRejected ? t('checkout.promoRemove', { code: promo }) : t('common.retry')
              }
              onAction={() => (promoRejected ? setPromo(undefined) : void quote.refetch())}
            />
          )}

          {promo && !promoRejected ? (
            <Button
              title={t('checkout.promoRemove', { code: promo })}
              variant="light"
              onPress={() => setPromo(undefined)}
            />
          ) : (
            <View style={styles.promoRow}>
              <TextInput
                value={promoInput}
                onChangeText={setPromoInput}
                placeholder={t('checkout.promoPlaceholder')}
                autoCapitalize="characters"
                accessibilityLabel={t('checkout.promoPlaceholder')}
                style={[styles.input, noWebOutline]}
              />
              <Button
                title={t('checkout.promoApply')}
                variant="secondary"
                disabled={!promoInput.trim()}
                onPress={() => setPromo(promoInput.trim().toUpperCase())}
              />
            </View>
          )}
        </Ticket>

        <View style={styles.note}>
          <Text variant="label">{t('checkout.held')}</Text>
          <Text variant="small" tone="muted">
            {t('checkout.heldBody')}
          </Text>
        </View>
        {freeCancelUntil > Date.now() ? (
          <Text variant="small" tone="muted">
            {t('checkout.freeCancel', { when: istTime(freeCancelUntil) })}
          </Text>
        ) : null}
        <Text variant="small" tone="muted">
          {t('checkout.methods')}
        </Text>
        {pay.error ? (
          <Text tone="primary" accessibilityLiveRegion="polite">
            {t(errorKey(pay.error))}
          </Text>
        ) : null}
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <Button
          title={
            pay.isPending
              ? t('checkout.paying')
              : q
                ? t('checkout.pay', { price: formatINR(q.totalPaise) })
                : t('checkout.title')
          }
          disabled={!online || !q?.bookable || !body || pay.isPending}
          onPress={onPay}
        />
      </SafeAreaView>
    </SafeAreaView>
  );
}

function PriceLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text
        weight={strong ? 'bold' : undefined}
        tone={strong ? 'default' : 'muted'}
        style={styles.flex}
      >
        {label}
      </Text>
      <Text variant="mono" weight={strong ? 'bold' : undefined}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: theme.spacing.screenX },
  body: { paddingHorizontal: theme.spacing.screenX, paddingBottom: 32, gap: 14 },
  ticket: { gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lines: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  promoRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: theme.color.surface,
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    color: theme.color.text,
  },
  note: {
    gap: 4,
    padding: 14,
    borderRadius: theme.radius.small,
    backgroundColor: theme.color.successSoft,
  },
  footer: {
    paddingHorizontal: theme.spacing.screenX,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
    backgroundColor: theme.color.background,
  },
});
