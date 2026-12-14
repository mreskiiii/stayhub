import type { Metadata } from 'next';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/playfair-display/latin-500.css';
import '@fontsource/playfair-display/latin-600.css';
import '@fontsource/playfair-display/latin-500-italic.css';
import './globals.css';
import { ShellLayout } from '@/components/shell';
export const metadata: Metadata = {
  title: { default: 'StayHub · Exceptional stays in Indonesia', template: '%s · StayHub' },
  description:
    'Discover and reserve boutique hotels, coastal retreats and heritage residences across Indonesia.',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ShellLayout>{children}</ShellLayout>
      </body>
    </html>
  );
}
