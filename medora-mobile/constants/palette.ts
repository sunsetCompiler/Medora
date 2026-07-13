/**
 * Shared design tokens for the Medora mobile UI.
 *
 * Tailwind/NativeWind classes (bg-canvas, text-neutral-900, etc.) drive
 * almost all styling — this file exists only for the handful of places
 * that need a raw hex value in JS, like `color` props on lucide icons or
 * `ActivityIndicator`. Keep these in lockstep with the palette used in
 * className strings across the app (neutral-900 ink, canvas background,
 * green success, amber warning, red danger) so nothing drifts.
 */
export const palette = {
  canvas: '#F5F5F3',
  surface: '#FFFFFF',
  ink: '#171717',
  inkMuted: '#525252',
  subtle: '#737373',
  faint: '#a3a3a3',
  hairline: '#e5e5e5',
  hairlineStrong: '#d4d4d4',
  success: '#16a34a',
  successSoft: '#dcfce7',
  warning: '#b45309',
  warningSoft: '#fef3c7',
  danger: '#dc2626',
  dangerSoft: '#fee2e2',
  white: '#ffffff',
} as const;
