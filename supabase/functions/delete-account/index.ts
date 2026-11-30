import { createClient } from 'npm:@supabase/supabase-js@2';

// Deletes the calling user's community images and then their auth account.
// Database rows (profile, pantry, posts, blocks, reports) are removed by
// ON DELETE CASCADE. Required by Apple App Store guideline 5.1.1(v).
//
// supabase/config.toml:
//   [functions.delete-account]
//   verify_jwt = false   # the token is verified below with auth.getUser()

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const IMAGE_BUCKET = 'community-images';

function jsonResponse(body: Record<string, string>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('delete-account is missing Supabase server configuration.');
    return jsonResponse({ error: 'Account deletion is temporarily unavailable.' }, 500);
  }
  if (!token) return jsonResponse({ error: 'Sign in to delete your account.' }, 401);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await adminClient.auth.getUser(token);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Sign in again to delete your account.' }, 401);
  }
  const userId = userData.user.id;

  // Remove uploaded images (storage objects are not covered by cascades).
  for (;;) {
    const { data: files, error: listError } = await adminClient.storage
      .from(IMAGE_BUCKET)
      .list(userId, { limit: 100 });
    if (listError) {
      console.error('Could not list images for deletion:', listError.message);
      return jsonResponse({ error: 'Could not delete your account. Please try again.' }, 500);
    }
    if (!files || files.length === 0) break;
    const { error: removeError } = await adminClient.storage
      .from(IMAGE_BUCKET)
      .remove(files.map((file) => `${userId}/${file.name}`));
    if (removeError) {
      console.error('Could not remove images for deletion:', removeError.message);
      return jsonResponse({ error: 'Could not delete your account. Please try again.' }, 500);
    }
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error('Could not delete the auth user:', deleteError.message);
    return jsonResponse({ error: 'Could not delete your account. Please try again.' }, 500);
  }

  return jsonResponse({ ok: 'deleted' }, 200);
});