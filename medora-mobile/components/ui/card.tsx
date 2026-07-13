import { View, type ViewProps } from 'react-native';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';

interface CardProps extends ViewProps {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'card' | 'panel' | 'hero';
  elevated?: boolean;
}

const PADDING = { none: '', sm: 'p-4', md: 'p-5', lg: 'p-7' };
// Extra breathing room per card when Accessibility Mode is on — this is
// what "larger reminder cards" / "larger medicine cards" actually means
// in practice, applied everywhere at once since every card in the app
// already goes through this one component.
const ACCESSIBLE_PADDING = { none: '', sm: 'p-5', md: 'p-6', lg: 'p-8' };
const RADIUS = { card: 'rounded-card', panel: 'rounded-panel', hero: 'rounded-hero' };

/**
 * The single rounded-white-surface look used for every card, panel, and
 * grouped row across the app. Centralizing this means a future radius or
 * shadow tweak happens once instead of in twelve screens.
 */
export function Card({
  padding = 'md',
  radius = 'card',
  elevated = true,
  className = '',
  style,
  children,
  ...rest
}: CardProps) {
  const accessibilityMode = useAccessibilityStore((s) => s.isEnabled);
  const paddingClass = (accessibilityMode ? ACCESSIBLE_PADDING : PADDING)[padding];

  return (
    <View
      className={`bg-white ${paddingClass} ${RADIUS[radius]} ${
        accessibilityMode ? 'border border-neutral-300' : ''
      } ${className}`}
      style={[
        elevated
          ? {
              shadowColor: '#171717',
              shadowOpacity: 0.05,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 2,
            }
          : null,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}
