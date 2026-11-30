import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_IDENTIFIER_LENGTH = 100;
const MAX_PASSWORD_LENGTH = 256;
const ATTEMPT_WINDOW = '15 minutes';
const MAX_ATTEMPTS_PER_IDENTIFIER = 8;
const MAX_ATTEMPTS_PER_IP = 40;

function jsonResponse(body: Record<string, string>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeIdentifier(value: string): string {
  const trimmed = value.trim();
  const compactPhone = trimmed.replace(/[\s().-]/g, '');
  if (/^\+?\d+$/.test(compactPhone)) return compactPhone;
  return trimmed.toLowerCase();
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid sign-in request.' }, 400);
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    !('identifier' in body) ||
    typeof body.identifier !== 'string' ||
    !('password' in body) ||
    typeof body.password !== 'string' ||
    !body.identifier.trim() ||
    !body.password
  ) {
    return jsonResponse({ error: 'Enter your username or phone number and password.' }, 400);
  }
  if (body.identifier.length > MAX_IDENTIFIER_LENGTH || body.password.length > MAX_PASSWORD_LENGTH) {
    return jsonResponse({ error: 'Invalid username or password.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ??
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!supabaseUrl || !serviceRoleKey || !publicKey) {
    console.error('Username login is missing Supabase server configuration.');
    return jsonResponse({ error: 'Sign-in is temporarily unavailable.' }, 500);
  }

  const identifier = normalizeIdentifier(body.identifier);
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Rate limit per identifier and per client IP. Supabase Auth's own limits see
  // this function's server IP, not the real client, so they cannot do this job.
  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    request.headers.get('cf-connecting-ip') ?? 'unknown';
  const identifierKey = `id:${await sha256(identifier)}`;
  const ipKey = `ip:${await sha256(clientIp)}`;
  const [identifierResult, ipResult] = await Promise.all([
    adminClient.rpc('register_login_attempt', {
      p_key: identifierKey,
      p_max: MAX_ATTEMPTS_PER_IDENTIFIER,
      p_window: ATTEMPT_WINDOW,
    }),
    adminClient.rpc('register_login_attempt', {
      p_key: ipKey,
      p_max: MAX_ATTEMPTS_PER_IP,
      p_window: ATTEMPT_WINDOW,
    }),
  ]);
  if (identifierResult.error || ipResult.error) {
    console.error(
      'Could not check login attempts:',
      identifierResult.error?.message ?? ipResult.error?.message,
    );
    return jsonResponse({ error: 'Sign-in is temporarily unavailable.' }, 500);
  }
  if (identifierResult.data === false || ipResult.data === false) {
    return jsonResponse({ error: 'Too many attempts. Please try again in a few minutes.' }, 429);
  }

  // profiles.email is a synced copy of the auth email, so no admin API call is needed.
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('email')
    .eq('username', identifier)
    .maybeSingle();

  if (profileError) {
    console.error('Could not resolve a username for sign-in:', profileError.message);
    return jsonResponse({ error: 'Sign-in is temporarily unavailable.' }, 500);
  }
  if (!profile?.email) {
    return jsonResponse({ error: 'Invalid username or password.' }, 401);
  }

  const authClient = createClient(supabaseUrl, publicKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
    email: profile.email,
    password: body.password,
  });
  if (authError || !authData.session) {
    // GoTrue verifies the password before reporting an unconfirmed email, so this
    // only reaches someone who knows the password. Verify this on your project.
    if (authError?.code === 'email_not_confirmed') {
      return jsonResponse({ error: 'Confirm your email address, then sign in.' }, 403);
    }
    return jsonResponse({ error: 'Invalid username or password.' }, 401);
  }

  await adminClient.rpc('clear_login_attempts', { p_key: identifierKey });

  return new Response(JSON.stringify({
    access_token: authData.session.access_token,
    refresh_token: authData.session.refresh_token,
  }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});