import { ApiError } from '@senzo/api-client';
import { GuestTag } from '@senzo/schemas';
import {
  Button,
  IconButton,
  initialsOf,
  noWebOutline,
  OfflineBanner,
  StarRating,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dayLabel } from '../../../features/jobs/format';
import { usePartnerBooking, useRateGuest } from '../../../features/jobs/queries';
import { useOnline } from '../../../lib/useOnline';

const COMPLAINTS: GuestTag[] = ['kitchen_not_ready', 'extra_work', 'rude'];

// C15. Private: stored for Senzo's team only; the guest never sees it.
export default function RateGuest() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = usePartnerBooking(id);
  const rate = useRateGuest(id);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<GuestTag[]>([]);
  const [note, setNote] = useState('');
  const [doNotMatch, setDoNotMatch] = useState(false);

  const b = booking.data;
  if (!b) {
    return (
      <SafeAreaView style={styles.screen}>
        {booking.isPending ? null : (
          <StateMessage
            title={t('common.error')}
            body={t('common.errorBody')}
            actionLabel={t('common.retry')}
            onAction={() => void booking.refetch()}
          />
        )}
      </SafeAreaView>
    );
  }
  const name = b.guestName.split(' ')[0]!;
  const toggle = (tag: GuestTag) =>
    setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <View style={styles.initials}>
            <Text variant="title" weight="extrabold" tone="primary">
              {initialsOf(b.guestName)}
            </Text>
          </View>
          <Text variant="titleLarge" accessibilityRole="header" style={styles.center}>
            {t('rateGuest.title', { name })}
          </Text>
          <Text variant="small" tone="secondary" style={styles.center}>
            {t('rateGuest.sub', { day: dayLabel(b.startsAt), count: b.guests })}
          </Text>

          <StarRating
            value={stars}
            onChange={setStars}
            groupLabel={t('rateGuest.rating')}
            labelFor={(n) => t('rateGuest.stars', { count: n })}
          />
          {stars === 0 ? (
            <Text variant="small" tone="muted" style={styles.center}>
              {t('rateGuest.pick')}
            </Text>
          ) : null}

          <View style={styles.tags}>
            {GuestTag.options.map((tag) => {
              const on = tags.includes(tag);
              const bad = COMPLAINTS.includes(tag);
              return (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => toggle(tag)}
                  hitSlop={4}
                  style={[styles.tag, on && (bad ? styles.tagBad : styles.tagOn)]}
                >
                  <Text
                    variant="small"
                    weight="semibold"
                    style={{ color: on ? theme.color.onDark : theme.color.text }}
                  >
                    {t(`rateGuest.tags.${tag}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={note}
            onChangeText={(v) => setNote(v.slice(0, 500))}
            placeholder={t('rateGuest.notePlaceholder')}
            placeholderTextColor={theme.color.textMuted}
            multiline
            accessibilityLabel={t('rateGuest.note')}
            style={[styles.input, noWebOutline]}
          />

          <View style={styles.block}>
            <View style={styles.flex}>
              <Text weight="semibold">{t('rateGuest.block', { name })}</Text>
              <Text variant="small" tone="secondary">
                {t('rateGuest.blockBody')}
              </Text>
            </View>
            <Switch
              value={doNotMatch}
              onValueChange={setDoNotMatch}
              accessibilityLabel={t('rateGuest.block', { name })}
              trackColor={{ true: theme.color.primary, false: theme.color.border }}
            />
          </View>

          {rate.isError ? (
            <Text variant="small" tone="primary" accessibilityRole="alert">
              {(rate.error instanceof ApiError && rate.error.problem?.detail) ||
                t('common.errorBody')}
            </Text>
          ) : null}
          <Button
            title={t('rateGuest.submit')}
            disabled={stars === 0 || !online}
            loading={rate.isPending}
            onPress={() =>
              rate.mutate(
                { stars, tags, doNotMatch, ...(note.trim() ? { note: note.trim() } : {}) },
                { onSuccess: () => router.navigate('/') },
              )
            }
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  content: { padding: 20, gap: 14, paddingBottom: 32 },
  initials: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.primarySoft,
  },
  center: { textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  tag: {
    minHeight: 36,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  tagOn: { backgroundColor: theme.color.dark, borderColor: theme.color.dark },
  tagBad: { backgroundColor: theme.color.primaryOnSoft, borderColor: theme.color.primaryOnSoft },
  input: {
    minHeight: 84,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    textAlignVertical: 'top',
    backgroundColor: theme.color.surface,
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    color: theme.color.text,
  },
  block: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: theme.color.surface,
  },
});
