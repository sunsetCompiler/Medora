import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

/** A single pulsing placeholder block. Compose these into skeleton rows/cards. */
export function Skeleton({ className = '', style }: { className?: string; style?: object }) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[{ opacity }, style]}
      className={`rounded-xl bg-neutral-200 ${className}`}
    />
  );
}

/** Skeleton for a single medicine/history row card while data loads. */
export function SkeletonRow() {
  return (
    <View className="flex-row items-center gap-4 rounded-card bg-white p-4">
      <Skeleton className="h-14 w-14 rounded-2xl" />
      <View className="flex-1 gap-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-4 w-40" />
      </View>
    </View>
  );
}

/** A short stack of skeleton rows, e.g. for History or Dashboard's medicine list. */
export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </View>
  );
}

/** Skeleton for the dashboard's hero progress card. */
export function SkeletonHero() {
  return (
    <View className="rounded-hero bg-white p-7">
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-4 h-10 w-24" />
      <Skeleton className="mt-5 h-2.5 w-full rounded-full" />
    </View>
  );
}
