import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import {
  ALLERGY_OPTIONS,
  COOKING_SKILLS,
  COOKING_TIMES,
  DIET_TYPES,
  type ProfilePreferences,
  useProfile,
} from '../../context/ProfileContext';
import { useAuth } from '../../context/AuthContext';
import { getUnrecognizedAllergies } from '../../lib/allergies';
import { supabase } from '../../lib/supabase';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import type { ThemeColors } from '../../theme';
import { QuickGuide, type QuickGuideStep } from '../../components/QuickGuide';

const PROFILE_GUIDE: QuickGuideStep[] = [
  { title: 'Set diet and allergies', message: 'Choose a diet type and mark allergies. Matching ingredients are hidden from suggestions.' },
  { title: 'Add cooking preferences', message: 'Choose your cooking skill and available time. Time filters recipes; skill is saved.' },
  { title: 'Save your profile', message: 'Tap Save preferences to keep your selections. Review ingredient labels before cooking.' },
];

function ChoiceGroup<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <>
      <Text style={styles.section}>{label}</Text>
      <View style={styles.choices}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={String(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              style={[styles.choice, selected && styles.choiceSelected, disabled && styles.disabled]}
            >
              <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

type BlockedAccount = { blocked_id: string; blocked_username: string | null };

function AccountSection() {
  const { styles } = useThemedStyles(createStyles);
  const { user, guest, signOut, deleteAccount, prepareGuestAccountSignup } = useAuth();
  const [blocked, setBlocked] = useState<BlockedAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || !supabase) return;
    let active = true;
    supabase
      .from('user_blocks')
      .select('blocked_id, blocked_username')
      .order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError('Blocked accounts could not be loaded.');
        else setBlocked((data ?? []) as BlockedAccount[]);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const run = useCallback(async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  }, []);

  const unblock = (account: BlockedAccount) => run(async () => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error: deleteError } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocked_id', account.blocked_id);
    if (deleteError) throw new Error(deleteError.message);
    setBlocked((current) => current.filter((item) => item.blocked_id !== account.blocked_id));
    setMessage(`${account.blocked_username ?? 'Account'} is unblocked. Pull to refresh Community.`);
  }, 'That account could not be unblocked.');

  const confirmDelete = () => {
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your account, pantry, community posts and photos. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () => {
            void run(deleteAccount, 'Your account could not be deleted.');
          },
        },
      ],
    );
  };

  if (guest) {
    return (
      <View style={styles.accountCard}>
        <Text style={styles.accountTitle}>Guest mode</Text>
        <Text style={styles.helper}>
          Your pantry is saved only on this device. Create an account to sync it and to post,
          report or block in Community.
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void run(prepareGuestAccountSignup, 'Account sign-up could not be opened.')}
          style={styles.accountPrimaryButton}
        >
          <Text style={styles.accountPrimaryButtonText}>Create account to sync</Text>
        </Pressable>
      </View>
    );
  }
  if (!user) return null;

  const username = typeof user.user_metadata?.username === 'string'
    ? user.user_metadata.username
    : null;

  return (
    <View style={styles.accountCard}>
      <Text style={styles.accountTitle}>Account</Text>
      <Text style={styles.helper}>
        {username ? `Signed in as ${username}` : 'Signed in'}{user.email ? ` · ${user.email}` : ''}
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.savedMessage}>{message}</Text> : null}

      <Text style={styles.accountSubtitle}>Blocked accounts</Text>
      {blocked.length === 0 ? (
        <Text style={styles.helper}>You have not blocked anyone.</Text>
      ) : blocked.map((account) => (
        <View key={account.blocked_id} style={styles.accountRow}>
          <Text style={styles.accountRowText}>{account.blocked_username ?? 'Blocked account'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Unblock ${account.blocked_username ?? 'account'}`}
            disabled={busy}
            onPress={() => void unblock(account)}
            style={styles.accountSmallButton}
          >
            <Text style={styles.accountSmallButtonText}>Unblock</Text>
          </Pressable>
        </View>
      ))}

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void run(signOut, 'Could not log out.')}
        style={[styles.accountSecondaryButton, busy && styles.disabled]}
      >
        <Text style={styles.accountSecondaryButtonText}>Log out</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={confirmDelete}
        style={[styles.accountDangerButton, busy && styles.disabled]}
      >
        <Text style={styles.accountDangerButtonText}>
          {busy ? 'Please wait…' : 'Delete account'}
        </Text>
      </Pressable>
    </View>
  );
}

export default function ProfileScreen() {
  const { styles } = useThemedStyles(createStyles);
  const profile = useProfile();

  if (profile.loading) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.status}>Loading your preferences…</Text>
      </ScrollView>
    );
  }

  return (
    <ProfileForm
      preferences={profile.preferences}
      error={profile.error}
      savePreferences={profile.savePreferences}
      footer={<AccountSection />}
    />
  );
}

function ProfileForm({
  preferences,
  error,
  savePreferences,
  footer,
}: {
  preferences: ProfilePreferences;
  error: string | null;
  savePreferences: (preferences: ProfilePreferences) => Promise<void>;
  footer: ReactNode;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const theme = useTheme();
  const [draft, setDraft] = useState<ProfilePreferences>(preferences);
  const [otherAllergies, setOtherAllergies] = useState(() => {
    const knownAllergies = ALLERGY_OPTIONS as readonly string[];
    return preferences.allergies.filter((allergy) => !knownAllergies.includes(allergy)).join(', ');
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [dietAllergyY, setDietAllergyY] = useState(0);
  const [cookingPreferencesY, setCookingPreferencesY] = useState(0);
  const [savePreferencesY, setSavePreferencesY] = useState(0);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const knownAllergies = ALLERGY_OPTIONS as readonly string[];
  const unrecognizedAllergies = useMemo(
    () => getUnrecognizedAllergies(
      otherAllergies.split(',').map((allergy) => allergy.trim()).filter(Boolean),
    ),
    [otherAllergies],
  );

  const openQuickGuide = () => {
    setTourStep(0);
    scrollViewRef.current?.scrollTo({ y: Math.max(0, dietAllergyY - 16), animated: true });
  };

  const advanceTour = () => {
    if (tourStep === null) return;
    if (tourStep < 2) {
      const nextStep = tourStep + 1;
      setTourStep(nextStep);
      const nextY = nextStep === 1 ? cookingPreferencesY : savePreferencesY;
      scrollViewRef.current?.scrollTo({ y: Math.max(0, nextY - 16), animated: true });
    } else {
      setTourStep(null);
    }
  };

  const previousTour = () => {
    if (tourStep === null || tourStep === 0) return;
    const previousStep = tourStep - 1;
    setTourStep(previousStep);
    const previousY = previousStep === 0 ? dietAllergyY : cookingPreferencesY;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, previousY - 16), animated: true });
  };

  const updateDraft = (update: (current: ProfilePreferences) => ProfilePreferences) => {
    setDraft(update);
    setSaved(false);
  };

  const toggleAllergy = (allergy: string) => {
    updateDraft((current) => ({
      ...current,
      allergies: current.allergies.includes(allergy)
        ? current.allergies.filter((item) => item !== allergy)
        : [...current.allergies, allergy],
    }));
  };

  const save = async () => {
    const customAllergies = otherAllergies
      .split(',')
      .map((allergy) => allergy.trim())
      .filter(Boolean);
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      await savePreferences({
        ...draft,
        allergies: [...draft.allergies.filter((allergy) =>
          knownAllergies.includes(allergy),
        ), ...customAllergies],
      });
      setSaved(true);
    } catch (saveFailure) {
      setSaveError(
        saveFailure instanceof Error ? saveFailure.message : 'Profile preferences could not be saved.',
      );
    } finally {
      setSaving(false);
    }
  };

  const disabled = saving;

  return (
    <>
    <ScrollView
      ref={scrollViewRef}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.hero}>
        <View style={styles.heroTopRow}>
          <Text style={styles.eyebrow}>MAKE IT YOURS</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open quick guide"
            onPress={openQuickGuide}
            style={styles.quickGuideButton}
          >
            <Text style={styles.quickGuideButtonText}>Quick guide</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>Food preferences</Text>
        <Text style={styles.subtitle}>
          Save your food and cooking preferences for your meal-planning profile.
        </Text>
      </View>

      <View style={styles.themeSection}>
        <Text style={styles.section}>Appearance</Text>
        <Text style={styles.themeHint}>Choose a light or dark color theme.</Text>
        <View style={styles.choices}>
          {(['light', 'dark'] as const).map((mode) => (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ selected: theme.mode === mode }}
              onPress={() => {
                if (theme.mode !== mode) {
                  void theme.setMode(mode).catch(() => undefined);
                }
              }}
              style={[styles.choice, theme.mode === mode && styles.choiceSelected]}
            >
              <Text style={[styles.choiceText, theme.mode === mode && styles.choiceTextSelected]}>
                {mode === 'light' ? 'Light' : 'Dark'}
              </Text>
            </Pressable>
          ))}
        </View>
        {theme.error ? <Text style={styles.error}>{theme.error}</Text> : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
      {saved ? <Text style={styles.savedMessage}>Preferences saved on this device.</Text> : null}

      <View
        onLayout={(event) => setDietAllergyY(event.nativeEvent.layout.y)}
        style={tourStep === 0 ? styles.tourHighlight : undefined}
      >
        <ChoiceGroup
          label="Diet type"
          options={DIET_TYPES}
          value={draft.dietType}
          onChange={(dietType) => updateDraft((current) => ({ ...current, dietType }))}
          disabled={disabled}
        />

        <Text style={styles.section}>Allergies</Text>
        <Text style={styles.helper}>Choose any that apply. Add others separated by commas.</Text>
        <View style={styles.choices}>
          {ALLERGY_OPTIONS.map((allergy) => {
            const selected = draft.allergies.includes(allergy);
            return (
              <Pressable
                key={allergy}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => toggleAllergy(allergy)}
                style={[styles.choice, selected && styles.choiceSelected, disabled && styles.disabled]}
              >
                <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                  {selected ? '✓ ' : ''}{allergy}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          accessibilityLabel="Other allergies"
          editable={!disabled}
          placeholder="Other allergies (comma separated)"
          placeholderTextColor={colors.muted}
          value={otherAllergies}
          onChangeText={(value) => {
            setOtherAllergies(value);
            setSaved(false);
          }}
          style={styles.input}
        />
        {unrecognizedAllergies.length > 0 ? (
          <Text style={styles.error}>
            We cannot filter recipes for: {unrecognizedAllergies.join(', ')}. These are not
            protected, so check ingredients yourself.
          </Text>
        ) : null}
      </View>

      <View
        onLayout={(event) => setCookingPreferencesY(event.nativeEvent.layout.y)}
        style={tourStep === 1 ? styles.tourHighlight : undefined}
      >
        <ChoiceGroup
          label="Cooking skill"
          options={COOKING_SKILLS}
          value={draft.cookingSkill}
          onChange={(cookingSkill) => updateDraft((current) => ({ ...current, cookingSkill }))}
          disabled={disabled}
        />

        <ChoiceGroup
          label="Available cooking time"
          options={COOKING_TIMES}
          value={draft.cookingTimeMinutes}
          onChange={(cookingTimeMinutes) => updateDraft((current) => ({
            ...current,
            cookingTimeMinutes,
          }))}
          disabled={disabled}
        />
      </View>

      <View
        onLayout={(event) => setSavePreferencesY(event.nativeEvent.layout.y)}
        style={tourStep === 2 ? styles.tourHighlight : undefined}
      >
        <Text style={styles.disclaimer}>
          Known ingredients matching saved allergies are hidden from meal suggestions, and diet
          type and available cooking time also filter suggestions. Cooking skill is saved but does
          not filter recipes yet. Packaged masalas and mixes can contain allergens, so always
          review ingredient labels.
        </Text>

        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={save}
          style={[styles.saveButton, disabled && styles.saveButtonDisabled]}
        >
          <Text style={styles.saveButtonText}>{saving ? 'Saving…' : 'Save preferences'}</Text>
        </Pressable>
      </View>
      {footer}
    </ScrollView>
    {tourStep !== null ? (
      <QuickGuide
        step={tourStep}
        steps={PROFILE_GUIDE}
        onClose={() => setTourStep(null)}
        onPrevious={previousTour}
        onNext={advanceTour}
      />
    ) : null}
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 44,
    backgroundColor: colors.background,
  },
  hero: {
    marginBottom: 12,
    paddingVertical: 8,
  },
  themeSection: {
    marginBottom: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  themeHint: {
    marginBottom: 8,
    color: colors.muted,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  quickGuideButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGuideButtonText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: '800',
  },
  tourHighlight: {
    padding: 8,
    marginHorizontal: -8,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 14,
  },
  tourTip: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    zIndex: 20,
    maxWidth: 440,
    alignSelf: 'center',
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.background,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  tourTipHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tourTipStep: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  tourTipClose: {
    color: colors.muted,
    fontSize: 24,
    lineHeight: 24,
  },
  tourTipTitle: {
    marginTop: 4,
    color: colors.heading,
    fontSize: 17,
    fontWeight: '800',
  },
  tourTipMessage: {
    marginTop: 6,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  tourTipActions: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  tourTipPrevButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourTipPrevButtonText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  tourTipPrevButtonDisabled: {
    opacity: 0.45,
  },
  tourTipNextButton: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourTipNextButtonText: {
    color: colors.secondaryText,
    fontSize: 13,
    fontWeight: '800',
  },
  title: {
    marginTop: 6,
    color: colors.heading,
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 6,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  status: {
    marginBottom: 8,
    color: colors.textSecondary,
    fontSize: 14,
  },
  error: {
    marginBottom: 8,
    color: colors.error,
    fontSize: 14,
  },
  savedMessage: {
    marginBottom: 8,
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    marginTop: 22,
    marginBottom: 10,
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  helper: {
    marginBottom: 10,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choice: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  choiceSelected: {
    borderColor: colors.secondary,
    backgroundColor: colors.successSurface,
  },
  choiceText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  choiceTextSelected: {
    color: colors.secondary,
  },
  disabled: {
    opacity: 0.6,
  },
  input: {
    minHeight: 48,
    marginTop: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  disclaimer: {
    marginTop: 22,
    color: colors.earth,
    fontSize: 13,
    lineHeight: 19,
  },
  saveButton: {
    minHeight: 52,
    marginTop: 18,
    borderRadius: 14,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountCard: {
    marginTop: 28,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  accountTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  accountSubtitle: {
    marginTop: 14,
    marginBottom: 6,
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  accountRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountRowText: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
  },
  accountSmallButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 10,
    justifyContent: 'center',
  },
  accountSmallButtonText: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  accountPrimaryButton: {
    minHeight: 46,
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountPrimaryButtonText: {
    color: colors.secondaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  accountSecondaryButton: {
    minHeight: 46,
    marginTop: 18,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountSecondaryButtonText: {
    color: colors.secondary,
    fontSize: 15,
    fontWeight: '800',
  },
  accountDangerButton: {
    minHeight: 46,
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountDangerButtonText: {
    color: colors.error,
    fontSize: 15,
    fontWeight: '800',
  },
  saveButtonDisabled: {
    opacity: 0.65,
  },
  saveButtonText: {
    color: colors.secondaryText,
    fontSize: 16,
    fontWeight: '800',
  },
});
