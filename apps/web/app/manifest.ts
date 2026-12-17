import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'HAMZZA LAW — مكتب النيل للمحاماة',
    short_name: 'HAMZZA LAW',
    description: 'إدارة القضايا والجلسات والمواعيد والمستندات في مكان واحد.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#F7F4EC',
    theme_color: '#0B1F3A',
    dir: 'rtl',
    lang: 'ar',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [
      { name: 'الأجندة', short_name: 'الأجندة', url: '/calendar' },
      { name: 'القضايا', short_name: 'القضايا', url: '/cases' },
    ],
  };
}
