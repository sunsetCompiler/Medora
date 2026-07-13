import { useEffect } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import type { ViewProps } from 'react-native';

interface FadeInProps extends ViewProps {
  /** Stagger index — each step delays entrance by ~40ms, so a list of cards cascades in rather than popping at once. */
  index?: number;
  children: React.ReactNode;
}

/**
 * Subtle fade + rise entrance used for cards and list rows across the
 * app (dashboard medicine list, history, review). Cheap, native-driven,
 * and — critically — improves *perceived* performance: content that
 * eases in reads as "the app is alive and responding" even while data
 * is still arriving, rather than a hard flash-in the moment a fetch
 * resolves.
 */
export function FadeIn({ index = 0, children, style, ...rest }: FadeInProps) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(8);

  useEffect(() => {
    const delay = Math.min(index, 8) * 40;
    opacity.value = withDelay(delay, withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) }));
    translateY.value = withDelay(delay, withTiming(0, { duration: 260, easing: Easing.out(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={[animatedStyle, style]} {...rest}>
      {children}
    </Animated.View>
  );
}
