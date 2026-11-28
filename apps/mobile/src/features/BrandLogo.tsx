import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Fleet mark: a route (S-curve) with origin and destination points. */
export function BrandLogo({ size = 56, bg, fg }: { size?: number; bg: string; fg: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel="Simon Fleet">
      <Rect width="48" height="48" rx="15" fill={bg} />
      <Path d="M32 14 C18 11 13 22 24 24 S31 37 16 34" fill="none" stroke={fg} strokeWidth="4.5" strokeLinecap="round" />
      <Circle cx="32" cy="14" r="4" fill="#6fcf9b" stroke={bg} strokeWidth="2" />
      <Circle cx="16" cy="34" r="4" fill="#e8b657" stroke={bg} strokeWidth="2" />
    </Svg>
  );
}
