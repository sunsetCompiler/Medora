import { Pressable, Text, View, type PressableProps } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

/** Small rounded square icon container used ahead of list row labels. */
export function IconTile({
  icon: Icon,
  color = '#171717',
  tone = 'neutral',
}: {
  icon: LucideIcon;
  color?: string;
  tone?: 'neutral' | 'tint';
}) {
  return (
    <View
      className={`h-9 w-9 items-center justify-center rounded-full ${
        tone === 'tint' ? 'bg-neutral-900/5' : 'bg-neutral-100'
      }`}
    >
      <Icon size={18} color={color} />
    </View>
  );
}

interface ListRowProps extends PressableProps {
  icon: LucideIcon;
  iconColor?: string;
  label: string;
  labelColor?: string;
  chevron?: boolean;
}

/** A tappable settings-style row: icon, label, optional trailing chevron. */
export function ListRow({
  icon,
  iconColor = '#171717',
  label,
  labelColor = 'text-neutral-900',
  chevron = true,
  className = '',
  ...rest
}: ListRowProps) {
  return (
    <Pressable
      className={`flex-row items-center justify-between rounded-card bg-white px-4 py-4 active:bg-neutral-50 ${className}`}
      {...rest}
    >
      <View className="flex-row items-center gap-3">
        <IconTile icon={icon} color={iconColor} />
        <Text className={`text-[15px] font-medium ${labelColor}`}>{label}</Text>
      </View>
      {chevron ? <ChevronRight size={18} color="#a3a3a3" /> : null}
    </Pressable>
  );
}
