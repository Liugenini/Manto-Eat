import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata={title:'一周好饭 · Meal Budget Planner',description:'告诉我们你的预算和饮食目标，把一周的饭安排好。'};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="zh-CN"><body>{children}</body></html>;}
