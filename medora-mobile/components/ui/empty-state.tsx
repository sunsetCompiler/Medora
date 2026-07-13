import { Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { Card } from './card';
import { Button } from './button';
import { palette } from '@/constants/palette';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Consistent "nothing here yet" panel — icon, headline, one line of guidance, optional CTA. */
export function EmptyState({ icon: Icon, title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <Card padding="lg" radius="panel" className="items-center">
      <View className="h-14 w-14 items-center justify-center rounded-full bg-neutral-100">
        <Icon size={26} color={palette.faint} />
      </View>
      <Text className="mt-4 text-lg font-semibold text-neutral-900">{title}</Text>
      <Text className="mt-1.5 text-center text-[15px] leading-5 text-neutral-500">{message}</Text>
      {actionLabel && onAction ? (
        <View className="mt-5 w-full">
          <Button label={actionLabel} variant="secondary" onPress={onAction} />
        </View>
      ) : null}
    </Card>
  );
}
