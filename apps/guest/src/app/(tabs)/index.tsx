import { formatINR } from '@senzo/schemas';
import {
  Button,
  Chip,
  Icon,
  IconButton,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  KitchenBg,
  theme,
  useKitchenScale,
} from '@senzo/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LineUp } from '../../features/discovery/LineUp';
import { useChefs, useDebounced } from '../../features/discovery/useChefs';
import { useUnreadCount } from '../../features/notifications/queries';
import { useOnline } from '../../lib/useOnline';

const LOGO_RATIO = 2400 / 646;

// G04. "View & book" opens the profile (G07) instead of the mockup's preview sheet.
export default function Home() {
  const { t } = useTranslation();
  const online = useOnline();
  const unread = useUnreadCount().data ?? 0;
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const query = useDebounced(q.trim());
  const isJain = query.toLowerCase() === 'jain';
  const chefs = useChefs({ ...(isJain ? { rule: 'jain' } : query ? { q: query } : {}), limit: 50 });

  const items = chefs.data?.items ?? [];
  const index = Math.min(active, Math.max(0, items.length - 1));
  const current = items[index];
  const words = t('home.words', { returnObjects: true }) as string[];
  const k = useKitchenScale();
  const openChef = (slug: string) => router.push({ pathname: '/chef/[slug]', params: { slug } });
  const insets = useSafeAreaInsets();

  // Positions are the mockup's (390 wide, y from the top of the screen) times k.
  return (
    <View style={styles.screen}>
      <KitchenBg floor={564} />
      {!online ? (
        <View style={{ paddingTop: insets.top }}>
          <OfflineBanner message={t('common.offline')} />
        </View>
      ) : null}

      <View style={[styles.top, { top: Math.max(insets.top + 8, 52 * k) }]}>
        <IconButton
          icon="calendar"
          accessibilityLabel={t('home.bookings')}
          onPress={() => router.push('/bookings')}
        />
        <IconButton
          icon="search"
          accessibilityLabel={t('search.label')}
          onPress={() => router.push('/search')}
        />
        <View style={styles.spacer} />
        <View>
          <IconButton
            icon="bell"
            accessibilityLabel={
              unread ? t('notifications.unread', { count: unread }) : t('notifications.title')
            }
            onPress={() => router.push('/notifications')}
          />
          {unread ? <View style={styles.unreadDot} pointerEvents="none" /> : null}
        </View>
        <IconButton
          icon="user"
          accessibilityLabel={t('home.account')}
          onPress={() => router.push('/account')}
        />
      </View>

      <View style={[styles.signWrap, { top: Math.max(insets.top - 10, 34 * k) }]}>
        <View style={styles.wires}>
          <View style={[styles.wire, styles.wireLeft]} />
          <View style={[styles.wire, styles.wireRight]} />
        </View>
        <View style={styles.sign}>
          <Text variant="label" tone="onDarkMuted" style={styles.signKicker}>
            {t('home.kicker')}
          </Text>
          <Image
            source={require('../../../assets/images/logo-on-dark.png')}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="Senzo"
          />
        </View>
      </View>

      <View style={[styles.search, { top: Math.max(insets.top + 72, 124 * k) }]}>
        <View style={styles.pill}>
          <Icon name="search" color={theme.color.textMuted} />
          <TextInput
            value={q}
            onChangeText={(text) => {
              setQ(text);
              setActive(0);
            }}
            onFocus={() => setFocused(true)}
            placeholder={t('home.searchPlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            accessibilityLabel={t('home.searchLabel')}
            returnKeyType="search"
            style={styles.input}
          />
          {q ? (
            <Pressable
              onPress={() => setQ('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear"
            >
              <Icon name="close" color={theme.color.textMuted} />
            </Pressable>
          ) : null}
        </View>
        {focused || q ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.words}
          >
            {words.map((w) => (
              <Chip
                key={w}
                label={w}
                selected={q.toLowerCase() === w.toLowerCase()}
                onPress={() => {
                  setQ(q.toLowerCase() === w.toLowerCase() ? '' : w);
                  setActive(0);
                }}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>

      <View style={[styles.stage, { top: 200 * k, height: 400 * k, paddingBottom: 36 * k }]}>
        {chefs.isPending ? (
          <Skeleton width={150 * k} height={300 * k} radius={75 * k} />
        ) : items.length > 0 ? (
          <LineUp
            chefs={items}
            active={index}
            onChange={setActive}
            onOpen={(c) => openChef(c.slug)}
            scale={k}
          />
        ) : null}
      </View>

      <View style={[styles.below, { top: 608 * k }]}>
        {chefs.isError && items.length === 0 ? (
          <StateMessage
            title={t('common.error')}
            body={t('common.errorBody')}
            actionLabel={t('common.retry')}
            onAction={() => void chefs.refetch()}
          />
        ) : !chefs.isPending && items.length === 0 ? (
          <StateMessage
            title={query ? t('home.empty', { q: query }) : t('home.noChefs')}
            actionLabel={t('home.askChefs')}
            onAction={() => router.push('/plan')}
          />
        ) : current ? (
          <>
            <View style={styles.caption} accessibilityLiveRegion="polite">
              <Text variant="title" weight="extrabold">
                {current.displayName}
              </Text>
              <Text variant="mono" tone="muted" style={styles.meta}>
                {t('home.caption', {
                  cuisine: current.cuisines[0] ?? current.headline ?? '',
                  price: formatINR(current.fromPricePaise),
                })}
                {current.ratingAvg !== null
                  ? ` · ${t('home.rating', { rating: current.ratingAvg })}`
                  : ''}
              </Text>
            </View>
            <View style={styles.controls}>
              <IconButton
                icon="back"
                accessibilityLabel={t('home.prev')}
                onPress={() => setActive((index - 1 + items.length) % items.length)}
              />
              <Button
                title={t('home.viewBook')}
                variant="dark"
                style={styles.cta}
                onPress={() => openChef(current.slug)}
              />
              <IconButton
                icon="forward"
                accessibilityLabel={t('home.next')}
                onPress={() => setActive((index + 1) % items.length)}
              />
            </View>
            <Text variant="small" tone="muted" style={styles.counter}>
              {t('home.counter', { n: index + 1, total: items.length })}
            </Text>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 8, zIndex: 5 },
  spacer: { flex: 1 },
  unreadDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.color.primary,
    borderWidth: 2,
    borderColor: theme.color.surface,
  },
  signWrap: { position: 'absolute', alignSelf: 'center', alignItems: 'center', zIndex: 4 },
  wires: { width: 120, height: 20 },
  wire: { position: 'absolute', top: 0, width: 2, height: 22, backgroundColor: '#6F757B' },
  wireLeft: { left: 20, transform: [{ rotate: '14deg' }] },
  wireRight: { right: 20, transform: [{ rotate: '-14deg' }] },
  sign: {
    backgroundColor: theme.color.dark,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: '#3A4045',
    paddingTop: 5,
    paddingBottom: 7,
    paddingHorizontal: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  signKicker: { fontSize: 8, letterSpacing: 2 },
  logo: { width: 96, height: 96 / LOGO_RATIO, marginTop: 4 },
  search: { position: 'absolute', left: 20, right: 20, zIndex: 5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: theme.radius.chip,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.borderCool,
  },
  input: { flex: 1, fontFamily: theme.fonts.regular, fontSize: 15, color: theme.color.text },
  words: { gap: 8, paddingVertical: 10 },
  stage: {
    position: 'absolute',
    left: 0,
    right: 0,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  below: { position: 'absolute', left: 20, right: 20, alignItems: 'stretch' },
  caption: { alignItems: 'center', gap: 2 },
  meta: { fontSize: 13 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  cta: { flex: 1 },
  counter: { textAlign: 'center', marginTop: 10 },
});
