import { ActivityIndicator, Pressable, Text, View, type PressableProps } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Variant = 'primary' | 'secondary' | 'destructive' | 'ghost';
type Size = 'md' | 'lg';

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<Variant, { container: string; label: string }> = {
  primary: { container: 'bg-ink active:bg-neutral-800', label: 'text-white' },
  secondary: {
    container: 'bg-white border border-neutral-300 active:bg-neutral-50',
    label: 'text-neutral-900',
  },
  destructive: {
    container: 'bg-red-50 active:bg-red-100 border border-red-100',
    label: 'text-red-600',
  },
  ghost: { container: 'bg-transparent active:bg-neutral-100', label: 'text-neutral-900' },
};

// Higher-contrast variant used when Accessibility Mode is on: solid
// black borders/text instead of light-neutral ones, which are harder
// to see for people with reduced contrast sensitivity.
const HIGH_CONTRAST_VARIANT_STYLES: Record<Variant, { container: string; label: string }> = {
  primary: { container: 'bg-black active:bg-neutral-900', label: 'text-white' },
  secondary: {
    container: 'bg-white border-2 border-black active:bg-neutral-100',
    label: 'text-black',
  },
  destructive: {
    container: 'bg-white border-2 border-red-700 active:bg-red-50',
    label: 'text-red-700',
  },
  ghost: { container: 'bg-transparent border-2 border-black active:bg-neutral-100', label: 'text-black' },
};

const SIZE_STYLES: Record<Size, { container: string; label: string }> = {
  md: { container: 'px-5 py-3', label: 'text-[15px]' },
  lg: { container: 'px-6 py-4', label: 'text-base' },
};

// Larger touch targets and type when Accessibility Mode is on.
const ACCESSIBLE_SIZE_STYLES: Record<Size, { container: string; label: string }> = {
  md: { container: 'px-6 py-4', label: 'text-[17px]' },
  lg: { container: 'px-7 py-5', label: 'text-[19px]' },
};

/**
 * Standard tappable button used across every screen. Wraps Pressable with
 * consistent sizing, a native-driven press-scale animation plus a subtle
 * haptic tick (matching iOS control feel), and a built-in loading/disabled
 * state so screens don't each hand-roll their own ActivityIndicator swap.
 *
 * Also where Accessibility Mode (lib/stores/accessibility-store.ts) is
 * actually applied — every screen already uses this component, so
 * enabling it once here makes every button in the app larger/higher-
 * contrast at once, rather than needing each screen updated.
 */
export function Button({
  label,
  variant = 'primary',
  size = 'lg',
  loading = false,
  icon,
  fullWidth = true,
  disabled,
  onPress,
  ...rest
}: ButtonProps) {
  const accessibilityMode = useAccessibilityStore((s) => s.isEnabled);
  const v = (accessibilityMode ? HIGH_CONTRAST_VARIANT_STYLES : VARIANT_STYLES)[variant];
  const s = (accessibilityMode ? ACCESSIBLE_SIZE_STYLES : SIZE_STYLES)[size];
  const isDisabled = disabled || loading;
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPressIn={() => {
        scale.value = withTiming(0.97, { duration: 90 });
      }}
      onPressOut={() => {
        scale.value = withTiming(1, { duration: 140 });
      }}
      onPress={(e) => {
        if (process.env.EXPO_OS === 'ios') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPress?.(e);
      }}
      style={animatedStyle}
      className={`flex-row items-center justify-center gap-2 rounded-full ${v.container} ${s.container} ${
        fullWidth ? 'w-full' : ''
      } ${isDisabled ? 'opacity-50' : ''}`}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#ffffff' : '#171717'} />
      ) : (
        <>
          {icon ? <View>{icon}</View> : null}
          <Text className={`font-semibold ${v.label} ${s.label}`}>{label}</Text>
        </>
      )}
    </AnimatedPressable>
  );
}
