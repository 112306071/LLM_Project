import type { Metadata } from 'next';
import { APP_SUBTITLE, APP_TITLE } from '@/lib/constants';
import './globals.css';

export const metadata: Metadata = {
  title: `《${APP_TITLE}》${APP_SUBTITLE}`,
  description: '由 AI 生成命案、審問 AI 嫌疑人的推理遊戲',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="zh-Hant" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
