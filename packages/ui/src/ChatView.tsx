import { useRef, useState } from 'react';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Button } from './Button';
import { Text } from './Text';
import { theme } from './theme';

export type ChatBubble = { id: string; mine: boolean; body: string | null; time: string };

/** G15 layout for both apps; the app owns data, copy and sending. */
export function ChatView({
  messages,
  canSend,
  sending,
  notice,
  warning,
  closedText,
  placeholder,
  sendLabel,
  onSend,
}: {
  messages: ChatBubble[];
  canSend: boolean;
  sending: boolean;
  /** Shown above the messages, e.g. "Numbers are hidden". */
  notice: string;
  /** Shown above the composer after a send, e.g. a cash or UPI warning. */
  warning: string | null;
  closedText: string;
  placeholder: string;
  sendLabel: string;
  onSend: (text: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState('');
  const list = useRef<FlashListRef<ChatBubble>>(null);

  const submit = async () => {
    const text = draft.trim();
    if (!text) return;
    if (await onSend(text)) setDraft('');
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <FlashList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={
          <Text variant="small" tone="secondary" style={styles.notice}>
            {notice}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
            <Text style={item.mine ? styles.mineText : undefined}>{item.body ?? ''}</Text>
            <Text variant="small" style={item.mine ? styles.mineTime : styles.time}>
              {item.time}
            </Text>
          </View>
        )}
      />
      {warning ? (
        <Text variant="small" weight="bold" tone="primary" style={styles.warning}>
          {warning}
        </Text>
      ) : null}
      {canSend ? (
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel={placeholder}
            value={draft}
            onChangeText={setDraft}
            placeholder={placeholder}
            placeholderTextColor={theme.color.textMuted}
            maxLength={1000}
            multiline
            style={styles.input}
          />
          <Button
            title={sendLabel}
            disabled={!draft.trim()}
            loading={sending}
            onPress={() => void submit()}
          />
        </View>
      ) : (
        <Text tone="secondary" style={styles.closed}>
          {closedText}
        </Text>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 8 },
  notice: { textAlign: 'center', marginBottom: 8 },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: theme.color.dark },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.borderSoft,
  },
  mineText: { color: theme.color.onDark },
  time: { color: theme.color.textMuted, alignSelf: 'flex-end' },
  mineTime: { color: theme.color.onDarkMuted, alignSelf: 'flex-end' },
  warning: { paddingHorizontal: 16, paddingBottom: 6 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderColor: theme.color.borderSoft,
    backgroundColor: theme.color.surface,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.color.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: theme.color.text,
  },
  closed: { textAlign: 'center', padding: 16 },
});
