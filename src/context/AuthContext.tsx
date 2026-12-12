import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfigurationError } from '../lib/supabase';
import {
  GUEST_MODE_STORAGE_KEY,
  GUEST_PANTRY_STORAGE_KEY,
  GUEST_SIGNUP_PENDING_KEY,
  LEGACY_PANTRY_STORAGE_KEY,
  PENDING_GUEST_PANTRY_IMPORT_KEY,
  PENDING_PANTRY_IMPORT_KEY,
} from '../lib/pantryStorage';

type SignUpResult = {
  emailConfirmationRequired: boolean;
  pantryImportPending: boolean;
  guestPantryImportPending: boolean;
  pantryImportWarning: string | null;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  guest: boolean;
  loading: boolean;
  accountSetupPending: boolean;
  sessionError: string | null;
  configurationError: string | null;
  passwordRecoveryStatus: 'idle' | 'processing' | 'ready' | 'error';
  passwordRecoveryError: string | null;
  usernameRecoveryStatus: 'idle' | 'processing' | 'ready' | 'error';
  usernameRecoveryError: string | null;
  pendingPantryImportUserId: string | null;
  pendingGuestPantryImportUserId: string | null;
  signIn: (identifier: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signUp: (username: string, email: string, password: string) => Promise<SignUpResult>;
  requestPasswordReset: (email: string) => Promise<void>;
  requestUsernameRecovery: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  startGuestMode: () => Promise<void>;
  leaveGuestMode: () => Promise<void>;
  prepareGuestAccountSignup: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearPendingPantryImport: (userId: string, removeLegacyPantry: boolean) => Promise<void>;
  clearPendingGuestPantryImport: (userId: string, removeGuestPantry: boolean) => Promise<void>;
};

type UsernameLoginResponse = {
  access_token: string;
  refresh_token: string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

if (process.env.EXPO_OS === 'web') {
  WebBrowser.maybeCompleteAuthSession();
}

function normalizeLoginIdentifier(value: string): string {
  const trimmed = value.trim();
  const compactPhone = trimmed.replace(/[\s().-]/g, '');
  if (/^\+?\d+$/.test(compactPhone)) return compactPhone;
  return trimmed.toLowerCase();
}

function requireSupabase() {
  if (!supabase) {
    throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.');
  }
  return supabase;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const linkingUrl = Linking.useLinkingURL();
  const [session, setSession] = useState<Session | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accountSetupPending, setAccountSetupPending] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [passwordRecoveryStatus, setPasswordRecoveryStatus] =
    useState<AuthContextValue['passwordRecoveryStatus']>('idle');
  const [passwordRecoveryError, setPasswordRecoveryError] = useState<string | null>(null);
  const [usernameRecoveryStatus, setUsernameRecoveryStatus] =
    useState<AuthContextValue['usernameRecoveryStatus']>('idle');
  const [usernameRecoveryError, setUsernameRecoveryError] = useState<string | null>(null);
  const processedRecoveryUrl = useRef<string | null>(null);
  const oauthCodeExchanges = useRef(new Map<string, Promise<void>>());
  const [pendingPantryImportUserId, setPendingPantryImportUserId] = useState<string | null>(null);
  const [pendingGuestPantryImportUserId, setPendingGuestPantryImportUserId] = useState<string | null>(null);

  const exchangeOAuthCallback = useCallback(async (callbackUrl: string) => {
    const url = new URL(callbackUrl);
    const params = new URLSearchParams(url.search);
    new URLSearchParams(url.hash.slice(1)).forEach((value, key) => {
      params.set(key, value);
    });

    const callbackError = params.get('error_description') ?? params.get('error');
    if (callbackError) throw new Error(callbackError);

    const code = params.get('code');
    if (!code) return;

    let exchange = oauthCodeExchanges.current.get(code);
    if (!exchange) {
      exchange = (async () => {
        const { error } = await requireSupabase().auth.exchangeCodeForSession(code);
        if (error) throw error;
        await AsyncStorage.multiRemove([GUEST_MODE_STORAGE_KEY, GUEST_SIGNUP_PENDING_KEY]);
      })();
      oauthCodeExchanges.current.set(code, exchange);
    }

    try {
      await exchange;
    } catch (error) {
      oauthCodeExchanges.current.delete(code);
      throw error;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const authListener = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession) setGuest(false);
      setSessionError(null);
      setLoading(false);
    });

    Promise.all([
      supabase
        ? supabase.auth.getSession().then(({ data, error }) => {
          if (error) throw error;
          return data.session;
        })
        : Promise.resolve(null),
      AsyncStorage.multiGet([
        GUEST_MODE_STORAGE_KEY,
        PENDING_PANTRY_IMPORT_KEY,
        PENDING_GUEST_PANTRY_IMPORT_KEY,
      ]),
    ])
      .then(([nextSession, storedValues]) => {
        if (!active) return;
        const values = new Map(storedValues);
        setSession(nextSession);
        setGuest(!nextSession && values.get(GUEST_MODE_STORAGE_KEY) === 'true');
        setPendingPantryImportUserId(values.get(PENDING_PANTRY_IMPORT_KEY) ?? null);
        setPendingGuestPantryImportUserId(
          values.get(PENDING_GUEST_PANTRY_IMPORT_KEY) ?? null,
        );
        setSessionError(null);
      })
      .catch((sessionError: unknown) => {
        if (active) {
          setSession(null);
          setSessionError(
            `Could not restore your sign-in: ${
              sessionError instanceof Error ? sessionError.message : 'Unexpected session error.'
            }`,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      authListener?.data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!linkingUrl) return;

    let url: URL;
    try {
      url = new URL(linkingUrl);
    } catch {
      return;
    }

    const params = new URLSearchParams(url.search);
    new URLSearchParams(url.hash.slice(1)).forEach((value, key) => {
      params.set(key, value);
    });

    const isPasswordRecoveryLink =
      params.get('type') === 'recovery' ||
      url.pathname.includes('reset-password') ||
      url.hostname === 'reset-password';
    const isUsernameRecoveryLink =
      params.get('type') === 'magiclink' ||
      url.pathname.includes('forgot-username') ||
      url.hostname === 'forgot-username';
    const isOAuthCallback =
      process.env.EXPO_OS !== 'web' &&
      (url.hostname === 'login' || url.pathname.replace(/\/+$/, '').endsWith('/login'));
    if (isOAuthCallback && (params.has('code') || params.has('error'))) {
      void exchangeOAuthCallback(linkingUrl).catch((oauthError: unknown) => {
        setSessionError(
          `Could not complete Google sign-in: ${
            oauthError instanceof Error ? oauthError.message : 'Unexpected authentication error.'
          }`,
        );
      });
      return;
    }
    if (
      (!isPasswordRecoveryLink && !isUsernameRecoveryLink) ||
      processedRecoveryUrl.current === linkingUrl
    ) return;
    processedRecoveryUrl.current = linkingUrl;

    const recoverPassword = async () => {
      if (isPasswordRecoveryLink) {
        setPasswordRecoveryStatus('processing');
        setPasswordRecoveryError(null);
      } else {
        setUsernameRecoveryStatus('processing');
        setUsernameRecoveryError(null);
      }
      try {
        const client = requireSupabase();
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        const code = params.get('code');
        const linkError =
          params.get('error_description') ?? params.get('error');

        if (linkError) throw new Error(linkError);
        if (accessToken && refreshToken) {
          const { error } = await client.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        } else if (code) {
          const { error } = await client.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else {
          throw new Error(
            isPasswordRecoveryLink
              ? 'This password reset link is invalid or has expired. Request a new one.'
              : 'This sign-in link is invalid or has expired. Request a new one.',
          );
        }

        if (isPasswordRecoveryLink) {
          setPasswordRecoveryStatus('ready');
        } else {
          setUsernameRecoveryStatus('ready');
        }
      } catch (recoveryError) {
        const message = recoveryError instanceof Error
          ? recoveryError.message
          : 'Could not verify the sign-in link.';
        if (isPasswordRecoveryLink) {
          setPasswordRecoveryError(message);
          setPasswordRecoveryStatus('error');
        } else {
          setUsernameRecoveryError(message);
          setUsernameRecoveryStatus('error');
        }
      }
    };

    void recoverPassword();
  }, [exchangeOAuthCallback, linkingUrl]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    const client = requireSupabase();
    const { data, error } = await client.functions.invoke<UsernameLoginResponse>(
      'login-with-username',
      { body: { identifier: normalizeLoginIdentifier(identifier), password } },
    );
    if (error instanceof FunctionsHttpError) {
      const responseBody: unknown = await error.context.json().catch(() => null);
      if (
        typeof responseBody === 'object' &&
        responseBody !== null &&
        'error' in responseBody &&
        typeof responseBody.error === 'string'
      ) {
        throw new Error(responseBody.error);
      }
      if (error.context.status === 404) {
        throw new Error(
          'The username sign-in service is not deployed. Deploy the login-with-username Supabase function.',
        );
      }
      if (error.context.status === 401) {
        throw new Error(
          'The username sign-in service rejected this request. Confirm its verify_jwt setting is disabled, then try again.',
        );
      }
    }
    if (error) {
      throw new Error(
        `Could not reach username sign-in service: ${error.message}. Check that the function is deployed and restart Expo after editing .env.`,
      );
    }
    if (!data?.access_token || !data.refresh_token) {
      throw new Error('Sign-in did not return a valid session.');
    }

    await AsyncStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
    const { error: sessionError } = await client.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    if (sessionError) throw sessionError;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const client = requireSupabase();
    const redirectTo = Linking.createURL('login');
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data.url) throw new Error('Google sign-in did not return an authorization URL.');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'success') {
      await exchangeOAuthCallback(result.url);
    }
  }, [exchangeOAuthCallback]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: Linking.createURL('reset-password') },
    );
    if (error) throw error;
  }, []);

  const requestUsernameRecovery = useCallback(async (email: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: Linking.createURL('forgot-username'),
      },
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.updateUser({ password });
    if (error) throw error;
    setPasswordRecoveryStatus('idle');
    setPasswordRecoveryError(null);
  }, []);

  const signUp = useCallback(async (
    username: string,
    email: string,
    password: string,
  ): Promise<SignUpResult> => {
    const client = requireSupabase();
    const normalizedUsername = normalizeLoginIdentifier(username);
    if (!normalizedUsername) throw new Error('Enter a username or phone number.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters.');

    setAccountSetupPending(true);
    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { username: normalizedUsername } },
      });
      if (error) {
        if (/database error (saving|creating) new user/i.test(error.message)) {
          throw new Error(
            'Supabase could not create the user profile. Apply both database migrations and check the profile-creation trigger; also verify the username is unique.',
          );
        }
        throw error;
      }

      let pantryImportPending = false;
      let guestPantryImportPending = false;
      let pantryImportWarning: string | null = null;
      if (data.user) {
        try {
          const legacyPantry = await AsyncStorage.getItem(LEGACY_PANTRY_STORAGE_KEY);
          if (legacyPantry !== null) {
            const currentImportOwner = await AsyncStorage.getItem(PENDING_PANTRY_IMPORT_KEY);
            if (currentImportOwner && currentImportOwner !== data.user.id) {
              pantryImportWarning = 'This device has pantry data queued for another account.';
            } else {
              await AsyncStorage.setItem(PENDING_PANTRY_IMPORT_KEY, data.user.id);
              setPendingPantryImportUserId(data.user.id);
              pantryImportPending = true;
            }
          }
        } catch (storageError) {
          pantryImportWarning = storageError instanceof Error
            ? `Account created, but this device's pantry could not be queued for import: ${storageError.message}`
            : 'Account created, but this device’s pantry could not be queued for import.';
        }
      }
      if (data.user) {
        try {
          const guestSignupPending = await AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY);
          const guestPantry = await AsyncStorage.getItem(GUEST_PANTRY_STORAGE_KEY);
          if (guestSignupPending === 'true') {
            if (guestPantry !== null) {
              const currentImportOwner = await AsyncStorage.getItem(PENDING_GUEST_PANTRY_IMPORT_KEY);
              if (currentImportOwner && currentImportOwner !== data.user.id) {
                pantryImportWarning = 'Guest pantry data is queued for another account.';
              } else {
                await AsyncStorage.setItem(PENDING_GUEST_PANTRY_IMPORT_KEY, data.user.id);
                setPendingGuestPantryImportUserId(data.user.id);
                guestPantryImportPending = true;
                await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
              }
            } else {
              await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
            }
          }
        } catch (storageError) {
          pantryImportWarning = storageError instanceof Error
            ? `Account created, but guest pantry could not be queued for import: ${storageError.message}`
            : 'Account created, but guest pantry could not be queued for import.';
        }
      }

      return {
        emailConfirmationRequired: data.session === null,
        pantryImportPending,
        guestPantryImportPending,
        pantryImportWarning,
      };
    } finally {
      setAccountSetupPending(false);
    }
  }, []);

  const startGuestMode = useCallback(async () => {
    if (session) throw new Error('Sign out before entering guest mode.');
    await AsyncStorage.setItem(GUEST_MODE_STORAGE_KEY, 'true');
    await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
    setGuest(true);
    setSessionError(null);
  }, [session]);

  const leaveGuestMode = useCallback(async () => {
    await AsyncStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
    setGuest(false);
  }, []);

  const prepareGuestAccountSignup = useCallback(async () => {
    if (!guest) throw new Error('Guest mode is not active.');
    await AsyncStorage.setItem(GUEST_SIGNUP_PENDING_KEY, 'true');
    await AsyncStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    setGuest(false);
  }, [guest]);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
    setGuest(false);
    const client = requireSupabase();
    const { error } = await client.auth.signOut();
    if (error) throw error;
  }, []);

  // Permanently deletes the signed-in account (profile, pantry, posts, photos) through the
  // `delete-account` edge function, then clears everything stored on this device.
  const deleteAccount = useCallback(async () => {
    const client = requireSupabase();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) throw new Error('Sign in again to delete your account.');

    const { error } = await client.functions.invoke('delete-account', { method: 'POST' });
    if (error) {
      let message = 'Could not delete your account. Please try again.';
      const context = (error as { context?: unknown }).context;
      if (context instanceof Response) {
        try {
          const body: unknown = await context.json();
          if (
            typeof body === 'object' && body !== null && 'error' in body &&
            typeof body.error === 'string'
          ) {
            message = body.error;
          }
        } catch {
          // Keep the generic message.
        }
      }
      throw new Error(message);
    }

    await AsyncStorage.multiRemove([
      GUEST_MODE_STORAGE_KEY,
      GUEST_SIGNUP_PENDING_KEY,
      GUEST_PANTRY_STORAGE_KEY,
      PENDING_PANTRY_IMPORT_KEY,
      PENDING_GUEST_PANTRY_IMPORT_KEY,
      '@food-planner/profile-preferences',
    ]);
    setGuest(false);
    // The server user is already gone; a local sign-out just clears the stored session.
    await client.auth.signOut({ scope: 'local' });
  }, []);

  const clearPendingPantryImport = useCallback(async (
    userId: string,
    removeLegacyPantry: boolean,
  ) => {
    const pendingUserId = await AsyncStorage.getItem(PENDING_PANTRY_IMPORT_KEY);
    if (pendingUserId !== userId) return;
    if (removeLegacyPantry) {
      await AsyncStorage.removeItem(LEGACY_PANTRY_STORAGE_KEY);
    }
    await AsyncStorage.removeItem(PENDING_PANTRY_IMPORT_KEY);
    setPendingPantryImportUserId(null);
  }, []);

  const clearPendingGuestPantryImport = useCallback(async (
    userId: string,
    removeGuestPantry: boolean,
  ) => {
    const pendingUserId = await AsyncStorage.getItem(PENDING_GUEST_PANTRY_IMPORT_KEY);
    if (pendingUserId !== userId) return;
    if (removeGuestPantry) {
      await AsyncStorage.removeItem(GUEST_PANTRY_STORAGE_KEY);
    }
    await AsyncStorage.removeItem(PENDING_GUEST_PANTRY_IMPORT_KEY);
    setPendingGuestPantryImportUserId(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    guest,
    loading,
    accountSetupPending,
    sessionError,
    configurationError: supabaseConfigurationError,
    passwordRecoveryStatus,
    passwordRecoveryError,
    usernameRecoveryStatus,
    usernameRecoveryError,
    pendingPantryImportUserId,
    pendingGuestPantryImportUserId,
    signIn,
    signInWithGoogle,
    signUp,
    requestPasswordReset,
    requestUsernameRecovery,
    updatePassword,
    startGuestMode,
    leaveGuestMode,
    prepareGuestAccountSignup,
    signOut,
    deleteAccount,
    clearPendingPantryImport,
    clearPendingGuestPantryImport,
  }), [
    accountSetupPending,
    clearPendingPantryImport,
    clearPendingGuestPantryImport,
    deleteAccount,
    guest,
    loading,
    pendingPantryImportUserId,
    pendingGuestPantryImportUserId,
    prepareGuestAccountSignup,
    passwordRecoveryError,
    passwordRecoveryStatus,
    requestUsernameRecovery,
    requestPasswordReset,
    session,
    sessionError,
    signIn,
    signInWithGoogle,
    signOut,
    signUp,
    startGuestMode,
    updatePassword,
    usernameRecoveryError,
    usernameRecoveryStatus,
    leaveGuestMode,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
