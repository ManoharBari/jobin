'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Navbar } from '../../components/Navbar';
import { API_BASE, useAuth } from '../../lib/auth-context';

export default function SignupPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Sign up failed');
        return;
      }
      if (data.accessToken) {
        setSession(data.user, data.accessToken, data.refreshToken);
        router.push('/');
      } else {
        setNotice('Account created. Please check your email to confirm, then log in.');
      }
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
          <h1 className="text-2xl font-extrabold">Create your Jobin. account</h1>
          <p className="mt-1 text-sm text-[#6b7280]">
            Save verification reports, re-run checks, and manage your history.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="signup-email" className="block text-sm font-semibold">
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#eceef5] px-4 py-2.5 text-sm outline-none focus:border-[#5e4bff]"
              />
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-sm font-semibold">
                Password (min 8 characters)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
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
            {notice && (
              <p role="status" className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[#5e4bff] py-2.5 text-sm font-semibold text-white hover:bg-[#4c38f5] disabled:opacity-60"
            >
              {loading ? 'Creating account...' : 'Sign up'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#6b7280]">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-[#5e4bff] hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
