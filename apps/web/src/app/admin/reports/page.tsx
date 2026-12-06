'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '../../../components/AdminShell';
import { API_BASE, useAuth } from '../../../lib/auth-context';

interface ReportRow {
  id: string;
  category: string;
  company: string | null;
  email: string | null;
  domain: string | null;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export default function AdminReportsPage() {
  const { accessToken, user } = useAuth();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!accessToken || user?.role !== 'admin') return;
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('q', search.trim());
    const res = await fetch(`${API_BASE}/admin/reports?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) setReports(await res.json());
  }, [accessToken, user, statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AdminShell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">Report Moderation Queue</h1>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#eceef5] bg-white px-3 py-2 text-sm"
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="">All</option>
          </select>
          <input
            type="search"
            placeholder="Search company, email, domain..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-xl border border-[#eceef5] bg-white px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-2xl border border-[#eceef5] bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#eceef5] bg-[#f8f9fc] text-xs font-semibold uppercase text-[#6b7280]">
            <tr>
              <th className="px-5 py-3">Date</th>
              <th className="px-5 py-3">Category</th>
              <th className="px-5 py-3">Entity / Contact</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eceef5]">
            {reports.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-[#6b7280]">
                  No reports match the current filter.
                </td>
              </tr>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3.5 text-xs text-[#6b7280]">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5 text-xs font-semibold uppercase">{r.category}</td>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold">{r.company || r.domain || 'Unknown'}</div>
                    <div className="text-xs text-[#6b7280]">{r.email || r.description.slice(0, 60)}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-full bg-[#eef0ff] px-2.5 py-1 text-xs font-bold uppercase text-[#5e4bff]">
                      {r.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link
                      href={`/admin/reports/${r.id}`}
                      className="font-semibold text-[#5e4bff] hover:underline"
                    >
                      Review →
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
