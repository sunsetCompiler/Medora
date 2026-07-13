import { Text, type TextProps } from 'react-native';
import { useDisplaySizeStore } from '@/lib/stores/display-size-store';

interface ReadingTextProps extends TextProps {
  /** The font size at the "Medium" (default) display size, in points. */
  baseSize: number;
  /** Optional explicit line height at "Medium" — scales proportionally with baseSize if given. */
  baseLineHeight?: number;
  children: React.ReactNode;
}

/**
 * Use this instead of a plain <Text> with a fixed font-size utility
 * (text-[15px] etc.) for anything on the app's "Display Size"
 * accessibility list: medicine names, dosage/frequency/duration,
 * instructions, safety summaries, schedule and reminder text,
 * interaction warnings, OCR review text, and history medicine titles.
 * Everything else — navigation labels, buttons, chips, icons, tiny
 * metadata like timestamps — should keep using plain <Text> so it
 * never scales; only real reading content does.
 *
 * className is still how you set color/weight/alignment/etc — just
 * never a font-size utility there, since the computed inline
 * `style.fontSize` here is what actually determines size and needs to
 * be the only source of truth for it.
 */
export function ReadingText({ baseSize, baseLineHeight, style, children, ...rest }: ReadingTextProps) {
  const scale = useDisplaySizeStore((s) => s.scale);

  return (
    <Text
      style={[
        {
          fontSize: Math.round(baseSize * scale),
          ...(baseLineHeight ? { lineHeight: Math.round(baseLineHeight * scale) } : null),
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
