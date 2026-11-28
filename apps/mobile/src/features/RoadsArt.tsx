import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Lane { d: string; len: number; color: string; ms: number; delay: number }

type Pt = [number, number];

// Real length of a cubic Bézier, sampled. An estimate shorter than the path makes the
// vehicle vanish before the end of the road (or a second dash appear mid-way).
function cubicLength(p0: Pt, p1: Pt, p2: Pt, p3: Pt): number {
  let len = 0;
  let prev = p0;
  for (let i = 1; i <= 64; i++) {
    const t = i / 64;
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
    const pt: Pt = [a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]];
    len += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
    prev = pt;
  }
  return len;
}

// Margin outside the visible area: every road starts and ends off-screen, so vehicles
// enter through one edge and leave through another instead of popping in or out.
const OFF = 80;
const SPEED = 0.11; // px per ms, same for every lane

// Roads are computed from the real size of the container, so the artwork keeps its
// proportions (and the lanes stay well apart) on any phone or tablet. The same gentle
// S-curve is repeated three times, shifted vertically; the lower roads cross the whole
// width and the upper one leaves through the top edge.
function lanesFor(w: number, h: number, shift: number): Lane[] {
  const colors = ['#6fcf9b', '#e8b657', '#eaf0fb'];
  const step = h * 0.34;
  return colors.map((color, k) => {
    const dy = h * shift;
    const sy = h * 0.82 - k * step + dy;
    const ey = h * 0.18 - k * step + dy;
    const p0: Pt = [-OFF, sy];
    const p1: Pt = [w * 0.38, sy - h * 0.04];
    const p2: Pt = [w * 0.58, ey + h * 0.12];
    const p3: Pt = [w + OFF, ey];
    const d = `M${p0[0]} ${p0[1]} C${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]}`;
    const len = cubicLength(p0, p1, p2, p3);
    return { d, len, color, ms: Math.round(len / SPEED), delay: k * 1100 };
  });
}

const CAR = 14;
const TRAIL = 60;

function Road({ lane, base, animate }: { lane: Lane; base: string; animate: boolean }) {
  // Dash offset: +CAR hides the vehicle just before the start, -(len + TRAIL) puts it
  // (and its trail) past the end, so the whole road is travelled on every loop.
  const offset = useRef(new Animated.Value(CAR)).current;
  const tail = useRef(Animated.add(offset, TRAIL - CAR)).current;
  const gap = lane.len + TRAIL * 2;
  useEffect(() => {
    if (!animate) return;
    offset.setValue(CAR);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(lane.delay),
        Animated.timing(offset, { toValue: -(lane.len + TRAIL), duration: lane.ms, easing: Easing.linear, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, lane.len, lane.ms, lane.delay, offset]);
  return (
    <>
      <Path d={lane.d} fill="none" stroke={base} strokeWidth={22} opacity={0.1} />
      <Path d={lane.d} fill="none" stroke={base} strokeWidth={1.5} strokeDasharray="7 11" opacity={0.4} />
      {animate ? (
        <>
          <AnimatedPath d={lane.d} fill="none" stroke={lane.color} strokeWidth={6} strokeLinecap="round" opacity={0.3} strokeDasharray={`${TRAIL} ${gap}`} strokeDashoffset={tail} />
          <AnimatedPath d={lane.d} fill="none" stroke={lane.color} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${CAR} ${gap}`} strokeDashoffset={offset} />
        </>
      ) : (
        <Path d={lane.d} fill="none" stroke={lane.color} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${CAR} ${gap}`} strokeDashoffset={-lane.len * 0.5} />
      )}
    </>
  );
}

// `shift` moves every road down by that fraction of the height (0 = default).
export function RoadsArt({ color, animated = true, shift = 0 }: { color: string; animated?: boolean; shift?: number }) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);
  const animate = animated && !reduceMotion;
  const lanes = useMemo(() => lanesFor(size.w, size.h, shift), [size.w, size.h, shift]);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((p) => (Math.abs(p.w - width) < 1 && Math.abs(p.h - height) < 1 ? p : { w: width, h: height }));
  };
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {size.w > 0 ? (
        <Svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
          <Defs>
            <Pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <Path d="M36 0H0V36" fill="none" stroke={color} strokeWidth="1" opacity="0.12" />
            </Pattern>
          </Defs>
          <Rect width={size.w} height={size.h} fill="url(#grid)" />
          {lanes.map((l) => <Road key={l.color} lane={l} base={color} animate={animate} />)}
        </Svg>
      ) : null}
    </View>
  );
}
