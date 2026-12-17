import type { Metadata, Viewport } from 'next';
import './globals.css';
import { apiSafe } from '@/lib/api';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'HAMZZA LAW — نظام إدارة مكتب المحاماة',
  description: 'كل قضية في مكانها، وكل موعد تحت السيطرة.',
  manifest: '/manifest.webmanifest',
  applicationName: 'HAMZZA LAW',
  appleWebApp: { capable: true, title: 'HAMZZA LAW', statusBarStyle: 'black-translucent' },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#0B1F3A',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // the saved theme is painted on the server so there is no light flash before the switch
  const me = await apiSafe<{ themePreference?: string }>('/auth/me');
  const theme = me?.themePreference === 'dark' ? 'dark' : 'light';
  return (
    <html lang="ar" dir="rtl" data-theme={theme}>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
