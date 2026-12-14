import { APP_NAME } from '@testlens/shared';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
      <p className="mt-2 text-sm text-neutral-500">AI Panel ready.</p>
    </main>
  );
}
