import { useKitchenScale } from '@senzo/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Mockups measure y from the top of the screen, status bar included. Returns the padding that
 * puts content at mockup `y` inside a SafeAreaView.
 */
export function useMockupY() {
  const k = useKitchenScale();
  const top = useSafeAreaInsets().top;
  return (y: number) => Math.max(8, y * k - top);
}
