import type { PartnerBookingDetail } from '@senzo/api-client';
import { formatINR } from '@senzo/schemas';
import { Button, Text, Ticket } from '@senzo/ui';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { jobErrorMessage, timeLabel } from '../../../features/jobs/format';
import { JobScreen, jobStyles } from '../../../features/jobs/JobScreen';
import { readLocationOnce } from '../../../features/jobs/location';
import { useAtDoor, useNoShow } from '../../../features/jobs/queries';

const WAIT_MS = 30 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function Recorded({ b }: { b: PartnerBookingDetail }) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <Text variant="label" tone="primary" style={jobStyles.center}>
        {t('noShow.recorded')}
      </Text>
      <Text variant="mono" weight="semibold" style={[styles.big, jobStyles.center]}>
        {formatINR(b.earningsPaise)}
      </Text>
      <Text tone="secondary" style={jobStyles.center}>
        {t('noShow.fee')}
      </Text>
      <Text variant="small" tone="secondary" style={jobStyles.center}>
        {t('noShow.dispute')}
      </Text>
    </View>
  );
}

function Waiting({ b }: { b: PartnerBookingDetail }) {
  const { t } = useTranslation();
  const now = useNow();
  const left = b.noShowFrom ? Math.max(0, Date.parse(b.noShowFrom) - now) : WAIT_MS;
  const s = Math.floor((WAIT_MS - left) / 1000);
  return (
    <View style={styles.block}>
      <Text
        variant="mono"
        weight="semibold"
        style={[styles.big, jobStyles.center]}
        accessibilityRole="timer"
      >
        {`${pad(Math.floor(s / 60))}:${pad(s % 60)}`}
      </Text>
      <Text variant="small" tone="secondary" style={jobStyles.center}>
        {t('noShow.ofWait')}
      </Text>
      {b.atDoorAt ? (
        <Ticket style={jobStyles.row}>
          <Text>{t('noShow.atDoor')}</Text>
          <Text variant="mono" tone="secondary">
            {timeLabel(b.atDoorAt)}
          </Text>
        </Ticket>
      ) : (
        <Text tone="secondary" style={jobStyles.center}>
          {t('noShow.logFirst')}
        </Text>
      )}
    </View>
  );
}

function Footer({ b }: { b: PartnerBookingDetail }) {
  const { t } = useTranslation();
  const now = useNow();
  const atDoor = useAtDoor(b.id);
  const noShow = useNoShow(b.id);
  const [locating, setLocating] = useState(false);
  const [noLocation, setNoLocation] = useState(false);

  if (b.state === 'no_show') {
    return <Button title={t('job.home')} onPress={() => router.navigate('/')} />;
  }

  const logDoor = async () => {
    setNoLocation(false);
    setLocating(true);
    const at = await readLocationOnce().catch(() => null);
    setLocating(false);
    if (at) atDoor.mutate(at);
    else setNoLocation(true);
  };

  const error = atDoor.error ?? noShow.error;
  const message = locating
    ? t('job.locating')
    : noLocation
      ? t('job.locationNeeded')
      : error
        ? jobErrorMessage(error, t)
        : t('noShow.doorHint');

  if (!b.atDoorAt) {
    return (
      <>
        <Text variant="small" tone="secondary" style={jobStyles.error}>
          {message}
        </Text>
        <Button
          title={t('noShow.imAtDoor')}
          loading={locating || atDoor.isPending}
          onPress={() => void logDoor()}
        />
      </>
    );
  }

  const ready = b.noShowFrom !== null && now >= Date.parse(b.noShowFrom);
  return (
    <>
      {error ? (
        <Text variant="small" tone="primary" style={jobStyles.error}>
          {jobErrorMessage(error, t)}
        </Text>
      ) : null}
      <Button
        title={ready ? t('noShow.mark') : t('noShow.after30')}
        disabled={!ready}
        loading={noShow.isPending}
        onPress={() => noShow.mutate()}
      />
    </>
  );
}

// C14. Calls wait for Exotel masked numbers; the door log is the evidence for now.
export default function NoShowScreen() {
  const { t } = useTranslation();
  return (
    <JobScreen title={() => t('noShow.title')} footer={(b) => <Footer b={b} />}>
      {(b) => (
        <>
          <Text tone="secondary">{t('job.header', { name: b.guestName, count: b.guests })}</Text>
          {b.state === 'no_show' ? <Recorded b={b} /> : <Waiting b={b} />}
        </>
      )}
    </JobScreen>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 24, gap: 12 },
  big: { fontSize: 44, lineHeight: 52 },
});
