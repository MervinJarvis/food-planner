import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { PantryProvider } from '../context/PantryContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ProfileProvider } from '../context/ProfileContext';
import { ThemeProvider, useTheme, useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';
import { SavedDataProvider } from '../context/SavedDataContext';

function RootNavigator() {
  const { session, guest, loading } = useAuth();
  const { colors, styles } = useThemedStyles(createStyles);
  const { mode } = useTheme();
  const hasAppAccess = Boolean(session) || guest;

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Checking your account…</Text>
      </View>
    );
  }

  return (
    <>
    <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
    <Stack screenOptions={{
      contentStyle: { backgroundColor: colors.background },
      headerStyle: { backgroundColor: colors.surface },
      headerTintColor: colors.text,
      headerTitleStyle: { color: colors.text },
    }}>
      <Stack.Protected guard={!hasAppAccess}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="forgot-username" options={{ headerShown: false }} />
      <Stack.Screen name="reset-password" options={{ headerShown: false }} />
      <Stack.Protected guard={hasAppAccess}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="results" />
        <Stack.Screen name="cooking" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
    <LanguageProvider>
      <AuthProvider>
        <ProfileProvider>
          <PantryProvider>
            <SavedDataProvider>
              <RootNavigator />
            </SavedDataProvider>
          </PantryProvider>
        </ProfileProvider>
      </AuthProvider>
    </LanguageProvider>
    </ThemeProvider>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 15,
  },
});
