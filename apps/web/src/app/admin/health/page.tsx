'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '../../../components/AdminShell';
import { API_BASE, useAuth } from '../../../lib/auth-context';

interface ProviderHealthRow {
  name: string;
  source: string;
  totalRuns: number;
  incompleteRate: number;
  avgLatencyMs: number;
}

interface AuditLogRow {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
}

export default function AdminHealthPage() {
  const { accessToken, user } = useAuth();
  const [health, setHealth] = useState<ProviderHealthRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);

  useEffect(() => {
    if (!accessToken || user?.role !== 'admin') return;
    Promise.all([
      fetch(`${API_BASE}/admin/provider-health`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_BASE}/admin/audit-logs`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([h, l]) => {
        setHealth(h);
        setLogs(l);
      })
      .catch(() => {});
  }, [accessToken, user]);

  return (
    <AdminShell>
      <div className="space-y-8">
        <section>
          <h1 className="text-2xl font-extrabold">External Provider Health</h1>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eceef5] bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#eceef5] bg-[#f8f9fc] text-xs font-semibold uppercase text-[#6b7280]">
                <tr>
                  <th className="px-5 py-3">Checker</th>
                  <th className="px-5 py-3">Source</th>
                  <th className="px-5 py-3">Runs</th>
                  <th className="px-5 py-3">Incomplete Rate</th>
                  <th className="px-5 py-3">Avg Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceef5]">
                {health.map((row) => (
                  <tr key={row.name}>
                    <td className="px-5 py-3 font-semibold">{row.name}</td>
                    <td className="px-5 py-3 text-xs text-[#6b7280]">{row.source}</td>
                    <td className="px-5 py-3">{row.totalRuns}</td>
                    <td className="px-5 py-3">{Math.round(row.incompleteRate * 100)}%</td>
                    <td className="px-5 py-3">{row.avgLatencyMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="text-xl font-extrabold">Admin Audit Log</h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eceef5] bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#eceef5] bg-[#f8f9fc] text-xs font-semibold uppercase text-[#6b7280]">
                <tr>
                  <th className="px-5 py-3">Time</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceef5]">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 text-xs text-[#6b7280]">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-medium">{log.actorEmail}</td>
                    <td className="px-5 py-3 font-mono text-xs text-[#5e4bff]">{log.action}</td>
                    <td className="px-5 py-3 text-xs">
                      {log.targetType} ({log.targetId.slice(0, 8)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
