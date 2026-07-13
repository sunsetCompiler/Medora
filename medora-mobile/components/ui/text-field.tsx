import { forwardRef } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';

interface TextFieldProps extends TextInputProps {
  label?: string;
  error?: string;
}

/**
 * Labeled text input with the app's consistent rounded-border treatment and
 * inline error message. A thin wrapper, but it keeps every form (auth,
 * medicine editor) visually and behaviorally identical.
 */
export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, error, className = '', ...rest },
  ref
) {
  return (
    <View>
      {label ? <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">{label}</Text> : null}
      <TextInput
        ref={ref}
        placeholderTextColor="#a3a3a3"
        className={`rounded-2xl border bg-white px-4 py-3.5 text-[15px] text-neutral-900 ${
          error ? 'border-red-300' : 'border-neutral-200'
        } ${className}`}
        {...rest}
      />
      {error ? <Text className="mt-1.5 text-[13px] text-red-600">{error}</Text> : null}
    </View>
  );
});
