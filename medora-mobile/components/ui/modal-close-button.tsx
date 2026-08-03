import { Pressable } from 'react-native';
import { X } from 'lucide-react-native';
import { router } from 'expo-router';

/**
 * Header-left "X" used on modally-presented screens (medicine editor, medicine
 * details) where React Navigation doesn't auto-render a back affordance the
 * way it does for pushed screens. Calls router.back() — identical behavior to
 * what each screen already did with its own inline close button.
 */
export function ModalCloseButton() {
  return (
    <Pressable
      onPress={() => router.back()}
      hitSlop={12}
      accessibilityLabel="Close"
      accessibilityRole="button"
      className="h-8 w-8 items-center justify-center rounded-full bg-neutral-100 active:bg-neutral-200"
    >
      <X size={16} color="#171717" />
    </Pressable>
  );
}
