import { useRef, useState } from 'react';
import { router } from 'expo-router';
import {
  Pressable,
  StyleSheet,
  Text,
  type TextInputInstance,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { AuthCard } from '../components/AuthCard';
import { PasswordField } from '../components/PasswordField';

export default function ResetPasswordScreen() {
  const { styles } = useThemedStyles(createStyles);
  const {
    configurationError,
    passwordRecoveryError,
    passwordRecoveryStatus,
    updatePassword,
  } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const confirmPasswordRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    setActionError(null);
    if (password.length < 8) {
      setActionError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setActionError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      router.replace('/(tabs)');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not update your password.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const linkPending = passwordRecoveryStatus === 'idle' || passwordRecoveryStatus === 'processing';
  const recoveryError = passwordRecoveryError ??
    (passwordRecoveryStatus === 'error' ? 'Could not verify the password reset link.' : null);

  return (
    <AuthCard
      eyebrow="ACCOUNT RECOVERY"
      title="Choose a new password"
      subtitle="Use at least eight characters and confirm your new password."
    >

        {configurationError ? <Text style={styles.error}>{configurationError}</Text> : null}
        {linkPending ? (
          <Text style={styles.subtitle}>
            {passwordRecoveryStatus === 'processing'
              ? 'Verifying your reset link…'
              : 'Open the password reset link from your email to continue.'}
          </Text>
        ) : null}
        {recoveryError ? (
          <>
            <Text style={styles.error}>{recoveryError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/forgot-password')}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>Request a new reset link</Text>
            </Pressable>
          </>
        ) : null}

        {passwordRecoveryStatus === 'ready' ? (
          <>
            <Text style={styles.subtitle}>Enter your new password and confirm it below.</Text>
            {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

            <Text style={styles.label}>New password (minimum 8 characters)</Text>
            <PasswordField
              accessibilityLabel="New password"
              autoComplete="new-password"
              editable={!submitting}
              onSubmitEditing={() => confirmPasswordRef.current?.focus()}
              placeholder="New password"
              returnKeyType="next"
              value={password}
              onChangeText={setPassword}
            />

            <Text style={styles.label}>Confirm new password</Text>
            <PasswordField
              accessibilityLabel="Confirm new password"
              autoComplete="new-password"
              editable={!submitting}
              inputRef={confirmPasswordRef}
              onSubmitEditing={() => void submit()}
              placeholder="Re-enter new password"
              returnKeyType="done"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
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
                {submitting ? 'Updating…' : 'Update password'}
              </Text>
            </Pressable>
          </>
        ) : null}
    </AuthCard>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  subtitle: {
    marginTop: 8,
    marginBottom: 8,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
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
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 8,
  },
  backButtonText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
});
