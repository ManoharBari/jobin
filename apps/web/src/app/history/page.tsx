'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Navbar } from '../../components/Navbar';
import { API_BASE, useAuth } from '../../lib/auth-context';

interface HistoryItem {
  id: string;
  inputType: 'url' | 'text' | 'file';
  status: string;
  createdAt: string;
  jobTitle: string | null;
  company: string | null;
  riskScore: number | null;
  riskLevel: 'low' | 'medium' | 'high' | null;
}

export default function HistoryPage() {
  const router = useRouter();
  const { user, accessToken, ready, logout } = useAuth();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!ready) return;
    if (!accessToken) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/submissions`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        setError('Unable to load your verification history.');
        setLoading(false);
        return;
      }
      setItems(await res.json());
    } catch {
      setError('Failed to connect to the API.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, ready]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleDeleteSubmission(id: string) {
    if (!accessToken) return;
    const res = await fetch(`${API_BASE}/submissions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  }

  async function handleDeleteAccount() {
    if (!accessToken) return;
    const confirmed = window.confirm(
      'Are you sure you want to permanently delete your account and all saved verification history?',
    );
    if (!confirmed) return;

    const res = await fetch(`${API_BASE}/auth/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      await logout();
      router.push('/');
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#0f0b3b]">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">Verification History</h1>
            <p className="mt-1 text-sm text-[#6b7280]">
              Review past job checks, open full evidence reports, or remove records.
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void handleDeleteAccount()}
              className="rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Delete account & data
            </button>
          )}
        </div>

        {!ready || loading ? (
          <div className="mt-8 rounded-2xl border border-[#eceef5] bg-white p-10 text-center text-sm text-[#6b7280]">
            Loading history...
          </div>
        ) : !user ? (
          <div className="mt-8 rounded-2xl border border-[#eceef5] bg-white p-10 text-center">
            <h2 className="text-lg font-bold">Sign in to view saved history</h2>
            <p className="mt-1 text-sm text-[#6b7280]">
              Guest checks are available via their direct link, while logged-in accounts keep full
              history.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/login"
                className="rounded-full bg-[#5e4bff] px-5 py-2 text-sm font-semibold text-white"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full border border-[#eceef5] px-5 py-2 text-sm font-semibold"
              >
                Sign up
              </Link>
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#eceef5] bg-white p-10 text-center">
            <h2 className="text-lg font-bold">No verifications yet</h2>
            <p className="mt-1 text-sm text-[#6b7280]">
              Submit a job URL, text, or document to see your first report here.
            </p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-full bg-[#5e4bff] px-5 py-2 text-sm font-semibold text-white"
            >
              Verify a job
            </Link>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto rounded-2xl border border-[#eceef5] bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#eceef5] bg-[#f8f9fc] text-xs font-semibold uppercase text-[#6b7280]">
                <tr>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Job / Company</th>
                  <th className="px-5 py-3.5">Input</th>
                  <th className="px-5 py-3.5">Risk Level</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceef5]">
                {items.map((item) => {
                  const badge =
                    item.riskLevel === 'high'
                      ? 'bg-rose-100 text-rose-800'
                      : item.riskLevel === 'medium'
                        ? 'bg-amber-100 text-amber-800'
                        : item.riskLevel === 'low'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-100 text-gray-600';
                  return (
                    <tr key={item.id} className="hover:bg-[#fafbff]">
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-[#6b7280]">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-semibold">{item.jobTitle || 'Untitled posting'}</div>
                        <div className="text-xs text-[#6b7280]">
                          {item.company || 'Company not detected'}
                        </div>
                      </td>
                      <td className="px-5 py-4 uppercase text-xs font-semibold text-[#6b7280]">
                        {item.inputType}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${badge}`}>
                          {item.riskLevel ? `${item.riskLevel} (${item.riskScore})` : item.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right space-x-3">
                        <Link
                          href={`/submissions/${item.id}`}
                          className="font-semibold text-[#5e4bff] hover:underline"
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubmission(item.id)}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
