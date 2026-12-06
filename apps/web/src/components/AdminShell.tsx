'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Navbar } from './Navbar';
import { useAuth } from '../lib/auth-context';

const ADMIN_TABS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/reports', label: 'Moderation Queue' },
  { href: '/admin/data', label: 'Lists & Rules' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/health', label: 'Provider Health & Audit' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, ready } = useAuth();

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#0f0b3b]">
      <Navbar />

      <div className="border-b border-[#eceef5] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:px-6">
          <span className="mr-3 rounded-full bg-[#eef0ff] px-3 py-1 text-xs font-bold uppercase text-[#5e4bff]">
            Admin
          </span>
          {ADMIN_TABS.map((tab) => {
            const active =
              tab.href === '/admin' ? pathname === '/admin' : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#5e4bff] text-white'
                    : 'text-[#6b7280] hover:bg-[#f3f4f8] hover:text-[#0f0b3b]'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {!ready ? (
          <div className="rounded-2xl border border-[#eceef5] bg-white p-10 text-center text-sm text-[#6b7280]">
            Checking permissions...
          </div>
        ) : !user || user.role !== 'admin' ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
            <h1 className="text-xl font-bold text-rose-800">Admin access required</h1>
            <p className="mt-1 text-sm text-rose-700">
              You must be signed in with an administrator account to access moderation and system
              controls.
            </p>
            <Link
              href="/login"
              className="mt-4 inline-block rounded-full bg-[#5e4bff] px-5 py-2 text-sm font-semibold text-white"
            >
              Log in
            </Link>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
