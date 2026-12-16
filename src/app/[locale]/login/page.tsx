import { normalizeLocale } from '~/lib/seo/metadata';
import { AuthForm } from '~/components/open-prompts/SignInDialog';

function safeCallbackUrl(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value;
  try {
    const requested = new URL(value);
    const configuredOrigin = new URL(process.env.NEXTAUTH_URL || 'http://localhost:3000').origin;
    return requested.origin === configuredOrigin ? requested.toString() : fallback;
  } catch {
    return fallback;
  }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ callbackUrl?: string; error?: string; mode?: string }>;
}) {
  const { locale: raw } = await params;
  const locale = normalizeLocale(raw);
  const query = await searchParams;
  const fallback = locale === 'en' ? '/' : `/${locale}`;
  const callbackUrl = safeCallbackUrl(query.callbackUrl, fallback);
  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--bg)] p-4">
      <AuthForm signup={query.mode === 'signup'} callbackUrl={callbackUrl} fallback={fallback} authError={!!query.error} />
    </main>
  );
}
