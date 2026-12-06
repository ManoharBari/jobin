'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Navbar } from '../../components/Navbar';
import { API_BASE, useAuth } from '../../lib/auth-context';

export default function LoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Invalid email or password');
        return;
      }
      setSession(data.user, data.accessToken, data.refreshToken);
      router.push('/history');
    } catch {
      setError('Could not connect to authentication service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#0f0b3b]">
      <Navbar />
      <main className="mx-auto max-w-md px-4 py-14">
        <div className="rounded-2xl border border-[#eceef5] bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-extrabold">Log in to Jobin.</h1>
          <p className="mt-1 text-sm text-[#6b7280]">
            Access your saved verification history and higher submission limits.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-semibold">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#eceef5] px-4 py-2.5 text-sm outline-none focus:border-[#5e4bff]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-semibold">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#eceef5] px-4 py-2.5 text-sm outline-none focus:border-[#5e4bff]"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[#5e4bff] py-2.5 text-sm font-semibold text-white hover:bg-[#4c38f5] disabled:opacity-60"
            >
              {loading ? 'Logging in...' : 'Log in'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#6b7280]">
            Need an account?{' '}
            <Link href="/signup" className="font-semibold text-[#5e4bff] hover:underline">
              Sign up
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
