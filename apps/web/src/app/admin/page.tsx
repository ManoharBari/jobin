'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '../../components/AdminShell';
import { API_BASE, useAuth } from '../../lib/auth-context';

interface AdminStats {
  totalSubmissions: number;
  pendingReports: number;
  riskDistribution: { low: number; medium: number; high: number };
  detectionsOverTime: Array<{ date: string; count: number }>;
  topScamSignals: Array<{ name: string; count: number }>;
  topFlaggedEntities: Array<{ entity: string; count: number }>;
}

export default function AdminDashboardPage() {
  const { accessToken, user } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);

  useEffect(() => {
    if (!accessToken || user?.role !== 'admin') return;
    fetch(`${API_BASE}/admin/stats`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStats(d))
      .catch(() => {});
  }, [accessToken, user]);

  const maxDaily = Math.max(1, ...(stats?.detectionsOverTime.map((d) => d.count) ?? [1]));

  return (
    <AdminShell>
      <h1 className="text-2xl font-extrabold">Monitoring & Risk Overview</h1>

      {!stats ? (
        <div className="mt-6 rounded-2xl border border-[#eceef5] bg-white p-8 text-sm text-[#6b7280]">
          Loading dashboard metrics...
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Total Submissions', stats.totalSubmissions, 'bg-[#eef0ff] text-[#5e4bff]'],
              ['Pending Reports', stats.pendingReports, 'bg-amber-50 text-amber-800'],
              ['High Risk Flagged', stats.riskDistribution.high, 'bg-rose-50 text-rose-700'],
              ['Low Risk Verified', stats.riskDistribution.low, 'bg-emerald-50 text-emerald-700'],
            ].map(([label, value, cls]) => (
              <div key={String(label)} className="rounded-2xl border border-[#eceef5] bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase text-[#6b7280]">{label}</div>
                <div className={`mt-2 inline-block rounded-full px-3 py-1 text-2xl font-extrabold ${cls}`}>
                  {value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold">Submissions Over Last 14 Days</h2>
              <div className="mt-4 flex h-40 items-end gap-2">
                {stats.detectionsOverTime.length === 0 ? (
                  <p className="text-sm text-[#6b7280]">No recent submissions.</p>
                ) : (
                  stats.detectionsOverTime.map((d) => (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        title={`${d.date}: ${d.count}`}
                        className="w-full rounded-t-md bg-[#5e4bff]"
                        style={{ height: `${Math.max(8, (d.count / maxDaily) * 120)}px` }}
                      />
                      <span className="text-[10px] text-[#6b7280]">{d.date.slice(5)}</span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold">Risk Distribution</h2>
              <div className="mt-4 space-y-3">
                {(['low', 'medium', 'high'] as const).map((lvl) => {
                  const count = stats.riskDistribution[lvl];
                  const total =
                    stats.riskDistribution.low +
                      stats.riskDistribution.medium +
                      stats.riskDistribution.high || 1;
                  const pct = Math.round((count / total) * 100);
                  const bar =
                    lvl === 'high' ? 'bg-rose-500' : lvl === 'medium' ? 'bg-amber-500' : 'bg-emerald-500';
                  return (
                    <div key={lvl}>
                      <div className="flex justify-between text-xs font-semibold uppercase">
                        <span>{lvl} risk</span>
                        <span>
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
                        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold">Top Triggered Scam Signals</h2>
              <ul className="mt-3 divide-y divide-[#eceef5] text-sm">
                {stats.topScamSignals.map((s) => (
                  <li key={s.name} className="flex justify-between py-2">
                    <span className="font-medium">{s.name}</span>
                    <span className="font-bold text-[#5e4bff]">{s.count}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold">Top Flagged Companies / Domains</h2>
              <ul className="mt-3 divide-y divide-[#eceef5] text-sm">
                {stats.topFlaggedEntities.map((e) => (
                  <li key={e.entity} className="flex justify-between py-2">
                    <span className="font-medium">{e.entity}</span>
                    <span className="font-bold text-rose-600">{e.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
