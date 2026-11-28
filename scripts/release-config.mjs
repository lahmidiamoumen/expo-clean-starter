const mode = process.env.EXPO_PUBLIC_BACKEND;
if (mode !== 'supabase') throw new Error('Release builds require EXPO_PUBLIC_BACKEND=supabase.');
const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
if (url.protocol !== 'https:' || !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Release builds require an HTTPS backend URL and public client key.');
}
