import { Button, Card, Text } from '@senzo/ui';
import * as Location from 'expo-location';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet } from 'react-native';
import { useSos } from './queries';

/** Best effort: SOS goes out even if the guest refuses location or it times out. */
async function locationIfAllowed() {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return {};
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return {};
  }
}

/** Business rules §5: during every job, with a 112 call one tap away. */
export function SosButton({ bookingId }: { bookingId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const sos = useSos(bookingId);

  if (!open) {
    return <Button title={t('sos.button')} variant="secondary" onPress={() => setOpen(true)} />;
  }

  const alertSupport = async () => {
    setLocating(true);
    const at = await locationIfAllowed();
    setLocating(false);
    sos.mutate(at);
  };

  return (
    <Card style={styles.card} accessibilityLiveRegion="assertive">
      <Text weight="bold">{t('sos.title')}</Text>
      <Button title={t('sos.call112')} onPress={() => void Linking.openURL('tel:112')} />
      {sos.isSuccess ? (
        <Text weight="bold" tone="success">
          {t('sos.sent')}
        </Text>
      ) : (
        <Button
          title={t('sos.alertSupport')}
          variant="secondary"
          loading={locating || sos.isPending}
          onPress={() => void alertSupport()}
        />
      )}
      {sos.isError ? (
        <Text variant="small" weight="bold" tone="primary">
          {t('sos.failed')}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
});
