import { Button } from '@senzo/ui';
import { useTranslation } from 'react-i18next';
import { useOpenChat } from './queries';

export function ChatButton({
  subject,
}: {
  subject: { bookingId: string } | { proposalId: string };
}) {
  const { t } = useTranslation();
  const open = useOpenChat();
  return (
    <Button
      title={t('chat.withGuest')}
      variant="light"
      loading={open.isPending}
      onPress={() => open.mutate(subject)}
    />
  );
}
