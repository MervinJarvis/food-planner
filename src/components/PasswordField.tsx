import { useState } from 'react';
import type { Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

type PasswordFieldProps = {
  accessibilityLabel: string;
  autoComplete: 'current-password' | 'new-password';
  editable: boolean;
  inputRef?: Ref<TextInputInstance>;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
  placeholder: string;
  returnKeyType?: 'done' | 'go' | 'next' | 'send';
  value: string;
};

export function PasswordField({
  accessibilityLabel,
  autoComplete,
  editable,
  inputRef,
  onChangeText,
  onSubmitEditing,
  placeholder,
  returnKeyType = 'done',
  value,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={styles.wrap}>
      <TextInput
        ref={inputRef}
        accessibilityLabel={accessibilityLabel}
        autoCapitalize="none"
        autoComplete={autoComplete}
        autoCorrect={false}
        editable={editable}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={styles.placeholder.color}
        returnKeyType={returnKeyType}
        secureTextEntry={!visible}
        style={styles.input}
        textContentType={autoComplete === 'new-password' ? 'newPassword' : 'password'}
        value={value}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        accessibilityState={{ disabled: !editable }}
        disabled={!editable}
        onPress={() => setVisible((current) => !current)}
        style={styles.toggle}
      >
        <Text style={styles.toggleText}>{visible ? 'Hide' : 'Show'}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: colors.text,
  },
  placeholder: { color: colors.muted },
  toggle: { paddingHorizontal: 12, paddingVertical: 10 },
  toggleText: { color: colors.primary, fontWeight: '700' },
});
