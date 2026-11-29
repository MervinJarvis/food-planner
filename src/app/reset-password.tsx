import { useState } from 'react';
import { router } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';

export default function ResetPasswordScreen() {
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
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ACCOUNT RECOVERY</Text>
        <Text style={styles.title}>Choose a new password</Text>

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
            <TextInput
              accessibilityLabel="New password"
              autoCapitalize="none"
              editable={!submitting}
              placeholder="New password"
              placeholderTextColor="#7A6B5E"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
            />

            <Text style={styles.label}>Confirm new password</Text>
            <TextInput
              accessibilityLabel="Confirm new password"
              autoCapitalize="none"
              editable={!submitting}
              placeholder="Re-enter new password"
              placeholderTextColor="#7A6B5E"
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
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
                {submitting ? 'Updating…' : 'Update password'}
              </Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#FFF8F0',
  },
  card: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 22,
    borderWidth: 1,
    borderColor: '#E8D5C4',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  eyebrow: {
    color: '#C45C26',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 8,
    color: '#7A2E0E',
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 8,
    color: '#5C4A3A',
    fontSize: 15,
    lineHeight: 22,
  },
  label: {
    marginTop: 14,
    marginBottom: 6,
    color: '#5C4A3A',
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#D8C4B1',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    color: '#3D2B1F',
    fontSize: 16,
  },
  error: {
    marginTop: 10,
    color: '#9A3412',
    fontSize: 14,
  },
  submitButton: {
    minHeight: 52,
    marginTop: 20,
    borderRadius: 12,
    backgroundColor: '#C45C26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  backButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 8,
  },
  backButtonText: {
    color: '#2D6A4F',
    fontSize: 14,
    fontWeight: '800',
  },
});
