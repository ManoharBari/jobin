'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '../../../components/AdminShell';
import { API_BASE, useAuth } from '../../../lib/auth-context';

interface AdminUserRow {
  id: string;
  email: string;
  role: 'user' | 'admin';
  suspended: boolean;
  createdAt: string;
  _count: { submissions: number };
}

export default function AdminUsersPage() {
  const { accessToken, user } = useAuth();
  const [users, setUsers] = useState<AdminUserRow[]>([]);

  const load = useCallback(async () => {
    if (!accessToken || user?.role !== 'admin') return;
    const res = await fetch(`${API_BASE}/admin/users`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) setUsers(await res.json());
  }, [accessToken, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSuspend(id: string, suspended: boolean) {
    if (!accessToken) return;
    await fetch(`${API_BASE}/admin/users/${id}/suspend`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ suspended }),
    });
    void load();
  }

  async function deleteUser(id: string) {
    if (!accessToken || !window.confirm('Delete this user and their submissions?')) return;
    await fetch(`${API_BASE}/admin/users/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    void load();
  }

  return (
    <AdminShell>
      <h1 className="text-2xl font-extrabold">User Management</h1>
      <div className="mt-6 overflow-x-auto rounded-2xl border border-[#eceef5] bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#eceef5] bg-[#f8f9fc] text-xs font-semibold uppercase text-[#6b7280]">
            <tr>
              <th className="px-5 py-3">Email</th>
              <th className="px-5 py-3">Role</th>
              <th className="px-5 py-3">Submissions</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eceef5]">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5 font-medium">{u.email}</td>
                <td className="px-5 py-3.5 uppercase text-xs font-semibold">{u.role}</td>
                <td className="px-5 py-3.5">{u._count.submissions}</td>
                <td className="px-5 py-3.5">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      u.suspended ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {u.suspended ? 'Suspended' : 'Active'}
                  </span>
                </td>
                <td className="px-5 py-3.5 text-right space-x-3">
                  <button
                    type="button"
                    onClick={() => void toggleSuspend(u.id, !u.suspended)}
                    className="text-xs font-semibold text-[#5e4bff] hover:underline"
                  >
                    {u.suspended ? 'Unsuspend' : 'Suspend'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteUser(u.id)}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
