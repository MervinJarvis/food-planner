import { useState } from 'react';
import { router } from 'expo-router';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { AuthCard } from '../components/AuthCard';

export default function ForgotPasswordScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { configurationError, requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setMessage(null);
    setActionError(null);
    if (!email.trim()) {
      setActionError('Enter the email address linked to your account.');
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setMessage('If an account uses that email, a password reset link will be sent.');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not send the password reset email.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      eyebrow="ACCOUNT RECOVERY"
      title="Forgot password?"
      subtitle="Enter the email linked to your account and we’ll send you a secure reset link."
    >

        {configurationError ? <Text style={styles.error}>{configurationError}</Text> : null}
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {message ? <Text style={styles.success}>{message}</Text> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          accessibilityLabel="Email address"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          editable={!submitting}
          keyboardType="email-address"
          onSubmitEditing={() => void submit()}
          placeholder="you@example.com"
          placeholderTextColor={colors.muted}
          returnKeyType="send"
          textContentType="emailAddress"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />

        <Pressable
          accessibilityRole="button"
          disabled={submitting || Boolean(configurationError)}
          onPress={submit}
          style={[
            styles.submitButton,
            (submitting || Boolean(configurationError)) && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.submitButtonText}>
            {submitting ? 'Sending…' : 'Send reset link'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/login')}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>Back to log in</Text>
        </Pressable>
    </AuthCard>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  label: {
    marginTop: 14,
    marginBottom: 6,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
  },
  error: {
    marginTop: 10,
    color: colors.error,
    fontSize: 14,
  },
  success: {
    marginTop: 10,
    color: colors.secondary,
    fontSize: 14,
  },
  submitButton: {
    minHeight: 52,
    marginTop: 20,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  submitButtonText: {
    color: colors.primaryText,
    fontSize: 16,
    fontWeight: '800',
  },
  backButton: {
    alignSelf: 'center',
    marginTop: 12,
    padding: 8,
  },
  backButtonText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
});
