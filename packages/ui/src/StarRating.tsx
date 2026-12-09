import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme } from './theme';

const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';

/** 1–5 stars as a radio group; `labelFor(n)` names each star for screen readers. */
export function StarRating({
  value,
  onChange,
  labelFor,
  groupLabel,
  size = 44,
}: {
  value: number;
  onChange: (stars: number) => void;
  labelFor: (stars: number) => string;
  groupLabel: string;
  size?: number;
}) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={groupLabel}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={labelFor(n)}
          accessibilityState={{ checked: value === n }}
          onPress={() => onChange(n)}
          hitSlop={4}
          style={{ width: size, height: size }}
        >
          <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path
              d={STAR}
              fill={n <= value ? theme.color.primary : 'none'}
              stroke={n <= value ? theme.color.primary : theme.color.border}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          </Svg>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
});
