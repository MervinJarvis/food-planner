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

export default function ForgotUsernameScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    configurationError,
    requestUsernameRecovery,
    user,
    usernameRecoveryError,
    usernameRecoveryStatus,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const username = user?.user_metadata.username;
  const hasUsername = typeof username === 'string' && username.length > 0;
  const linkPending =
    usernameRecoveryStatus === 'idle' || usernameRecoveryStatus === 'processing';

  const submit = async () => {
    setMessage(null);
    setActionError(null);
    if (!email.trim()) {
      setActionError('Enter the email address linked to your account.');
      return;
    }

    setSubmitting(true);
    try {
      await requestUsernameRecovery(email);
      setMessage('If an account uses that email, a secure sign-in link will be sent.');
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not send the sign-in link.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      eyebrow="ACCOUNT RECOVERY"
      title="Forgot username?"
      subtitle="Recover access to your Food Planner account."
    >

        {configurationError ? <Text style={styles.error}>{configurationError}</Text> : null}
        {usernameRecoveryError ? (
          <Text style={styles.error}>{usernameRecoveryError}</Text>
        ) : null}

        {hasUsername ? (
          <>
            <Text style={styles.subtitle}>Your username is:</Text>
            <Text accessibilityLabel="Your username" style={styles.username}>
              {username}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/(tabs)')}
              style={styles.submitButton}
            >
              <Text style={styles.submitButtonText}>Continue</Text>
            </Pressable>
          </>
        ) : usernameRecoveryStatus === 'ready' ? (
          <>
            <Text style={styles.subtitle}>
              Your email is verified, but we couldn’t find a username for this account.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/login')}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>Back to log in</Text>
            </Pressable>
          </>
        ) : usernameRecoveryStatus === 'error' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/login')}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>Back to log in</Text>
          </Pressable>
        ) : linkPending && usernameRecoveryStatus === 'processing' ? (
          <Text style={styles.subtitle}>Verifying your sign-in link…</Text>
        ) : (
          <>
            <Text style={styles.subtitle}>
              Enter the email linked to your account. We’ll send a secure sign-in link; opening it
              signs you in and shows your username here.
            </Text>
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
                {submitting ? 'Sending…' : 'Email me a sign-in link'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/login')}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>Back to log in</Text>
            </Pressable>
          </>
        )}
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
  username: {
    marginTop: 4,
    color: colors.secondary,
    fontSize: 22,
    fontWeight: '800',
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
