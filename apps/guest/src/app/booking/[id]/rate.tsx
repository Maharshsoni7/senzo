import { ApiError } from '@senzo/api-client';
import {
  Button,
  ChefFig,
  IconButton,
  initialsOf,
  KitchenBg,
  lookOf,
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
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBooking, useReviewChef } from '../../../features/bookings/queries';
import { useOnline } from '../../../lib/useOnline';

// G13. The tip row joins when payments exist; the payout line follows docs/screens.md known gaps.
export default function RateChef() {
  const { t } = useTranslation();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const review = useReviewChef(id);
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');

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
  const firstName = b.chef.displayName.split(' ')[0]!;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KitchenBg variant="header" strip={150} />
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
          <View style={styles.avatar}>
            <ChefFig
              look={lookOf(b.chef)}
              initials={initialsOf(b.chef.displayName)}
              width={120}
              bust
            />
          </View>
          <Text variant="titleLarge" accessibilityRole="header" style={styles.center}>
            {t(`rate.title.${b.slot}`)}
          </Text>
          <Text tone="secondary" style={styles.center}>
            {t('rate.payout', { name: firstName })}
          </Text>

          {b.myReview ? (
            <Text weight="semibold" style={styles.center}>
              {t('rate.youRated', { stars: b.myReview.stars })}
            </Text>
          ) : (
            <>
              <StarRating
                value={stars}
                onChange={setStars}
                groupLabel={t('rate.rating')}
                labelFor={(n) => t('rate.stars', { count: n })}
              />
              {stars === 0 ? (
                <Text variant="small" tone="muted" style={styles.center}>
                  {t('rate.pick')}
                </Text>
              ) : null}
              <TextInput
                value={text}
                onChangeText={(v) => setText(v.slice(0, 500))}
                placeholder={t('rate.placeholder')}
                placeholderTextColor={theme.color.textMuted}
                multiline
                accessibilityLabel={t('rate.text')}
                style={[styles.input, noWebOutline]}
              />
              {review.isError ? (
                <Text variant="small" tone="primary" accessibilityRole="alert">
                  {(review.error instanceof ApiError && review.error.problem?.detail) ||
                    t('common.errorBody')}
                </Text>
              ) : null}
              <Button
                title={t('rate.submit')}
                disabled={stars === 0 || !online}
                loading={review.isPending}
                onPress={() =>
                  review.mutate(
                    { stars, ...(text.trim() ? { text: text.trim() } : {}) },
                    { onSuccess: () => router.back() },
                  )
                }
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  flex: { flex: 1 },
  content: { padding: theme.spacing.screenX, gap: 14, paddingBottom: 32 },
  avatar: {
    alignSelf: 'center',
    width: 120,
    height: 120,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: theme.color.primarySoft,
  },
  center: { textAlign: 'center' },
  input: {
    minHeight: 96,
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
});
