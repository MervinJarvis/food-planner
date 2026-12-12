import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { supabase, supabaseConfigurationError } from '../../lib/supabase';
import { useThemedStyles } from '../../context/ThemeContext';
import type { ThemeColors } from '../../theme';

const IMAGE_BUCKET = 'community-images';
const PAGE_SIZE = 20;
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const POST_FIELDS = 'id,author_id,author_username,body,dish_name,image_path,created_at';
const UNIQUE_VIOLATION = '23505';
const REPORT_REASONS = [
  'Spam or advertising',
  'Offensive or harmful',
  'Harassment or bullying',
  'Something else',
] as const;

type CommunityPost = {
  id: string;
  author_id: string;
  author_username: string;
  body: string;
  dish_name: string | null;
  image_path: string | null;
  created_at: string;
};

// Cursor (created_at) pagination: new posts or hidden posts never shift the pages.
async function fetchPosts(before: string | null): Promise<CommunityPost[]> {
  if (!supabase) {
    throw new Error(supabaseConfigurationError ?? 'Community is not configured.');
  }

  let query = supabase
    .from('community_posts')
    .select(POST_FIELDS)
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as CommunityPost[];
}

function getImageType(asset: ImagePicker.ImagePickerAsset): { mimeType: string; extension: string } {
  const types: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
  };
  const mimeTypesByExtension: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
  };
  const fileExtension = asset.fileName?.split('.').pop()?.toLowerCase();
  const mimeType = asset.mimeType?.toLowerCase() ??
    (fileExtension ? mimeTypesByExtension[fileExtension] : undefined);
  const extension = mimeType ? types[mimeType] : undefined;
  if (!mimeType || !extension) {
    throw new Error('Choose a JPEG, PNG, WebP, or HEIC image.');
  }
  return { mimeType, extension };
}

function formatPostDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

type SheetAction = { label: string; destructive?: boolean; onPress: () => void };

