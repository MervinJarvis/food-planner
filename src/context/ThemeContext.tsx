import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { themeColors, type ThemeColors, type ThemeMode } from '../theme';

const THEME_STORAGE_KEY = '@food-planner/theme';

type ThemeContextValue = {
  mode: ThemeMode;
  colors: ThemeColors;
  loading: boolean;
  error: string | null;
  setMode: (mode: ThemeMode) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [mode, setModeState] = useState<ThemeMode>('light');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((storedMode) => {
        if (active && isThemeMode(storedMode)) setModeState(storedMode);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? `Theme preference could not be loaded: ${loadError.message}`
              : 'Theme preference could not be loaded.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const colors = themeColors[mode];

  useEffect(() => {
    let active = true;
    SystemUI.setBackgroundColorAsync(colors.background).catch((themeError: unknown) => {
      if (active) {
        setError(
          themeError instanceof Error
            ? `Theme could not be applied: ${themeError.message}`
            : 'Theme could not be applied.',
        );
      }
    });
    return () => {
      active = false;
    };
  }, [colors.background]);

  const setMode = useCallback(async (nextMode: ThemeMode) => {
    setError(null);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, nextMode);
      setModeState(nextMode);
    } catch (saveError: unknown) {
      const message = saveError instanceof Error
        ? `Theme preference could not be saved: ${saveError.message}`
        : 'Theme preference could not be saved.';
      setError(message);
      throw new Error(message);
    }
  }, []);

  const value = useMemo(
    () => ({ mode, colors, loading, error, setMode }),
    [mode, colors, loading, error, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider.');
  return context;
}

export function useThemedStyles<T>(createStyles: (colors: ThemeColors) => T): {
  colors: ThemeColors;
  styles: T;
} {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors, createStyles]);
  return { colors, styles };
}
