import { ApiError, type Address } from '@senzo/api-client';
import {
  Button,
  Card,
  Chip,
  IconButton,
  OfflineBanner,
  Skeleton,
  StateMessage,
  Text,
  theme,
} from '@senzo/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAddresses, useDeleteAddress } from '../../features/account/queries';
import { useOnline } from '../../lib/useOnline';

function AddressCard({ a }: { a: Address }) {
  const { t } = useTranslation();
  const remove = useDeleteAddress();
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <Text weight="bold">{t(`addresses.labels.${a.label}`)}</Text>
        {a.isDefault ? (
          <Text variant="small" tone="success" weight="semibold">
            {t('addresses.default')}
          </Text>
        ) : null}
      </View>
      <Text variant="small">{[a.flat, a.line1].filter(Boolean).join(', ')}</Text>
      <Text variant="small" tone="secondary">
        {a.area}, {a.city} {a.pincode}
      </Text>
      {remove.isError ? (
        <Text variant="small" tone="primary">
          {(remove.error instanceof ApiError && remove.error.problem?.detail) ||
            t('common.errorBody')}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Chip
          label={t('addresses.remove')}
          accessibilityLabel={`${t('addresses.remove')} ${t(`addresses.labels.${a.label}`)}`}
          onPress={() => remove.mutate(a.id)}
        />
      </View>
    </Card>
  );
}

export default function Addresses() {
  const { t } = useTranslation();
  const online = useOnline();
  const list = useAddresses();

  let body;
  if (list.isPending) {
    body = <Skeleton height={96} radius={16} />;
  } else if (!list.data) {
    body = (
      <StateMessage
        title={t('common.error')}
        body={t('common.errorBody')}
        actionLabel={t('common.retry')}
        onAction={() => void list.refetch()}
      />
    );
  } else if (list.data.items.length === 0) {
    body = <StateMessage title={t('addresses.empty')} body={t('addresses.emptyBody')} />;
  } else {
    body = list.data.items.map((a) => <AddressCard key={a.id} a={a} />);
  }

  return (
    <SafeAreaView style={styles.screen}>
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <IconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
          />
          <Text variant="title" accessibilityRole="header">
            {t('addresses.title')}
          </Text>
        </View>
        {body}
        <Button
          title={`+ ${t('addresses.add')}`}
          onPress={() => router.push('/addresses/new')}
          disabled={!online}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: theme.spacing.screenX, gap: 12, paddingBottom: 32 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  card: { gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actions: { flexDirection: 'row', marginTop: 6 },
});
