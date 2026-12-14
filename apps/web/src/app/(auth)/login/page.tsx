import { sanitizeNextPath } from '@/lib/auth/redirect';
import { LoginForm } from './LoginForm';

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
    client?: string;
    challenge?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next);
  const isDesktopClient = params.client === 'desktop';
  const desktopChallenge = typeof params.challenge === 'string' ? params.challenge : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-4">
      <LoginForm
        nextPath={nextPath}
        isDesktopClient={isDesktopClient}
        desktopChallenge={desktopChallenge}
      />
    </main>
  );
}
