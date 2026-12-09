import { ApiError, type PartnerMenuRequest } from '@senzo/api-client';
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
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel, timeLeft } from '../../features/jobs/format';
import { ChatButton } from '../../features/chat/ChatButton';
import { Stepper } from '../../features/menus/Stepper';
import { useMyMenus } from '../../features/menus/queries';
import { useOnboarding } from '../../features/onboarding/queries';
import {
  usePartnerRequest,
  useProposalEarnings,
  useSendProposal,
} from '../../features/requests/queries';
import { useMockupY } from '../../lib/layout';
import { useOnline } from '../../lib/useOnline';

const PRICE_STEP = 5_000;
const HELPER_FROM_GUESTS = 20;

function Details({ r }: { r: PartnerMenuRequest }) {
  const { t } = useTranslation();
  const line = (label: string, value: string) => (
    <View style={styles.row}>
      <Text variant="label" tone="muted" style={styles.label}>
        {label}
      </Text>
      <Text variant="small" style={styles.flex}>
        {value}
      </Text>
    </View>
  );
  const budget =
    r.budget.maxPaise === null
      ? `${formatINR(r.budget.minPaise)}+`
      : `${formatINR(r.budget.minPaise)}–${formatINR(r.budget.maxPaise)}`;
  return (
    <Card style={styles.gap}>
      <Text variant="label" tone="muted">
        {`${r.code} · ${r.guestName}`}
      </Text>
      <Text weight="bold" variant="title">
        {t('requests.headline', { occasion: r.occasion, count: r.guests })}
      </Text>
      <Text tone="secondary">
        {`${dayLabel(`${r.date}T06:30:00.000Z`)} · ${t(`slot.${r.slot}`)} · ${r.area}`}
      </Text>
      {line(
        t('requests.food'),
        [...r.cuisines, t(`requests.rule.${r.foodRule}`)].filter(Boolean).join(' · '),
      )}
      {line(t('requests.budget'), t('requests.perGuest', { range: budget }))}
      {r.mustHaves ? line(t('requests.mustHave'), r.mustHaves) : null}
      {line(t('requests.groceries'), t(`requests.groceriesBy.${r.groceries}`))}
    </Card>
  );
}

