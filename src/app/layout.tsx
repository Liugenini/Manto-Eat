import type { Metadata } from 'next';
import '@fontsource/unifont/400.css';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/chiron-goround-tc';
import './globals.css';
export const metadata:Metadata={title:'Manto Eat · 馒头恰饭',description:'告诉我们你的预算和饮食目标，把一周的饭安排好。'};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="zh-CN"><body>{children}</body></html>;}
