'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AdminShell } from '../../../../components/AdminShell';
import { API_BASE, useAuth } from '../../../../lib/auth-context';

export default function AdminReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken, user } = useAuth();
  const [detail, setDetail] = useState<{
    report: Record<string, any>;
    submission: Record<string, any> | null;
  } | null>(null);
  const [note, setNote] = useState('');
  const [createBlacklist, setCreateBlacklist] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!accessToken || user?.role !== 'admin') return;
    fetch(`${API_BASE}/admin/reports/${id}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setDetail(d))
      .catch(() => {});
  }, [accessToken, user, id]);

  async function moderate(action: 'approve' | 'reject') {
    if (!accessToken) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/admin/reports/${id}/moderate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action,
          moderatorNote: note || null,
          createBlacklist: action === 'approve' ? createBlacklist : false,
        }),
      });
      if (res.ok) {
        router.push('/admin/reports');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell>
      <Link href="/admin/reports" className="text-sm font-semibold text-[#5e4bff] hover:underline">
        ← Back to Moderation Queue
      </Link>

      {!detail ? (
        <div className="mt-6 rounded-2xl border border-[#eceef5] bg-white p-8 text-sm text-[#6b7280]">
          Loading report...
        </div>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm space-y-3">
            <h1 className="text-xl font-extrabold">Scam Report #{detail.report.id.slice(0, 8)}</h1>
            <p className="text-xs font-semibold uppercase text-[#6b7280]">
              Category: {detail.report.category} · Status: {detail.report.status}
            </p>
            <p className="rounded-xl bg-[#f8f9fc] p-4 text-sm">{detail.report.description}</p>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="font-semibold text-[#6b7280]">Company</dt>
                <dd>{detail.report.company || '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#6b7280]">Email</dt>
                <dd>{detail.report.email || '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#6b7280]">Domain</dt>
                <dd>{detail.report.domain || '—'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#6b7280]">Phone</dt>
                <dd>{detail.report.phone || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold">Moderation Decision</h2>
            <textarea
              rows={3}
              placeholder="Moderator note (recorded in audit log)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-[#eceef5] p-3 text-sm"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={createBlacklist}
                onChange={(e) => setCreateBlacklist(e.target.checked)}
              />
              Auto-create blacklist entries for extracted email/domain/phone/company on approval
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void moderate('approve')}
                className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void moderate('reject')}
                className="rounded-full bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Reject
              </button>
            </div>
            {detail.submission && (
              <div className="border-t border-[#eceef5] pt-4 text-xs">
                <Link
                  href={`/submissions/${detail.submission.id}`}
                  className="font-semibold text-[#5e4bff] hover:underline"
                >
                  View linked submission ({detail.submission.id.slice(0, 8)}) →
                </Link>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminShell>
  );
}