function Reply({ r }: { r: PartnerMenuRequest }) {
  const { t } = useTranslation();
  const menus = useMyMenus().data?.items ?? [];
  const specialties = useOnboarding().data?.dishes ?? [];
  const send = useSendProposal(r.id);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [price, setPrice] = useState(r.budget.minPaise);
  const [helper, setHelper] = useState(r.guests >= HELPER_FROM_GUESTS);
  const [note, setNote] = useState('');
  const earnings = useProposalEarnings(r.id, price).data;

  const startFrom = (menuId: string) => {
    const m = menus.find((x) => x.id === menuId);
    if (!m) return;
    setName(m.name);
    setPicked(m.courses.flatMap((c) => c.options.map((o) => ({ id: o.dishId, name: o.dishName }))));
    const band = m.bands.find((b) => r.guests >= b.minGuests && r.guests <= b.maxGuests);
    if (band) setPrice(band.pricePerGuestPaise);
  };

  const fit =
    price < r.budget.minPaise
      ? 'below'
      : r.budget.maxPaise !== null && price > r.budget.maxPaise
        ? 'above'
        : 'within';

  return (
    <>
      <View style={styles.gap}>
        <Text variant="label" tone="secondary">
          {t('requests.startFrom')}
        </Text>
        <View style={styles.chips}>
          {menus.map((m) => (
            <Chip
              key={m.id}
              label={m.name}
              selected={name === m.name}
              onPress={() => startFrom(m.id)}
            />
          ))}
        </View>
        <TextInput
          accessibilityLabel={t('requests.menuName')}
          value={name}
          onChangeText={setName}
          maxLength={60}
          placeholder={t('requests.menuName')}
          placeholderTextColor={theme.color.textMuted}
          style={styles.input}
        />
        {picked.map((d) => (
          <View key={d.id} style={styles.row}>
            <Text style={styles.flex}>{d.name}</Text>
            <IconButton
              icon="close"
              accessibilityLabel={t('requests.removeDish', { name: d.name })}
              onPress={() => setPicked((cur) => cur.filter((x) => x.id !== d.id))}
            />
          </View>
        ))}
        <Text variant="small" tone="secondary">
          {t('requests.addSpecialties')}
        </Text>
        <View style={styles.chips}>
          {specialties
            .filter((d) => !picked.some((p) => p.id === d.id))
            .map((d) => (
              <Chip
                key={d.id}
                label={`+ ${d.name}`}
                onPress={() => setPicked((cur) => [...cur, { id: d.id, name: d.name }])}
              />
            ))}
        </View>
      </View>

      <Card style={styles.gap}>
        <View style={styles.row}>
          <Text variant="label" tone="secondary" style={styles.flex}>
            {t('requests.pricePerGuest')}
          </Text>
          <Stepper
            label={t('requests.pricePerGuest')}
            value={formatINR(price)}
            onStep={(dir) => setPrice((p) => Math.max(PRICE_STEP, p + dir * PRICE_STEP))}
            lowerLabel={t('requests.lower')}
            raiseLabel={t('requests.raise')}
          />
        </View>
        <Text variant="small" tone={fit === 'within' ? 'success' : 'primary'}>
          {t(`requests.fit.${fit}`)}
        </Text>
        {earnings ? (
          <>
            <View style={styles.row}>
              <Text tone="secondary">
                {t('requests.gross', { price: formatINR(price), count: r.guests })}
              </Text>
              <Text variant="mono">{formatINR(earnings.grossPaise)}</Text>
            </View>
            <View style={styles.row}>
              <Text tone="secondary">{t('requests.fee')}</Text>
              <Text variant="mono">{`−${formatINR(earnings.feePaise)}`}</Text>
            </View>
            <View style={styles.row}>
              <Text weight="bold">{t('requests.youEarn')}</Text>
              <Text variant="mono" weight="bold">
                {formatINR(earnings.earnPaise)}
              </Text>
            </View>
          </>
        ) : null}
      </Card>

      <View style={styles.gap}>
        <Chip label={t('requests.helper')} selected={helper} onPress={() => setHelper((h) => !h)} />
        <Text variant="small" tone="muted">
          {t('requests.helperNote')}
        </Text>
        <TextInput
          accessibilityLabel={t('requests.note', { name: r.guestName })}
          value={note}
          onChangeText={setNote}
          maxLength={300}
          multiline
          placeholder={t('requests.note', { name: r.guestName })}
          placeholderTextColor={theme.color.textMuted}
          style={[styles.input, styles.note]}
        />
      </View>

      {send.error ? (
        <Text variant="small" weight="bold" tone="primary">
          {send.error instanceof ApiError && send.error.status === 409
            ? t('requests.closed')
            : t('common.error')}
        </Text>
      ) : null}
      <Button
        title={t('requests.send')}
        disabled={!name.trim() || picked.length === 0}
        loading={send.isPending}
        onPress={() =>
          send.mutate({
            name: name.trim(),
            dishIds: picked.map((d) => d.id),
            pricePerGuestPaise: price,
            bringsHelper: helper,
            note: note.trim() || null,
          })
        }
      />
    </>
  );
}

function Sent({ r }: { r: PartnerMenuRequest }) {
  const { t } = useTranslation();
  const p = r.myProposal!;
  return (
    <Card style={styles.gap}>
      <Text weight="bold" tone="success">
        {t('requests.sentTitle')}
      </Text>
      <Text weight="bold">{p.menu.name}</Text>
      <Text variant="small" tone="secondary">
        {p.menu.dishes.map((d) => d.name).join(' · ')}
      </Text>
      <Text variant="mono">
        {t('requests.sentPrice', {
          price: formatINR(p.pricePerGuestPaise),
          total: formatINR(p.menuTotalPaise),
        })}
      </Text>
      <Text variant="small" tone="muted">
        {p.status === 'sent' ? t('requests.held') : t(`requests.proposal.${p.status}`)}
      </Text>
      <ChatButton subject={{ proposalId: p.id }} />
    </Card>
  );
}

// C21. Requests show the area only; the guest's address and number unlock when they book.
export default function MenuRequestReply() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = usePartnerRequest(id);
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
    const left = r.status === 'open' ? timeLeft(r.replyDeadlineAt) : null;
    body = (
      <>
        <Text variant="small" tone="secondary" accessibilityLiveRegion="polite">
          {t('requests.progress', { invited: r.invitedChefs, replies: r.replies }) +
            (left ? ` · ${t('requests.replyIn', { time: left })}` : '')}
        </Text>
        <Details r={r} />
        {r.myProposal ? (
          <Sent r={r} />
        ) : r.status === 'open' ? (
          <Reply r={r} />
        ) : (
          <StateMessage title={t('requests.closedTitle')} body={t('requests.closed')} />
        )}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: topPad }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <Text variant="titleLarge" accessibilityRole="header" style={styles.flex}>
            {t('requests.one')}
          </Text>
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
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { width: 90 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.color.text,
  },
  note: { minHeight: 80, textAlignVertical: 'top' },
});
