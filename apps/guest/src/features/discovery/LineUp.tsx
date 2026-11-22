import type { ChefCard } from '@senzo/api-client';
import { ChefFig, FloorShadow, initialsOf, lookFor } from '@senzo/ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

// G04 mockup values, in mockup px (multiplied by `scale`). CSS transitions, as in the mockup:
// real CSS on web, native animations on the phone.
const SLOT = 150;
const FOOT = 36;
const SIDE_LIFT = 30;
const SIDE_SCALE = 0.7;
const SWIPE_PX = 40;
const TRACK_MS = 550;
const TRACK_CURVE = 'cubic-bezier(0.25, 0.8, 0.25, 1)';
const SETTLE_MS = 450;

const BOB = {
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -5 }] },
  '100%': { transform: [{ translateY: 0 }] },
};

/** The SVG is the expensive part; it never changes when the line-up moves. */
const Figure = memo(function Figure({ chef, width }: { chef: ChefCard; width: number }) {
  return <ChefFig look={lookFor(chef.id)} initials={initialsOf(chef.displayName)} width={width} />;
});

function Slot({
  chef,
  offset,
  scale,
  onPress,
}: {
  chef: ChefCard;
  offset: number;
  scale: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const front = offset === 0;
  const reduced = useReducedMotion();
  const w = SLOT * scale;
  const place = {
    opacity: Math.abs(offset) <= 1 ? 1 : 0,
    transform: [{ translateY: front ? 0 : -SIDE_LIFT * scale }, { scale: front ? 1 : SIDE_SCALE }],
    transitionProperty: ['transform', 'opacity'],
    transitionDuration: reduced ? 0 : SETTLE_MS,
    transitionTimingFunction: 'ease',
  };

  return (
    // The front chef stays on top while neighbours slide behind it (mockup layering).
    <View style={{ width: w, zIndex: front ? 2 : 1 }}>
      <Animated.View style={[styles.shadow, { bottom: (FOOT - 12) * scale }, place]}>
        <FloorShadow width={w} height={24 * scale} />
      </Animated.View>
      <Animated.View style={[styles.figure, { width: w, bottom: FOOT * scale }, place]}>
        <Animated.View
          style={
            front && !reduced
              ? {
                  animationName: BOB,
                  animationDuration: '2.8s',
                  animationTimingFunction: 'ease-in-out',
                  animationIterationCount: 'infinite',
                }
              : null
          }
        >
          <Pressable
            onPress={onPress}
            disabled={Math.abs(offset) > 1}
            accessibilityRole="button"
            accessibilityLabel={
              front ? chef.displayName : t('home.show', { name: chef.displayName })
            }
          >
            <Figure chef={chef} width={w} />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** G04 line-up: a sliding track of chefs; the active one in front, neighbours smaller behind. */
export function LineUp({
  chefs,
  active,
  onChange,
  onOpen,
  scale = 1,
}: {
  chefs: ChefCard[];
  active: number;
  onChange: (index: number) => void;
  onOpen: (chef: ChefCard) => void;
  /** Kitchen scale from useKitchenScale. */
  scale?: number;
}) {
  const reduced = useReducedMotion();
  const n = chefs.length;
  const go = (i: number) => onChange((i + n) % n);

  const swipe = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .onEnd((e) => {
      if (e.translationX > SWIPE_PX) scheduleOnRN(go, active - 1);
      else if (e.translationX < -SWIPE_PX) scheduleOnRN(go, active + 1);
    });

  if (n === 0) return null;
  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.stage} accessibilityRole="adjustable">
        <Animated.View
          style={[
            styles.track,
            {
              transform: [{ translateX: -(active * SLOT + SLOT / 2) * scale }],
              transitionProperty: 'transform',
              transitionDuration: reduced ? 0 : TRACK_MS,
              transitionTimingFunction: TRACK_CURVE,
            },
          ]}
        >
          {chefs.map((chef, i) => (
            <Slot
              key={chef.id}
              chef={chef}
              offset={i - active}
              scale={scale}
              onPress={() => (i === active ? onOpen(chef) : go(i))}
            />
          ))}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  track: { position: 'absolute', left: '50%', top: 0, bottom: 0, flexDirection: 'row' },
  figure: { position: 'absolute', left: 0, transformOrigin: '50% 100%' },
  shadow: { position: 'absolute', left: 0 },
});
