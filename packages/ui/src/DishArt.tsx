import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

export type DishKind = 'thali' | 'bowl' | 'tart' | 'taco' | 'platter';

/** Plated-dish illustration from the mockups (G07 specialties, G08, G22 dish picker). */
export function DishArt({
  kind = 'thali',
  color = '#E2B33C',
  size = 200,
}: {
  kind?: DishKind;
  /** The dish's main colour: curry, filling or tart top. */
  color?: string;
  size?: number;
}) {
  const c1 = color;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx="104" cy="108" r="92" fill="rgba(0,0,0,.14)" />
      {kind === 'thali' ? (
        <>
          <G>
            <Circle cx="100" cy="100" r="92" fill="#C3C7CB" />
            <Circle cx="100" cy="100" r="86" fill="#E3E6E8" />
            <Circle cx="100" cy="100" r="74" fill="none" stroke="#D2D6D9" strokeWidth="2" />
            <Circle cx="62" cy="60" r="22" fill="#B4B9BD" />
            <Circle cx="62" cy="60" r="18" fill="#E2B33C" />
            <Circle cx="56" cy="55" r="4" fill="#FFFFFF" opacity={0.45} />
            <Circle cx="104" cy="44" r="22" fill="#B4B9BD" />
            <Circle cx="104" cy="44" r="18" fill="#6E8B3D" />
            <Circle cx="98" cy="40" r="3" fill="#B6CC7A" />
            <Circle cx="110" cy="48" r="3" fill="#B6CC7A" />
            <Circle cx="144" cy="62" r="22" fill="#B4B9BD" />
            <Circle cx="144" cy="62" r="18" fill="#F0D9A0" />
            <Path d="M136 60 q8 -6 16 0" stroke="#C9A35B" strokeWidth="2" fill="none" />
            <Circle cx="152" cy="104" r="20" fill="#B4B9BD" />
            <Circle cx="152" cy="104" r="16" fill="#C0522E" />
            <Circle cx="70" cy="122" r="30" fill="#D9B27A" />
            <Circle cx="64" cy="114" r="30" fill="#E8C99A" />
            <Circle cx="54" cy="106" r="3" fill="#C9965B" />
            <Circle cx="72" cy="122" r="3.5" fill="#C9965B" />
            <Circle cx="66" cy="100" r="2.5" fill="#C9965B" />
            <Circle cx="80" cy="110" r="2" fill="#C9965B" />
            <Ellipse cx="118" cy="142" rx="30" ry="21" fill="#FBF7EE" />
            <Path
              d="M102 140 h4 M112 134 h4 M124 146 h4 M130 136 h4 M116 150 h4"
              stroke="#E4DBC4"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <Circle cx="154" cy="140" r="12" fill="#E9A23B" />
            <Circle cx="151" cy="137" r="3" fill="#F7D98C" />
          </G>
        </>
      ) : null}
      {kind === 'bowl' ? (
        <>
          <G>
            <Circle cx="100" cy="100" r="92" fill="#FFFFFF" />
            <Circle cx="100" cy="100" r="90" fill="none" stroke="#E6E3DD" strokeWidth="2" />
            <Circle cx="100" cy="100" r="68" fill="#24282C" />
            <Circle cx="100" cy="100" r="60" fill={c1} />
            <Path
              d="M70 92 q14 -16 30 -2 q16 14 30 -4"
              stroke="#FFFFFF"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
              opacity={0.85}
            />
            <Ellipse
              cx="86"
              cy="118"
              rx="10"
              ry="5"
              fill="#C98A3E"
              transform="rotate(-20 86 118)"
            />
            <Ellipse
              cx="118"
              cy="122"
              rx="9"
              ry="5"
              fill="#B5651D"
              transform="rotate(25 118 122)"
            />
            <Ellipse cx="102" cy="132" rx="8" ry="4" fill="#E2B33C" />
            <Path d="M108 74 q8 -10 18 -6 q-6 10 -18 6 Z" fill="#8DBA5A" />
            <Path d="M100 80 q-4 -12 -14 -12 q2 10 14 12 Z" fill="#6E9B3A" />
            <Circle cx="80" cy="104" r="1.8" fill="#FBF7EE" />
            <Circle cx="126" cy="98" r="1.8" fill="#FBF7EE" />
            <Circle cx="110" cy="108" r="1.8" fill="#FBF7EE" />
            <Circle cx="92" cy="96" r="1.8" fill="#FBF7EE" />
          </G>
        </>
      ) : null}
      {kind === 'tart' ? (
        <>
          <G>
            <Circle cx="100" cy="100" r="92" fill="#FFFFFF" />
            <Circle cx="100" cy="100" r="90" fill="none" stroke="#E6E3DD" strokeWidth="2" />
            <Path
              d="M40 150 q30 -10 60 4 q30 14 64 -2"
              stroke="#B8361F"
              strokeWidth="3"
              fill="none"
              opacity={0.35}
              strokeLinecap="round"
            />
            <Circle cx="100" cy="96" r="58" fill="#C98A3E" />
            <Circle
              cx="100"
              cy="96"
              r="58"
              fill="none"
              stroke="#B5762F"
              strokeWidth="5"
              strokeDasharray="6 5"
            />
            <Circle cx="100" cy="96" r="48" fill={c1} />
            <Circle cx="90" cy="86" r="14" fill="#FFFFFF" opacity={0.18} />
            <Path
              d="M84 80 l6 4 M112 90 l5 -5 M96 112 l6 2 M118 108 l3 6 M80 102 l-4 5"
              stroke="#B8361F"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <Circle cx="104" cy="80" r="3" fill="#9BB55A" />
            <Circle cx="86" cy="98" r="3" fill="#9BB55A" />
            <Circle cx="110" cy="102" r="3" fill="#9BB55A" />
            <Circle cx="96" cy="120" r="3" fill="#9BB55A" />
            <Path d="M118 62 q14 -4 18 8 q-14 4 -18 -8 Z" fill="#5E9B4A" />
          </G>
        </>
      ) : null}
      {kind === 'taco' ? (
        <>
          <G>
            <Circle cx="100" cy="100" r="92" fill="#FFFFFF" />
            <Circle cx="100" cy="100" r="90" fill="none" stroke="#E6E3DD" strokeWidth="2" />
            <G transform="rotate(-25 70 80)">
              <Path d="M40 82 a32 32 0 0 1 64 0 Z" fill="#E8C46A" />
              <Path d="M46 80 a26 20 0 0 1 52 0" stroke={c1} strokeWidth="7" fill="none" />
              <Circle cx="60" cy="72" r="2.5" fill="#6E9B3A" />
              <Circle cx="80" cy="68" r="2.5" fill="#B8361F" />
            </G>
            <G transform="rotate(10 130 96)">
              <Path d="M98 100 a32 32 0 0 1 64 0 Z" fill="#E8C46A" />
              <Path d="M104 98 a26 20 0 0 1 52 0" stroke={c1} strokeWidth="7" fill="none" />
              <Circle cx="120" cy="88" r="2.5" fill="#6E9B3A" />
              <Circle cx="140" cy="86" r="2.5" fill="#B8361F" />
            </G>
            <G transform="rotate(-5 90 140)">
              <Path d="M58 144 a32 32 0 0 1 64 0 Z" fill="#E8C46A" />
              <Path d="M64 142 a26 20 0 0 1 52 0" stroke={c1} strokeWidth="7" fill="none" />
              <Circle cx="78" cy="132" r="2.5" fill="#6E9B3A" />
              <Circle cx="100" cy="130" r="2.5" fill="#B8361F" />
            </G>
            <Circle cx="150" cy="140" r="10" fill="#8DBA5A" />
            <Circle cx="150" cy="140" r="5" fill="#C9E09A" />
          </G>
        </>
      ) : null}
      {kind === 'platter' ? (
        <>
          <G>
            <Rect x="14" y="30" width="172" height="140" rx="18" fill="#9A7656" />
            <Rect x="20" y="36" width="160" height="128" rx="14" fill="#B58A62" />
            <Path d="M30 60 h140 M30 100 h140 M30 140 h140" stroke="#A67C55" strokeWidth="2" />
            <Rect x="38" y="52" width="36" height="30" rx="4" fill={c1} />
            <Rect x="82" y="52" width="36" height="30" rx="4" fill={c1} />
            <Rect x="126" y="52" width="36" height="30" rx="4" fill={c1} />
            <Rect x="38" y="92" width="36" height="30" rx="4" fill={c1} />
            <Rect x="82" y="92" width="36" height="30" rx="4" fill={c1} />
            <Rect x="126" y="92" width="36" height="30" rx="4" fill={c1} />
            <Circle cx="50" cy="60" r="2" fill="#1B1D1F" />
            <Circle cx="96" cy="58" r="2" fill="#1B1D1F" />
            <Circle cx="140" cy="62" r="2" fill="#1B1D1F" />
            <Circle cx="56" cy="102" r="2" fill="#1B1D1F" />
            <Circle cx="104" cy="100" r="2" fill="#1B1D1F" />
            <Circle cx="146" cy="104" r="2" fill="#1B1D1F" />
            <Path
              d="M60 66 q4 -3 8 0 M104 64 q4 -3 8 0 M146 68 q4 -3 8 0 M60 106 q4 -3 8 0 M106 104 q4 -3 8 0 M148 108 q4 -3 8 0"
              stroke="#6E9B3A"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
            <Path
              d="M48 140 q20 -8 40 2"
              stroke="#3E7A3A"
              strokeWidth="6"
              fill="none"
              strokeLinecap="round"
            />
            <Ellipse cx="136" cy="142" rx="22" ry="10" fill="#7FA347" />
            <Ellipse cx="136" cy="140" rx="16" ry="6" fill="#B6CC7A" />
          </G>
        </>
      ) : null}
    </Svg>
  );
}

