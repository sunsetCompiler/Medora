import { Text, View } from 'react-native';

/** Small uppercase tracked "kicker" label, e.g. "WELCOME BACK". */
export function SectionLabel({ children }: { children: string }) {
  return (
    <Text className="text-[11px] font-semibold uppercase tracking-[2.5px] text-neutral-500">
      {children}
    </Text>
  );
}

/**
 * The large-title header pattern used at the top of every root tab screen:
 * a kicker line above an iOS-style large title. Kept as one component so
 * the type scale stays identical across Dashboard, Upload, History, Settings.
 */
export function PageHeading({
  kicker,
  title,
  subtitle,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <View>
      <SectionLabel>{kicker}</SectionLabel>
      <Text className="mt-2 text-[32px] font-bold tracking-tight text-neutral-900">{title}</Text>
      {subtitle ? <Text className="mt-2 text-[15px] leading-5 text-neutral-500">{subtitle}</Text> : null}
    </View>
  );
}
