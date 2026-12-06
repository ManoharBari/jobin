'use client';

import Link from 'next/link';
import { useAuth } from '../lib/auth-context';

export function Navbar() {
  const { user, logout } = useAuth();

  return (
    <header className="border-b border-[#eceef5] bg-white">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6"
      >
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5e4bff] rounded-lg">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5e4bff] text-sm font-bold text-white">
              J
            </span>
            <span className="text-lg font-bold tracking-tight text-[#0f0b3b]">Jobin.</span>
          </Link>

          <div className="flex items-center gap-4 text-sm font-medium text-[#6b7280]">
            <Link href="/" className="hover:text-[#0f0b3b]">
              Verify
            </Link>
            <Link href="/history" className="hover:text-[#0f0b3b]">
              History
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden rounded-full bg-[#eef0ff] px-3 py-1 font-medium text-[#5e4bff] sm:inline-block">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-full border border-[#eceef5] px-4 py-1.5 text-sm font-medium text-[#4b5563] hover:bg-gray-50"
              >
                Log out
              </button>
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full border border-[#eceef5] bg-white px-4 py-1.5 text-sm font-medium text-[#0f0b3b] hover:bg-gray-50"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#5e4bff] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#4c38f5]"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
