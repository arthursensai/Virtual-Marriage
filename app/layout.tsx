import type { Metadata, Viewport } from 'next';
import './globals.css';
import './ui-refresh.css';

export const metadata: Metadata = {
  title: 'حفل محمد وملاك الافتراضي',
  description: 'حفل زفاف محمد وملاك الافتراضي: شخصيات مخصّصة، وضيوف يحضرون من هواتفهم ليحتفلوا معنا.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
