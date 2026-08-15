import { useMemo, useState } from 'react';
import { Modal, View, Text, Pressable } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatSelected(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

interface CalendarPickerProps {
  visible: boolean;
  /** Currently selected date, ISO "yyyy-mm-dd". */
  isoDate: string;
  /** Earliest selectable day, ISO "yyyy-mm-dd" — used for end dates so they can't precede the start date. */
  minIsoDate?: string;
  onSelect: (isoDate: string) => void;
  onClose: () => void;
}

/**
 * A full month-grid calendar modal for picking dates visually — the
 * replacement for the day-stepper used on medicine start/end dates,
 * where stepping one day at a time toward a date weeks away was the
 * only option. Dates are handled purely as local "yyyy-mm-dd" strings
 * (same convention as the rest of the app), so there is no
 * timezone/UTC conversion and no off-by-one risk.
 */
export function CalendarPicker({ visible, isoDate, minIsoDate, onSelect, onClose }: CalendarPickerProps) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const initial = useMemo(() => new Date(y, m - 1, d), [y, m, d]);
  const [view, setView] = useState(() => new Date(y, m - 1, 1));

  // Keep the modal's visible month in sync with the selected date each
  // time it opens (component may stay mounted between opens).
  if (visible && (view.getFullYear() !== y || view.getMonth() !== m - 1)) {
    setView(new Date(y, m - 1, 1));
  }

  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const firstWeekday = new Date(view.getFullYear(), view.getMonth(), 1).getDay();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  function moveMonth(delta: number) {
    setView((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  }

  function isDisabled(day: number): boolean {
    if (!minIsoDate) return false;
    return toIsoDate(new Date(view.getFullYear(), view.getMonth(), day)) < minIsoDate;
  }

  const selectedDay = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center bg-black/40 px-6" onPress={onClose}>
        <Pressable
          className="w-full rounded-3xl bg-white p-5"
          onPress={(e) => e.stopPropagation()}
          accessibilityViewIsModal
        >
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => moveMonth(-1)}
              hitSlop={10}
              accessibilityLabel="Previous month"
              accessibilityRole="button"
              className="h-10 w-10 items-center justify-center rounded-full active:bg-neutral-100"
            >
              <ChevronLeft size={20} color="#171717" />
            </Pressable>
            <Text className="text-[17px] font-semibold text-neutral-900">
              {formatMonthYear(view)}
            </Text>
            <Pressable
              onPress={() => moveMonth(1)}
              hitSlop={10}
              accessibilityLabel="Next month"
              accessibilityRole="button"
              className="h-10 w-10 items-center justify-center rounded-full active:bg-neutral-100"
            >
              <ChevronRight size={20} color="#171717" />
            </Pressable>
          </View>

          <View className="mt-3 flex-row">
            {WEEKDAY_LABELS.map((label) => (
              <View key={label} className="flex-1 items-center py-1">
                <Text className="text-[12px] font-medium text-neutral-400">{label}</Text>
              </View>
            ))}
          </View>

          <View className="mt-1 flex-row flex-wrap">
            {cells.map((day, index) =>
              day === null ? (
                <View key={`empty-${index}`} className="h-10 w-[14.2857%] items-center justify-center" />
              ) : (
                <View key={day} className="h-10 w-[14.2857%] items-center justify-center">
                  <Pressable
                    onPress={() => onSelect(toIsoDate(new Date(view.getFullYear(), view.getMonth(), day)))}
                    disabled={isDisabled(day)}
                    accessibilityLabel={`${day} ${formatMonthYear(view)}`}
                    accessibilityRole="button"
                    className={`h-9 w-9 items-center justify-center rounded-full ${
                      toIsoDate(new Date(view.getFullYear(), view.getMonth(), day)) === selectedDay
                        ? 'bg-ink'
                        : isDisabled(day)
                          ? ''
                          : 'active:bg-neutral-100'
                    }`}
                  >
                    <Text
                      className={`text-[15px] ${
                        toIsoDate(new Date(view.getFullYear(), view.getMonth(), day)) === selectedDay
                          ? 'font-semibold text-white'
                          : isDisabled(day)
                            ? 'text-neutral-300'
                            : 'text-neutral-900'
                      }`}
                    >
                      {day}
                    </Text>
                  </Pressable>
                </View>
              )
            )}
          </View>

          <View className="mt-4 border-t border-neutral-100 pt-4">
            <Text className="text-center text-[14px] text-neutral-700">
              Selected: <Text className="font-semibold text-neutral-900">{formatSelected(initial)}</Text>
            </Text>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