function ActionSheet({
  visible,
  title,
  actions,
  onClose,
}: {
  visible: boolean;
  title: string;
  actions: SheetAction[];
  onClose: () => void;
}) {
  const { styles } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable
        accessibilityLabel="Close menu"
        onPress={onClose}
        style={styles.sheetBackdrop}
      >
        <View
          onStartShouldSetResponder={() => true}
          style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
        >
          <Text style={styles.sheetTitle}>{title}</Text>
          {actions.map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              onPress={action.onPress}
              style={styles.sheetAction}
            >
              <Text
                style={[styles.sheetActionText, action.destructive && styles.sheetActionDestructive]}
              >
                {action.label}
              </Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.sheetCancel}>
            <Text style={styles.sheetCancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}

export default function CommunityScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { user, guest, prepareGuestAccountSignup } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [body, setBody] = useState('');
  const [dishName, setDishName] = useState('');
  const [selectedImage, setSelectedImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [menuPost, setMenuPost] = useState<CommunityPost | null>(null);
  const [reportingPost, setReportingPost] = useState<CommunityPost | null>(null);
  const [hiddenPostIds, setHiddenPostIds] = useState<ReadonlySet<string>>(new Set());
  const [blockedAuthorIds, setBlockedAuthorIds] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const visiblePosts = useMemo(
    () => posts.filter(
      (post) => !hiddenPostIds.has(post.id) && !blockedAuthorIds.has(post.author_id),
    ),
    [blockedAuthorIds, hiddenPostIds, posts],
  );

  useEffect(() => {
    let active = true;
    fetchPosts(null)
      .then((nextPosts) => {
        if (!active) return;
        setPosts(nextPosts);
        setHasMore(nextPosts.length === PAGE_SIZE);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setFeedError(
          loadError instanceof Error ? loadError.message : 'Community posts could not be loaded.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    setFeedError(null);
    try {
      const nextPosts = await fetchPosts(posts[posts.length - 1]?.created_at ?? null);
      setPosts((current) => {
        const known = new Set(current.map((post) => post.id));
        return [...current, ...nextPosts.filter((post) => !known.has(post.id))];
      });
      setHasMore(nextPosts.length === PAGE_SIZE);
    } catch (loadError) {
      setFeedError(
        loadError instanceof Error ? loadError.message : 'More community posts could not be loaded.',
      );
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, posts]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setFeedError(null);
    try {
      const nextPosts = await fetchPosts(null);
      setPosts(nextPosts);
      setHasMore(nextPosts.length === PAGE_SIZE);
      setNotice(null);
    } catch (loadError) {
      setFeedError(
        loadError instanceof Error ? loadError.message : 'Community posts could not be refreshed.',
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  const chooseImage = async () => {
    setActionError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
        exif: false,
      });
      if (result.canceled) return;
      const image = result.assets[0];
      if (image.fileSize && image.fileSize > MAX_IMAGE_SIZE) {
        setActionError('Choose an image smaller than 8 MB.');
        return;
      }
      getImageType(image);
      setSelectedImage(image);
    } catch (pickError) {
      setActionError(
        pickError instanceof Error ? pickError.message : 'The selected image could not be opened.',
      );
    }
  };

  const publishPost = async () => {
    if (!supabase) {
      setActionError(supabaseConfigurationError ?? 'Community is not configured.');
      return;
    }
    if (!user) {
      setActionError('Create an account to share a post.');
      return;
    }
    const trimmedBody = body.trim();
    const trimmedDishName = dishName.trim();
    if (!trimmedBody && !trimmedDishName && !selectedImage) {
      setActionError('Add a thought, dish idea, or image before posting.');
      return;
    }
    if (trimmedBody.length > 2000) {
      setActionError('Your post must be 2,000 characters or fewer.');
      return;
    }
    if (trimmedDishName.length > 120) {
      setActionError('Dish names must be 120 characters or fewer.');
      return;
    }

    setPublishing(true);
    setActionError(null);
    let imagePath: string | null = null;
    try {
      if (selectedImage) {
        const { mimeType, extension } = getImageType(selectedImage);
        if (selectedImage.fileSize !== undefined && selectedImage.fileSize > MAX_IMAGE_SIZE) {
          throw new Error('Choose an image smaller than 8 MB.');
        }
        imagePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
        const imageResponse = await fetch(selectedImage.uri);
        if (!imageResponse.ok) throw new Error('The selected image could not be prepared for upload.');
        const imageData = await imageResponse.arrayBuffer();
        const { error: uploadError } = await supabase.storage
          .from(IMAGE_BUCKET)
          .upload(imagePath, imageData, { contentType: mimeType, upsert: false });
        if (uploadError) throw uploadError;
      }

      const { data, error } = await supabase
        .from('community_posts')
        .insert({
          body: trimmedBody,
          dish_name: trimmedDishName || null,
          image_path: imagePath,
        })
        .select(POST_FIELDS)
        .single();
      if (error) throw error;

      setPosts((current) => [data as CommunityPost, ...current]);
      setBody('');
      setDishName('');
      setSelectedImage(null);
    } catch (postError) {
      if (imagePath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(IMAGE_BUCKET)
            .remove([imagePath]);
          if (cleanupError) {
            console.error('Could not remove an image after its post failed:', cleanupError.message);
          }
        } catch (cleanupError) {
          console.error(
            'Could not remove an image after its post failed:',
            cleanupError instanceof Error ? cleanupError.message : cleanupError,
          );
        }
      }
      setActionError(
        postError instanceof Error ? postError.message : 'Your post could not be published.',
      );
    } finally {
      setPublishing(false);
    }
  };

  const requireAccount = () => {
    Alert.alert(
      'Create an account',
      'Reporting, blocking and deleting posts need an account.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Create account',
          onPress: () => {
            prepareGuestAccountSignup().catch((signupError: unknown) => {
              setActionError(
                signupError instanceof Error
                  ? signupError.message
                  : 'Account sign-up could not be opened.',
              );
            });
          },
        },
      ],
    );
  };

  const openPostMenu = (post: CommunityPost) => {
    if (!user) {
      requireAccount();
      return;
    }
    setActionError(null);
    setMenuPost(post);
  };

  const reportPost = async (post: CommunityPost, reason: string) => {
    setReportingPost(null);
    if (!supabase || !user) return;
    const { error } = await supabase
      .from('post_reports')
      .insert({ post_id: post.id, reason });
    // Reporting the same post twice is fine: the person already told us.
    if (error && error.code !== UNIQUE_VIOLATION) {
      setActionError(error.message || 'Your report could not be sent.');
      return;
    }
    setHiddenPostIds((current) => new Set(current).add(post.id));
    setNotice('Thanks. We will review this post, and it is hidden from your feed.');
  };

  const confirmBlock = (post: CommunityPost) => {
    setMenuPost(null);
    Alert.alert(
      `Block ${post.author_username}?`,
      'You will no longer see their posts. You can unblock them from your Profile.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            if (!supabase || !user) return;
            const { error } = await supabase.from('user_blocks').insert({
              blocker_id: user.id,
              blocked_id: post.author_id,
              blocked_username: post.author_username,
            });
            if (error && error.code !== UNIQUE_VIOLATION) {
              setActionError(error.message || 'That account could not be blocked.');
              return;
            }
            setBlockedAuthorIds((current) => new Set(current).add(post.author_id));
            setNotice(`${post.author_username} is blocked.`);
          },
        },
      ],
    );
  };

  const confirmDelete = (post: CommunityPost) => {
    setMenuPost(null);
    Alert.alert('Delete this post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!supabase || !user) return;
          const { data, error } = await supabase
            .from('community_posts')
            .delete()
            .eq('id', post.id)
            .select('id');
          if (error || !data || data.length === 0) {
            setActionError(error?.message ?? 'The post could not be deleted.');
            return;
          }
          setHiddenPostIds((current) => new Set(current).add(post.id));
          setNotice('Post deleted.');
          if (post.image_path) {
            const { error: removeError } = await supabase.storage
              .from(IMAGE_BUCKET)
              .remove([post.image_path]);
            if (removeError) {
              console.error('Could not remove a deleted post image:', removeError.message);
            }
          }
        },
      },
    ]);
  };

  const menuActions: SheetAction[] = menuPost
    ? menuPost.author_id === user?.id
      ? [{ label: 'Delete post', destructive: true, onPress: () => confirmDelete(menuPost) }]
      : [
        {
          label: 'Report post',
          onPress: () => {
            setReportingPost(menuPost);
            setMenuPost(null);
          },
        },
        {
          label: `Block ${menuPost.author_username}`,
          destructive: true,
          onPress: () => confirmBlock(menuPost),
        },
      ]
    : [];

  const accountNotice = guest ? (
    <View style={styles.accountNotice}>
      <Text style={styles.accountNoticeText}>
        You can browse the community as a guest. Create an account to share your own posts.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          try {
            await prepareGuestAccountSignup();
          } catch (signupError) {
            setActionError(
              signupError instanceof Error ? signupError.message : 'Account sign-up could not be opened.',
            );
          }
        }}
        style={styles.accountButton}
      >
        <Text style={styles.accountButtonText}>Create account to post</Text>
      </Pressable>
    </View>
  ) : null;

  const composer = (
    <View style={styles.composer}>
      <Text style={styles.sectionTitle}>Share something tasty</Text>
      <Text style={styles.composerHint}>Post a thought, a dish idea, or a photo from your kitchen.</Text>
      {user ? (
        <Text style={styles.termsNote}>
          Keep it kind and food-related. By posting you agree that content can be reported by
          others and removed, and that accounts breaking these rules can be removed.
        </Text>
      ) : null}
      {user ? (
        <>
          <TextInput
            accessibilityLabel="Your community post"
            multiline
            maxLength={2000}
            placeholder="What are you cooking or dreaming up?"
            placeholderTextColor={colors.muted}
            value={body}
            onChangeText={setBody}
            style={[styles.input, styles.bodyInput]}
            textAlignVertical="top"
          />
          <TextInput
            accessibilityLabel="Dish idea name"
            maxLength={120}
            placeholder="Dish idea (optional)"
            placeholderTextColor={colors.muted}
            value={dishName}
            onChangeText={setDishName}
            style={styles.input}
          />
          {selectedImage ? (
            <View style={styles.selectedImageWrap}>
              <Image source={{ uri: selectedImage.uri }} style={styles.selectedImage} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove selected image"
                onPress={() => setSelectedImage(null)}
                style={styles.removeImageButton}
              >
                <Text style={styles.removeImageText}>Remove image</Text>
              </Pressable>
            </View>
          ) : null}
          {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
          <View style={styles.composerActions}>
            <Pressable
              accessibilityRole="button"
              disabled={publishing}
              onPress={chooseImage}
              style={[styles.photoButton, publishing && styles.disabledButton]}
            >
              <Text style={styles.photoButtonText}>{selectedImage ? 'Change photo' : 'Add photo'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={publishing}
              onPress={publishPost}
              style={[styles.publishButton, publishing && styles.disabledButton]}
            >
              <Text style={styles.publishButtonText}>{publishing ? 'Posting…' : 'Share post'}</Text>
            </Pressable>
          </View>
        </>
      ) : (
        accountNotice
      )}
    </View>
  );

  const renderPost = ({ item }: { item: CommunityPost }) => {
    const imageUrl = item.image_path && supabase
      ? supabase.storage.from(IMAGE_BUCKET).getPublicUrl(item.image_path).data.publicUrl
      : null;

    return (
      <View style={styles.postCard}>
        <View style={styles.postHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{item.author_username.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.authorInfo}>
            <Text style={styles.authorName}>{item.author_username}</Text>
            <Text style={styles.postDate}>{formatPostDate(item.created_at)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Options for ${item.author_username}'s post`}
            hitSlop={10}
            onPress={() => openPostMenu(item)}
            style={styles.menuButton}
          >
            <Text style={styles.menuButtonText}>⋯</Text>
          </Pressable>
        </View>
        {item.dish_name ? <Text style={styles.dishName}>{item.dish_name}</Text> : null}
        {item.body ? <Text style={styles.postBody}>{item.body}</Text> : null}
        {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.postImage} /> : null}
      </View>
    );
  };

  return (
    <>
    <FlatList
      data={visiblePosts}
      keyExtractor={(item) => item.id}
      renderItem={renderPost}
      contentContainerStyle={styles.content}
      ListHeaderComponent={(
        <>
          <View style={styles.hero}>
            <Text style={styles.eyebrow}>FOOD IS BETTER SHARED</Text>
            <Text style={styles.title}>Community</Text>
            <Text style={styles.subtitle}>Swap kitchen stories, photos, and your next great dish idea.</Text>
          </View>
          {composer}
          {notice ? (
            <Pressable accessibilityRole="button" onPress={() => setNotice(null)} style={styles.noticeCard}>
              <Text style={styles.noticeText}>{notice}</Text>
            </Pressable>
          ) : null}
          {feedError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{feedError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setLoading(true);
                  setFeedError(null);
                  setReloadKey((key) => key + 1);
                }}
              >
                <Text style={styles.retryText}>Try loading again</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.feedTitle}>Recent posts</Text>
        </>
      )}
      ListEmptyComponent={loading ? (
        <View style={styles.emptyState}>
          <ActivityIndicator color={colors.secondary} />
          <Text style={styles.emptyText}>Loading community posts…</Text>
        </View>
      ) : feedError ? undefined : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>A fresh plate</Text>
          <Text style={styles.emptyText}>No posts yet. Share the first kitchen story or dish idea.</Text>
        </View>
      )}
      ListFooterComponent={loadingMore ? (
        <ActivityIndicator style={styles.footerLoader} color={colors.secondary} />
      ) : hasMore ? (
        <Pressable accessibilityRole="button" onPress={loadMore} style={styles.loadMoreButton}>
          <Text style={styles.loadMoreText}>Load older posts</Text>
        </Pressable>
      ) : undefined}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.secondary} />}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={6}
      windowSize={7}
    />
    <ActionSheet
      visible={menuPost !== null}
      title="Post options"
      actions={menuActions}
      onClose={() => setMenuPost(null)}
    />
    <ActionSheet
      visible={reportingPost !== null}
      title="Why are you reporting this post?"
      actions={REPORT_REASONS.map((reason) => ({
        label: reason,
        onPress: () => {
          if (reportingPost) void reportPost(reportingPost, reason);
        },
      }))}
      onClose={() => setReportingPost(null)}
    />
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 36,
    backgroundColor: colors.background,
    flexGrow: 1,
  },
  hero: {
    paddingTop: 16,
    paddingBottom: 18,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 8,
    color: colors.heading,
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
  },
  composer: {
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  sectionTitle: {
    color: colors.secondary,
    fontSize: 18,
    fontWeight: '800',
  },
  composerHint: {
    marginTop: 4,
    marginBottom: 14,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    minHeight: 48,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
  },
  bodyInput: {
    minHeight: 100,
  },
  selectedImageWrap: {
    marginBottom: 12,
  },
  selectedImage: {
    width: '100%',
    height: 190,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },
  removeImageButton: {
    alignSelf: 'flex-end',
    paddingVertical: 8,
  },
  removeImageText: {
    color: colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
  composerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  photoButton: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoButtonText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  publishButton: {
    minHeight: 46,
    flex: 1,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  publishButtonText: {
    color: colors.secondaryText,
    fontSize: 15,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.55,
  },
  accountNotice: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.successSurface,
  },
  accountNoticeText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  accountButton: {
    minHeight: 42,
    marginTop: 10,
    borderRadius: 10,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountButtonText: {
    color: colors.secondaryText,
    fontWeight: '800',
  },
  errorText: {
    marginTop: 8,
    color: colors.error,
    fontSize: 14,
    lineHeight: 20,
  },
  errorCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.errorSurface,
  },
  retryText: {
    marginTop: 8,
    color: colors.secondary,
    fontWeight: '800',
  },
  feedTitle: {
    marginTop: 22,
    marginBottom: 12,
    color: colors.secondary,
    fontSize: 19,
    fontWeight: '800',
  },
  postCard: {
    marginBottom: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuButton: {
    marginLeft: 'auto',
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonText: {
    color: colors.textSecondary,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 26,
  },
  termsNote: {
    marginBottom: 12,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  noticeCard: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.successSurface,
  },
  noticeText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(61, 43, 31, 0.45)',
  },
  sheet: {
    padding: 16,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: colors.surface,
  },
  sheetTitle: {
    marginBottom: 8,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  sheetAction: {
    minHeight: 52,
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.surfaceRaised,
  },
  sheetActionText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  sheetActionDestructive: {
    color: colors.error,
  },
  sheetCancel: {
    minHeight: 50,
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancelText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.successSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.secondary,
    fontSize: 16,
    fontWeight: '800',
  },
  authorInfo: {
    marginLeft: 10,
  },
  authorName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  postDate: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 12,
  },
  dishName: {
    marginTop: 12,
    color: colors.heading,
    fontSize: 18,
    fontWeight: '800',
  },
  postBody: {
    marginTop: 10,
    color: colors.text,
    fontSize: 15,
    lineHeight: 23,
  },
  postImage: {
    width: '100%',
    height: 230,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: colors.surfaceRaised,
  },
  emptyState: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  emptyTitle: {
    color: colors.heading,
    fontSize: 17,
    fontWeight: '800',
  },
  emptyText: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  footerLoader: {
    paddingVertical: 18,
  },
  loadMoreButton: {
    minHeight: 46,
    marginVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.successSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    color: colors.secondary,
    fontWeight: '800',
  },
});
