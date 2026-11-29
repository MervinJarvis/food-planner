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

export default function ForgotPasswordScreen() {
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
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ACCOUNT RECOVERY</Text>
        <Text style={styles.title}>Forgot password?</Text>
        <Text style={styles.subtitle}>
          Enter the email linked to your account and we’ll send you a secure reset link.
        </Text>

        {configurationError ? <Text style={styles.error}>{configurationError}</Text> : null}
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {message ? <Text style={styles.success}>{message}</Text> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          accessibilityLabel="Email address"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!submitting}
          keyboardType="email-address"
          placeholder="you@example.com"
          placeholderTextColor="#7A6B5E"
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
  success: {
    marginTop: 10,
    color: '#2D6A4F',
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
    alignSelf: 'center',
    marginTop: 12,
    padding: 8,
  },
  backButtonText: {
    color: '#2D6A4F',
    fontSize: 14,
    fontWeight: '800',
  },
});
