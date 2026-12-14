'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
      <div aria-live="polite" aria-atomic="true">
        <Toaster richColors position="bottom-right" />
      </div>
    </NextThemesProvider>
  );
}
