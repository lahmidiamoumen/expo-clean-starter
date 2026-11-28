const mode = process.env.EXPO_PUBLIC_BACKEND;
if (mode !== 'supabase') throw new Error('Release builds require EXPO_PUBLIC_BACKEND=supabase.');
const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
let publicKey = /^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key);
if (!publicKey && key.split('.').length === 3) {
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
    publicKey = payload.role === 'anon';
  } catch {
    publicKey = false;
  }
}
if (url.protocol !== 'https:' || !publicKey) {
  throw new Error('Release builds require an HTTPS backend URL and public client key.');
}
