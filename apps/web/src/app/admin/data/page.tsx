'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '../../../components/AdminShell';
import { API_BASE, useAuth } from '../../../lib/auth-context';

interface ListEntryRow {
  id: string;
  listType: 'blacklist' | 'whitelist';
  entityType: 'email' | 'domain' | 'phone' | 'company';
  value: string;
  reason: string | null;
  active: boolean;
}

interface RuleSetRow {
  id: string;
  kind: 'content_rules' | 'scoring_config';
  version: string;
  isActive: boolean;
  createdAt: string;
}

export default function AdminDataPage() {
  const { accessToken, user } = useAuth();
  const [entries, setEntries] = useState<ListEntryRow[]>([]);
  const [rules, setRules] = useState<RuleSetRow[]>([]);

  const [listType, setListType] = useState<'blacklist' | 'whitelist'>('blacklist');
  const [entityType, setEntityType] = useState<'email' | 'domain' | 'phone' | 'company'>('domain');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    if (!accessToken || user?.role !== 'admin') return;
    const [lRes, rRes] = await Promise.all([
      fetch(`${API_BASE}/admin/lists`, { headers: { Authorization: `Bearer ${accessToken}` } }),
      fetch(`${API_BASE}/admin/rules`, { headers: { Authorization: `Bearer ${accessToken}` } }),
    ]);
    if (lRes.ok) setEntries(await lRes.json());
    if (rRes.ok) setRules(await rRes.json());
  }, [accessToken, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    const res = await fetch(`${API_BASE}/admin/lists`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ listType, entityType, value, reason: reason || null, active: true }),
    });
    if (res.ok) {
      setValue('');
      setReason('');
      void load();
    }
  }

  async function deleteEntry(id: string) {
    if (!accessToken) return;
    await fetch(`${API_BASE}/admin/lists/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    void load();
  }

  async function activateRule(id: string) {
    if (!accessToken) return;
    await fetch(`${API_BASE}/admin/rules/${id}/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    void load();
  }

  return (
    <AdminShell>
      <h1 className="text-2xl font-extrabold">Blacklist / Whitelist & Rule Versions</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">Add List Entry</h2>
          <form onSubmit={addEntry} className="mt-4 grid gap-3 sm:grid-cols-2">
            <select
              value={listType}
              onChange={(e) => setListType(e.target.value as 'blacklist' | 'whitelist')}
              className="rounded-xl border border-[#eceef5] px-3 py-2 text-sm"
            >
              <option value="blacklist">Blacklist</option>
              <option value="whitelist">Whitelist</option>
            </select>
            <select
              value={entityType}
              onChange={(e) =>
                setEntityType(e.target.value as 'email' | 'domain' | 'phone' | 'company')
              }
              className="rounded-xl border border-[#eceef5] px-3 py-2 text-sm"
            >
              <option value="domain">Domain</option>
              <option value="email">Email</option>
              <option value="phone">Phone</option>
              <option value="company">Company</option>
            </select>
            <input
              required
              placeholder="Value (e.g. scammer.com)"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="rounded-xl border border-[#eceef5] px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              placeholder="Reason (optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="rounded-xl border border-[#eceef5] px-3 py-2 text-sm sm:col-span-2"
            />
            <button
              type="submit"
              className="rounded-full bg-[#5e4bff] px-5 py-2 text-sm font-semibold text-white sm:col-span-2"
            >
              Save Entry
            </button>
          </form>

          <ul className="mt-6 divide-y divide-[#eceef5] text-sm">
            {entries.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-2.5">
                <div>
                  <span className="mr-2 rounded bg-[#f3f4f8] px-2 py-0.5 text-xs font-bold uppercase">
                    {item.listType} · {item.entityType}
                  </span>
                  <span className="font-semibold">{item.value}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteEntry(item.id)}
                  className="text-xs font-semibold text-rose-600 hover:underline"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">Versioned RuleSets & Scoring Configs</h2>
          <p className="mt-1 text-xs text-[#6b7280]">
            Old RiskResults preserve their original scoringVersion; activating a version applies to
            new verifications only.
          </p>
          <ul className="mt-4 divide-y divide-[#eceef5] text-sm">
            {rules.length === 0 ? (
              <li className="py-4 text-[#6b7280]">
                Using built-in v1.0.0 rule & scoring configs. Create custom versions via{' '}
                <code>POST /api/admin/rules</code>.
              </li>
            ) : (
              rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between py-3">
                  <div>
                    <div className="font-semibold">
                      {r.kind} · v{r.version}
                    </div>
                    <div className="text-xs text-[#6b7280]">
                      {new Date(r.createdAt).toLocaleString()}
                    </div>
                  </div>
                  {r.isActive ? (
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void activateRule(r.id)}
                      className="rounded-full border border-[#eceef5] px-3 py-1 text-xs font-semibold text-[#5e4bff]"
                    >
                      Activate / Rollback
                    </button>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </AdminShell>
  );
}
