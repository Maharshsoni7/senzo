import { StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/** Mockup canvas width; the backdrop scales by screen width so its lines sit at y × scale. */
const CANVAS_W = 390;

/** Multiply mockup y-coordinates (counter line, strip) by this to place content on the backdrop. */
export function useKitchenScale() {
  return useWindowDimensions().width / CANVAS_W;
}

/**
 * Kitchen backdrop from the mockups. `full` puts the counter top at `floor` (G04, G07, G12);
 * `header` is a wall-and-counter strip ending at `strip` (G11, C04–C08). Place it as the first
 * child of a container whose top is the top of the screen.
 */
export function KitchenBg({
  variant = 'full',
  floor = 564,
  strip = 176,
  style,
}: { variant?: 'full' | 'header'; floor?: number; strip?: number } & Pick<ViewProps, 'style'>) {
  const k = useKitchenScale();
  const floorY = floor - 564;
  const stripY = strip - 176;
  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: variant === 'header' ? '#ECE8E1' : '#E9E5DE' },
        style,
      ]}
      pointerEvents="none"
    >
      <Svg
        width={CANVAS_W * k}
        height={844 * k}
        viewBox="0 0 390 844"
        style={styles.svg}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {variant === 'header' ? (
          <>
            <Defs>
              <Pattern id="khTiles" width="30" height="15" patternUnits="userSpaceOnUse">
                <Rect width="30" height="15" fill="#EEEFEC" />
                <Path
                  d="M0 14.5H30M15 0V7.5M0 7.5H30M0 7.5V15M30 7.5V15"
                  stroke="#E1E3DF"
                  strokeWidth="1"
                  fill="none"
                />
              </Pattern>
              <RadialGradient id="khGlow" cx="50%" cy="0%" r="70%">
                <Stop offset="0" stopColor="#FFE3A8" stopOpacity={0.5} />
                <Stop offset="1" stopColor="#FFE3A8" stopOpacity={0} />
              </RadialGradient>
              <LinearGradient id="khFloor" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#D6D0C6" />
                <Stop offset="8%" stopColor="#E4DFD7" />
                <Stop offset="1" stopColor="#ECE8E1" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="390" height="844" fill="url(#khFloor)" />
            <G y={stripY}>
              <Rect x="0" y="-400" width="390" height="576" fill="url(#khTiles)" />
              <Line x1="262" y1="-400" x2="262" y2="34" stroke="#3A4045" strokeWidth="1.5" />
              <Path d="M246 52 Q262 30 278 52 Z" fill="#24282C" />
              <Ellipse cx="262" cy="52" rx="16" ry="2.5" fill="#F7D98C" />
              <Path d="M232 54 L292 54 L312 170 L212 170 Z" fill="url(#khGlow)" />
              <Line x1="346" y1="-400" x2="346" y2="34" stroke="#3A4045" strokeWidth="1.5" />
              <Path d="M330 52 Q346 30 362 52 Z" fill="#24282C" />
              <Ellipse cx="346" cy="52" rx="16" ry="2.5" fill="#F7D98C" />
              <Path d="M316 54 L376 54 L396 170 L296 170 Z" fill="url(#khGlow)" />
              <Rect x="236" y="150" width="146" height="5" rx="1" fill="#9A7656" />
              <Rect x="244" y="128" width="14" height="22" rx="4" fill="#D9CDB8" />
              <Rect x="244" y="126" width="14" height="4" rx="2" fill="#9A7656" />
              <Rect x="262" y="134" width="12" height="16" rx="3" fill="#E6B47A" opacity={0.85} />
              <Circle cx="290" cy="141" r="8" fill="none" stroke="#C9CDD1" strokeWidth="3" />
              <Rect x="306" y="124" width="9" height="26" rx="3" fill="#5E7D4A" opacity={0.75} />
              <Rect x="319" y="130" width="9" height="20" rx="3" fill="#B8361F" opacity={0.55} />
              <Path d="M344 150 L346 138 L360 138 L362 150 Z" fill="#B5694A" />
              <Path
                d="M353 138 Q346 124 340 120 M353 138 Q357 122 366 118"
                stroke="#5E7D4A"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />
              <Rect x="0" y="176" width="390" height="9" fill="#F7F5F1" />
              <Rect x="0" y="185" width="390" height="3" fill="#D8D4CC" />
              <Rect x="0" y="188" width="390" height="22" fill="#2F3D37" />
              <Rect x="30" y="194" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="108" y="194" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="186" y="194" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="264" y="194" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="342" y="194" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="0" y="210" width="390" height="4" fill="#1F2925" />
            </G>
          </>
        ) : (
          <>
            <Defs>
              <Pattern id="kbTiles" width="30" height="15" patternUnits="userSpaceOnUse">
                <Rect width="30" height="15" fill="#EEEFEC" />
                <Path
                  d="M0 14.5H30M15 0V7.5M0 7.5H30M0 7.5V15M30 7.5V15"
                  stroke="#E1E3DF"
                  strokeWidth="1"
                  fill="none"
                />
              </Pattern>
              <RadialGradient id="kbGlow" cx="50%" cy="0%" r="70%">
                <Stop offset="0" stopColor="#FFE3A8" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#FFE3A8" stopOpacity={0} />
              </RadialGradient>
              <LinearGradient id="kbFloor" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#CFC9BF" />
                <Stop offset="12%" stopColor="#E2DDD5" />
                <Stop offset="1" stopColor="#E9E5DE" />
              </LinearGradient>
              <LinearGradient id="kbWall" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity={0} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.06} />
              </LinearGradient>
            </Defs>
            <G y={floorY}>
              {/* wall */}
              <Rect x="0" y="-400" width="390" height="830" fill="url(#kbTiles)" />
              <Rect x="0" y="-400" width="390" height="830" fill="url(#kbWall)" />

              {/* hood */}
              <Rect x="168" y="-400" width="54" height="586" fill="#D6D9DB" />
              <Rect x="168" y="-400" width="6" height="586" fill="#E4E6E8" />
              <Path d="M128 232 L262 232 L236 186 L154 186 Z" fill="#C7CBCE" />
              <Rect x="128" y="232" width="134" height="6" rx="2" fill="#AEB3B7" />
              <Path d="M140 238 L250 238 L280 300 L110 300 Z" fill="#FFE9B8" opacity={0.25} />

              {/* pendant lights */}
              <Line x1="64" y1="-400" x2="64" y2="96" stroke="#3A4045" strokeWidth="1.5" />
              <Path d="M44 118 Q64 92 84 118 Z" fill="#24282C" />
              <Ellipse cx="64" cy="118" rx="20" ry="3" fill="#F7D98C" />
              <Path d="M24 120 L104 120 L130 260 L-2 260 Z" fill="url(#kbGlow)" />
              <Line x1="326" y1="-400" x2="326" y2="96" stroke="#3A4045" strokeWidth="1.5" />
              <Path d="M306 118 Q326 92 346 118 Z" fill="#24282C" />
              <Ellipse cx="326" cy="118" rx="20" ry="3" fill="#F7D98C" />
              <Path d="M286 120 L366 120 L392 260 L260 260 Z" fill="url(#kbGlow)" />

              {/* left shelf */}
              <Rect x="14" y="300" width="112" height="6" rx="1" fill="#9A7656" />
              <Rect x="22" y="272" width="16" height="28" rx="4" fill="#D9CDB8" />
              <Rect x="22" y="270" width="16" height="5" rx="2" fill="#9A7656" />
              <Rect x="42" y="280" width="14" height="20" rx="4" fill="#E6B47A" opacity={0.85} />
              <Rect x="42" y="278" width="14" height="4" rx="2" fill="#9A7656" />
              <Circle cx="74" cy="290" r="10" fill="none" stroke="#C9CDD1" strokeWidth="3" />
              <Circle cx="74" cy="290" r="4" fill="#E9EBEC" />
              <Path d="M98 300 L100 284 L116 284 L118 300 Z" fill="#B5694A" />
              <Path
                d="M108 284 Q100 266 94 262 M108 284 Q112 262 120 258 M108 284 Q106 270 108 258"
                stroke="#5E7D4A"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />

              {/* right shelf + utensil rail */}
              <Rect x="264" y="300" width="112" height="6" rx="1" fill="#9A7656" />
              <Rect x="272" y="282" width="34" height="18" rx="3" fill="#F5F3EF" stroke="#D5D8DB" />
              <Rect x="276" y="276" width="26" height="6" rx="2" fill="#F5F3EF" stroke="#D5D8DB" />
              <Rect x="314" y="268" width="10" height="32" rx="3" fill="#5E7D4A" opacity={0.75} />
              <Rect x="328" y="274" width="10" height="26" rx="3" fill="#B8361F" opacity={0.55} />
              <Rect x="344" y="262" width="22" height="38" rx="2" fill="#E1E3E5" />
              <Rect x="348" y="268" width="14" height="4" fill="#C9CDD1" />
              <Line
                x1="270"
                y1="344"
                x2="372"
                y2="344"
                stroke="#9EA4AA"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <Path
                d="M286 344 V386 M286 386 a7 7 0 1 0 0.1 0"
                stroke="#7E858C"
                strokeWidth="3"
                fill="none"
              />
              <Path d="M314 344 V376" stroke="#7E858C" strokeWidth="3" />
              <Rect x="308" y="376" width="12" height="18" rx="3" fill="#7E858C" />
              <Path d="M342 344 V372" stroke="#9A7656" strokeWidth="3" />
              <Ellipse cx="342" cy="384" rx="6" ry="12" fill="#9A7656" />

              {/* left: knife strip + board */}
              <Rect x="22" y="352" width="84" height="6" rx="2" fill="#2E3236" />
              <Path
                d="M32 358 L34 396 L38 358 Z M52 358 L54 390 L58 358 Z M72 358 L75 400 L79 358 Z"
                fill="#B7BCC0"
              />

              {/* countertop items */}
              <Rect x="18" y="384" width="54" height="34" rx="6" fill="#B58A62" />
              <Circle cx="45" cy="392" r="3" fill="#8E6A48" />
              <Path d="M300 418 L304 392 L312 392 L316 418 Z" fill="#6E8B3D" opacity={0.7} />
              <Rect x="305" y="384" width="6" height="9" fill="#3A4045" />
              <Path d="M326 418 L330 400 L338 400 L342 418 Z" fill="#E6B43F" opacity={0.8} />
              <Path d="M350 418 L354 404 L370 404 L374 418 Z" fill="#B5694A" />
              <Path
                d="M362 404 Q352 388 346 386 M362 404 Q366 386 374 382"
                stroke="#5E7D4A"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />
              <Rect x="150" y="392" width="40" height="26" rx="4" fill="#3A4045" />
              <Rect x="146" y="388" width="48" height="6" rx="3" fill="#52595F" />
              <Rect x="200" y="404" width="44" height="14" rx="7" fill="#2E3236" />
              <Rect x="244" y="409" width="22" height="4" rx="2" fill="#2E3236" />
              <Path
                d="M162 380 q4 -8 0 -16 M172 382 q4 -10 0 -20 M182 380 q4 -8 0 -16"
                stroke="#FFFFFF"
                strokeWidth="2"
                fill="none"
                opacity={0.8}
                strokeLinecap="round"
              />

              {/* counter */}
              <Rect x="0" y="418" width="390" height="14" fill="#F7F5F1" />
              <Rect x="0" y="430" width="390" height="3" fill="#D8D4CC" />
              <Rect x="0" y="433" width="390" height="131" fill="#2F3D37" />
              <Path
                d="M78 440 V556 M156 440 V556 M234 440 V556 M312 440 V556"
                stroke="#25312C"
                strokeWidth="2"
              />
              <Rect x="30" y="448" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="108" y="448" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="186" y="448" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="264" y="448" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="342" y="448" width="18" height="3" rx="1.5" fill="#C9A35B" />
              <Rect x="0" y="556" width="390" height="8" fill="#1F2925" />

              {/* floor */}
              <Rect x="0" y="564" width="390" height="700" fill="url(#kbFloor)" />
              <Path
                d="M0 620 H390 M0 700 H390 M0 800 H390 M0 920 H390"
                stroke="#D9D4CB"
                strokeWidth="1"
              />
            </G>
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  // overflow: the container may be shorter than the drawing (G07, G12).
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  svg: { position: 'absolute', top: 0, left: 0 },
});
