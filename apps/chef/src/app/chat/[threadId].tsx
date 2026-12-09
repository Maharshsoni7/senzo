import {
  ChatView,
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
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMessages, useSendMessage } from '../../features/chat/queries';
import { useOnline } from '../../lib/useOnline';

const timeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// G15. Photos and proposed-menu cards come later.
export default function Chat() {
  const { t } = useTranslation();
  const online = useOnline();
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const chat = useMessages(threadId);
  const send = useSendMessage(threadId);
  const [warnings, setWarnings] = useState<string[]>([]);
  const data = chat.data;

  const onSend = async (body: string) => {
    try {
      const res = await send.mutateAsync(body);
      setWarnings(res.warnings);
      return true;
    } catch {
      setWarnings(['failed']);
      return false;
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KitchenBg variant="header" strip={100} />
      {!online ? <OfflineBanner message={t('common.offline')} /> : null}
      <View style={styles.header}>
        <IconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={() => router.back()}
        />
        <View style={styles.flex}>
          <Text variant="title" accessibilityRole="header">
            {data?.thread.otherName ?? t('chat.title')}
          </Text>
          {data ? (
            <Text variant="small" tone="secondary">
              {data.thread.title}
            </Text>
          ) : null}
        </View>
      </View>
      {chat.isPending ? (
        <View style={styles.pad}>
          <Skeleton height={240} />
        </View>
      ) : !data ? (
        <StateMessage
          title={t('common.error')}
          actionLabel={t('common.retry')}
          onAction={() => void chat.refetch()}
        />
      ) : (
        <ChatView
          messages={data.items.map((m) => ({
            id: m.id,
            mine: m.mine,
            body: m.body,
            time: timeFmt.format(new Date(m.createdAt)),
          }))}
          canSend={data.thread.canSend}
          sending={send.isPending}
          notice={t('chat.notice')}
          warning={warnings.length ? t(`chat.warning.${warnings[0]}`) : null}
          closedText={t('chat.closed')}
          placeholder={t('chat.placeholder')}
          sendLabel={t('chat.send')}
          onSend={onSend}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.backgroundKitchen },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  flex: { flex: 1 },
  pad: { padding: 20 },
});
