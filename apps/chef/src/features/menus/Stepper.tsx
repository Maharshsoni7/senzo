import { IconButton, Text } from '@senzo/ui';
import { StyleSheet, View } from 'react-native';

export function Stepper({
  label,
  value,
  onStep,
  lowerLabel,
  raiseLabel,
}: {
  label: string;
  value: string;
  onStep: (direction: -1 | 1) => void;
  lowerLabel: string;
  raiseLabel: string;
}) {
  return (
    <View style={styles.row} accessibilityLabel={label}>
      <IconButton icon="minus" accessibilityLabel={lowerLabel} onPress={() => onStep(-1)} />
      <Text variant="mono" weight="semibold" style={styles.value}>
        {value}
      </Text>
      <IconButton icon="plus" accessibilityLabel={raiseLabel} onPress={() => onStep(1)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  value: { minWidth: 72, textAlign: 'center' },
});
