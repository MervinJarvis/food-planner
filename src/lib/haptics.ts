import * as Haptics from 'expo-haptics';

export async function playHaptic(type: 'light' | 'success' | 'error'): Promise<void> {
  try {
    if (type === 'light') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      await Haptics.notificationAsync(
        type === 'success'
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error,
      );
    }
  } catch (error) {
    console.warn('Haptic feedback could not be played.', error);
  }
}