const RULES: [RegExp, DishKind, string][] = [
  [/taco/i, 'taco', '#B8361F'],
  [/tart|shrikhand|cake|entremet/i, 'tart', '#F2C14E'],
  [/jamun|halwa|kheer|jalebi/i, 'bowl', '#8E4A2B'],
  [/undhiyu|methi|palak|saag/i, 'bowl', '#6E8B3D'],
  [/dal|kadhi|khamani|curry|stew|lababdar|makhani|shaak|sabzi|tameta/i, 'bowl', '#E2A33C'],
  [/patra/i, 'platter', '#6E8B3D'],
  [/paneer|tikka|tandoor/i, 'platter', '#D9762B'],
  [/dhokla|khandvi|vada|farsan|samosa/i, 'platter', '#E2B33C'],
  [/rice|pulao|biryani|phulka|puri|rotli|roti|thali/i, 'thali', '#E2B33C'],
];

/** Picks a plate and colour from the dish name, then its course; the API has no artwork field yet. */
export function dishArtFor(
  name: string,
  course?: string | null,
): { kind: DishKind; color: string } {
  const hit = RULES.find(([re]) => re.test(name));
  if (hit) return { kind: hit[1], color: hit[2] };
  const c = (course ?? '').toLowerCase();
  if (c.startsWith('starter')) return { kind: 'platter', color: '#E2B33C' };
  if (c.startsWith('main')) return { kind: 'bowl', color: '#E2A33C' };
  if (c.startsWith('dessert')) return { kind: 'tart', color: '#F2C14E' };
  return { kind: 'thali', color: '#E2B33C' };
}
