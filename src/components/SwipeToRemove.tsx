import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

const REMOVE_THRESHOLD = 76;
const ACTION_WIDTH = 92;

export function SwipeToRemove({
  children,
  onRemove,
}: {
  children: ReactNode;
  onRemove: () => void;
}) {
  const [translateX] = useState(() => new Animated.Value(0));
  const responder = useMemo(
    () => PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
      onPanResponderMove: (_event, gesture) =>
        translateX.setValue(Math.min(0, Math.max(-ACTION_WIDTH, gesture.dx))),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx <= -REMOVE_THRESHOLD) {
          Animated.timing(translateX, {
            toValue: -ACTION_WIDTH,
            duration: 140,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) onRemove();
          });
        } else {
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
    [onRemove, translateX],
  );
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      <View style={styles.removeAction}>
        <Text style={styles.removeText}>Remove</Text>
      </View>
      <Animated.View
        {...responder.panHandlers}
        style={[styles.row, { transform: [{ translateX }] }]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    marginBottom: 10,
    overflow: 'hidden',
    borderRadius: 14,
  },
  removeAction: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.errorStrong,
  },
  removeText: { color: colors.primaryText, fontWeight: '800' },
  row: { width: '100%' },
});
