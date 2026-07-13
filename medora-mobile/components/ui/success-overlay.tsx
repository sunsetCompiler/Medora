import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import { Check } from 'lucide-react-native';

interface SuccessOverlayProps {
  title: string;
  message?: string;
  /** Called once the entrance + hold animation finishes — navigate away here. */
  onDone: () => void;
  /** Total time the overlay stays visible before onDone fires, in ms. */
  holdMs?: number;
}

/**
 * Full-screen success confirmation — a brief animated checkmark rather
 * than silently navigating away the instant a save succeeds. Used after
 * saving a reviewed prescription (upload/review.tsx): the person just
 * handed over medically important data and deserves a clear "this
 * worked" moment, not an unexplained jump back to the dashboard.
 */
export function SuccessOverlay({ title, message, onDone, holdMs = 900 }: SuccessOverlayProps) {
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);
  const checkScale = useSharedValue(0);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) });
    scale.value = withSpring(1, { damping: 14, stiffness: 180 });
    checkScale.value = withSequence(
      withTiming(0, { duration: 150 }),
      withSpring(1, { damping: 10, stiffness: 200 })
    );

    const timeout = setTimeout(onDone, holdMs);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const checkStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
  }));

  return (
    <View className="absolute inset-0 items-center justify-center bg-black/30 px-10">
      <Animated.View style={cardStyle} className="w-full items-center rounded-hero bg-white p-8">
        <Animated.View
          style={checkStyle}
          className="h-16 w-16 items-center justify-center rounded-full bg-green-500"
        >
          <Check size={32} color="white" strokeWidth={3} />
        </Animated.View>
        <Text className="mt-5 text-xl font-semibold text-neutral-900">{title}</Text>
        {message ? (
          <Text className="mt-1.5 text-center text-[15px] text-neutral-500">{message}</Text>
        ) : null}
      </Animated.View>
    </View>
  );
}
