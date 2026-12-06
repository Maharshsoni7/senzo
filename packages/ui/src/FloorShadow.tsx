import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

/** Soft shadow under a standing chef (mockup: radial-gradient(closest-side, rgba(0,0,0,.28), transparent)). */
export function FloorShadow({
  width,
  height,
  opacity = 0.28,
}: {
  width: number;
  height: number;
  opacity?: number;
}) {
  return (
    <Svg width={width} height={height} accessibilityElementsHidden>
      <Defs>
        <RadialGradient id="floorShadow" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#000" stopOpacity={opacity} />
          <Stop offset="1" stopColor="#000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse
        cx={width / 2}
        cy={height / 2}
        rx={width / 2}
        ry={height / 2}
        fill="url(#floorShadow)"
      />
    </Svg>
  );
}
