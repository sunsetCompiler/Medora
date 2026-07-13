import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useDisplaySizeStore, DISPLAY_SIZE_LABELS, type DisplaySize } from '@/lib/stores/display-size-store';

const OPTIONS: DisplaySize[] = ['small', 'medium', 'large', 'xlarge'];

/**
 * Compact "Aa" control for the Home dashboard's header — this app is
 * designed with senior citizens in mind, so the text-size setting
 * lives in plain sight rather than tucked inside a Settings/
 * Accessibility menu. Tapping it opens a small dropdown with all four
 * sizes; the button itself never changes size (it's chrome, not
 * reading content).
 */
export function DisplaySizeMenu() {
  const [open, setOpen] = useState(false);
  const size = useDisplaySizeStore((s) => s.size);
  const setSize = useDisplaySizeStore((s) => s.setSize);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Display size, currently ${DISPLAY_SIZE_LABELS[size]}`}
        className="h-11 w-11 items-center justify-center rounded-full bg-white active:bg-neutral-50"
        style={{
          shadowColor: '#171717',
          shadowOpacity: 0.06,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 1 },
          elevation: 1,
        }}
      >
        <Text className="text-[15px] font-bold text-neutral-900">Aa</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 bg-black/10" onPress={() => setOpen(false)}>
          <View className="flex-1 items-end px-5 pt-16">
            <Pressable onPress={(e) => e.stopPropagation()}>
              <View
                className="w-56 overflow-hidden rounded-card bg-white py-1.5"
                style={{
                  shadowColor: '#171717',
                  shadowOpacity: 0.12,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 6 },
                  elevation: 6,
                }}
              >
                <Text className="px-4 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-400">
                  Display Size
                </Text>
                {OPTIONS.map((option) => {
                  const active = option === size;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => {
                        setSize(option);
                        setOpen(false);
                      }}
                      className="flex-row items-center justify-between px-4 py-3 active:bg-neutral-50"
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        className={`text-[15px] ${active ? 'font-semibold text-neutral-900' : 'text-neutral-700'}`}
                      >
                        {DISPLAY_SIZE_LABELS[option]}
                      </Text>
                      {active && <Check size={17} color="#171717" />}
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
