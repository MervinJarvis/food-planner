import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { AuthCard } from '../components/AuthCard';
import { PasswordField } from '../components/PasswordField';

export default function LoginScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const {
    loading,
    configurationError,
    sessionError,
    signIn,
    signInWithGoogle,
    signUp,
    startGuestMode,
  } = useAuth();
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmPasswordRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    setActionError(null);
    setMessage(null);

    if (!username.trim()) {
      setActionError('Enter your username or phone number.');
      return;
    }
    if (password.length < 8) {
      setActionError('Password must be at least 8 characters.');
      return;
    }
    if (isSigningUp && !email.trim()) {
      setActionError('Enter your email address.');
      return;
    }
    if (isSigningUp && password !== confirmPassword) {
      setActionError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSigningUp) {
        const result = await signUp(username, email, password);
        const confirmationMessage = result.emailConfirmationRequired
          ? 'Account created. Confirm your email, then sign in with your username or phone.'
          : 'Account created and signed in.';
        const importMessage = result.pantryImportPending
          ? ' Your existing pantry will be imported to this account.'
          : '';
        const guestImportMessage = result.guestPantryImportPending
          ? ' Your guest pantry will be imported to this account.'
          : '';
        setMessage(`${confirmationMessage}${importMessage}${guestImportMessage}`);
        if (result.pantryImportWarning) setActionError(result.pantryImportWarning);
      } else {
        await signIn(username, password);
      }
    } catch (submitError) {
      setActionError(
        submitError instanceof Error ? submitError.message : 'Authentication failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = () => {
    setIsSigningUp((current) => !current);
    setMessage(null);
    setActionError(null);
    setConfirmPassword('');
  };

  return (
    <AuthCard
      eyebrow="YOUR KITCHEN, YOUR PLAN"
      title={isSigningUp ? 'Create account' : 'Welcome back'}
      subtitle={
        isSigningUp
          ? 'Create an account to keep your pantry private and synced.'
          : 'Sign in to access your saved pantry.'
      }
    >

        {configurationError ? (
          <Text style={styles.error}>{configurationError}</Text>
        ) : null}
        {sessionError ? <Text style={styles.error}>{sessionError}</Text> : null}
        {actionError ? <Text style={styles.error}>{actionError}</Text> : null}
        {message ? <Text style={styles.success}>{message}</Text> : null}

        <Text style={styles.label}>Username or phone number</Text>
        <TextInput
          accessibilityLabel="Username or phone number"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          editable={!submitting}
          placeholder="Your name or phone number"
          placeholderTextColor={colors.muted}
          returnKeyType={isSigningUp ? 'next' : 'next'}
          textContentType="username"
          value={username}
          onChangeText={setUsername}
          onSubmitEditing={() => {
            if (isSigningUp) emailRef.current?.focus();
            else passwordRef.current?.focus();
          }}
          style={styles.input}
        />

        {!isSigningUp ? (
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => router.push('/forgot-username')}
            style={styles.forgotPasswordButton}
          >
            <Text style={styles.switchButtonText}>Forgot username?</Text>
          </Pressable>
        ) : null}

        {isSigningUp ? (
          <>
            <Text style={styles.label}>Email</Text>
            <TextInput
              accessibilityLabel="Email address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              editable={!submitting}
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              ref={emailRef}
              returnKeyType="next"
              textContentType="emailAddress"
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => passwordRef.current?.focus()}
              style={styles.input}
            />
          </>
        ) : null}

        <Text style={styles.label}>Password (minimum 8 characters)</Text>
        <PasswordField
          accessibilityLabel="Password"
          autoComplete={isSigningUp ? 'new-password' : 'current-password'}
          editable={!submitting}
          inputRef={passwordRef}
          onSubmitEditing={() => {
            if (isSigningUp) confirmPasswordRef.current?.focus();
            else void submit();
          }}
          placeholder="Password"
          returnKeyType={isSigningUp ? 'next' : 'done'}
          value={password}
          onChangeText={setPassword}
        />

        {!isSigningUp ? (
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => router.push('/forgot-password')}
            style={styles.forgotPasswordButton}
          >
            <Text style={styles.switchButtonText}>Forgot password?</Text>
          </Pressable>
        ) : null}

        {isSigningUp ? (
          <>
            <Text style={styles.label}>Confirm password</Text>
            <PasswordField
              accessibilityLabel="Confirm password"
              autoComplete="new-password"
              editable={!submitting}
              inputRef={confirmPasswordRef}
              onSubmitEditing={() => void submit()}
              placeholder="Re-enter password"
              returnKeyType="done"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          </>
        ) : null}

        <Pressable
          accessibilityRole="button"
          disabled={submitting || loading || Boolean(configurationError)}
          onPress={submit}
          style={[
            styles.submitButton,
            (submitting || loading || Boolean(configurationError)) && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.submitButtonText}>
            {submitting ? 'Please wait…' : isSigningUp ? 'Sign up' : 'Log in'}
          </Text>
        </Pressable>

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or</Text>
          <View style={styles.dividerLine} />
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={submitting || loading || Boolean(configurationError)}
          onPress={async () => {
            setActionError(null);
            setMessage(null);
            setSubmitting(true);
            try {
              await signInWithGoogle();
            } catch (googleError) {
              setActionError(
                googleError instanceof Error
                  ? googleError.message
                  : 'Could not sign in with Google. Please try again.',
              );
            } finally {
              setSubmitting(false);
            }
          }}
          style={[
            styles.googleButton,
            (submitting || loading || Boolean(configurationError)) && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.googleIcon}>G</Text>
          <Text style={styles.googleButtonText}>Continue with Google</Text>
        </Pressable>

        {!isSigningUp ? (
          <>
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.dividerLine} />
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={loading || submitting}
              onPress={async () => {
                setActionError(null);
                try {
                  await startGuestMode();
                } catch (guestError) {
                  setActionError(
                    guestError instanceof Error
                      ? guestError.message
                      : 'Could not start guest mode.',
                  );
                }
              }}
              style={[
                styles.guestButton,
                (loading || submitting) && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.guestButtonText}>Continue as guest</Text>
            </Pressable>
            <Text style={styles.guestNote}>Guest pantry data stays on this device.</Text>
          </>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchPrompt}>
            {isSigningUp ? 'Already have an account?' : 'Don’t have an account?'}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={switchMode}
            style={styles.switchButton}
          >
            <Text style={styles.switchButtonText}>
              {isSigningUp ? 'Log in' : 'Sign up'}
            </Text>
          </Pressable>
        </View>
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
  divider: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    height: 1,
    flex: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    color: colors.muted,
    fontSize: 13,
  },
  googleButton: {
    minHeight: 50,
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.surface,
  },
  googleIcon: {
    color: colors.google,
    fontSize: 18,
    fontWeight: '800',
  },
  googleButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  guestButton: {
    minHeight: 50,
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestButtonText: {
    color: colors.secondary,
    fontSize: 16,
    fontWeight: '800',
  },
  guestNote: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
  },
  switchRow: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  switchPrompt: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  switchButton: {
    padding: 6,
  },
  forgotPasswordButton: {
    alignSelf: 'flex-end',
    paddingVertical: 8,
  },
  switchButtonText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
});
