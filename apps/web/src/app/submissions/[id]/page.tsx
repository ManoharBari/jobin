'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CheckResult, SubmissionResultResponse } from '@jobin/shared';
import { Navbar } from '../../../components/Navbar';
import { API_BASE, useAuth } from '../../../lib/auth-context';

interface SpanSegment {
  text: string;
  highlighted: boolean;
  ruleId?: string;
}

function buildHighlightedSegments(text: string, checks: CheckResult[]): SpanSegment[] {
  if (!text) return [];
  const rawSpans: Array<{ start: number; end: number; ruleId: string }> = [];

  for (const check of checks) {
    const spans = (check.details as { matchedSpans?: Array<{ start: number; end: number; ruleId: string }> } | undefined)
      ?.matchedSpans;
    if (Array.isArray(spans)) {
      for (const s of spans) {
        if (typeof s.start === 'number' && typeof s.end === 'number' && s.end > s.start) {
          rawSpans.push(s);
        }
      }
    }
  }

  if (rawSpans.length === 0) return [{ text, highlighted: false }];

  rawSpans.sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number; ruleId: string }> = [];
  for (const s of rawSpans) {
    const last = merged[merged.length - 1];
    if (!last || s.start >= last.end) {
      merged.push({ ...s });
    } else if (s.end > last.end) {
      last.end = s.end;
    }
  }

  const segments: SpanSegment[] = [];
  let cursor = 0;
  for (const span of merged) {
    if (span.start > cursor) {
      segments.push({ text: text.slice(cursor, span.start), highlighted: false });
    }
    segments.push({
      text: text.slice(span.start, span.end),
      highlighted: true,
      ruleId: span.ruleId,
    });
    cursor = span.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlighted: false });
  }
  return segments;
}

export default function SubmissionResultPage() {
  const params = useParams<{ id: string }>();
  const submissionId = params.id;
  const { accessToken, ready } = useAuth();

  const [data, setData] = useState<SubmissionResultResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedReasonIdx, setExpandedReasonIdx] = useState<number | null>(0);

  // Editable extracted fields
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [rerunning, setRerunning] = useState(false);

  // Report / Feedback modals
  const [actionMode, setActionMode] = useState<'report' | 'feedback' | null>(null);
  const [actionText, setActionText] = useState('');
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  const fetchResult = useCallback(async () => {
    if (!ready) return;
    try {
      const headers: HeadersInit = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
      const res = await fetch(`${API_BASE}/submissions/${submissionId}/result`, { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.message || 'Unable to load verification result.');
        setLoading(false);
        return;
      }
      const json = (await res.json()) as SubmissionResultResponse;
      setData(json);
      if (json.extractedJob) {
        setEditForm({
          company: json.extractedJob.company ?? '',
          jobTitle: json.extractedJob.jobTitle ?? '',
          recruiterName: json.extractedJob.recruiterName ?? '',
          email: json.extractedJob.email ?? '',
          phone: json.extractedJob.phone ?? '',
          website: json.extractedJob.website ?? '',
          location: json.extractedJob.location ?? '',
          salary: json.extractedJob.salary ?? '',
        });
      }
      setLoading(false);

      if (json.submission.status === 'queued' || json.submission.status === 'processing') {
        setTimeout(() => void fetchResult(), 1000);
      }
    } catch {
      setError('Failed to connect to the verification API.');
      setLoading(false);
    }
  }, [accessToken, ready, submissionId]);

  useEffect(() => {
    void fetchResult();
  }, [fetchResult]);

  const highlightedSegments = useMemo(() => {
    const raw = data?.normalizedText || data?.extractedJob?.description || '';
    return buildHighlightedSegments(raw, data?.checks ?? []);
  }, [data]);

  async function handleRerun(e: React.FormEvent) {
    e.preventDefault();
    setRerunning(true);
    try {
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      };
      const payload = Object.fromEntries(
        Object.entries(editForm).map(([k, v]) => [k, v.trim() || null]),
      );
      const res = await fetch(`${API_BASE}/submissions/${submissionId}/extracted`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setEditing(false);
        setTimeout(() => void fetchResult(), 800);
      }
    } finally {
      setRerunning(false);
    }
  }

  async function handleReportOrFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!actionMode) return;
    setActionStatus(null);
    const endpoint = actionMode === 'report' ? 'report' : 'feedback';
    const body = actionMode === 'report' ? { reason: actionText } : { comment: actionText };
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    };
    const res = await fetch(`${API_BASE}/submissions/${submissionId}/${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setActionStatus(
        actionMode === 'report'
          ? 'Thank you. Your report was submitted for moderator review.'
          : 'Thank you. Your feedback has been recorded.',
      );
      setActionText('');
      setActionMode(null);
    } else {
      setActionStatus('Could not submit. Please ensure your message is at least 5 characters.');
    }
  }

  const risk = data?.riskResult;
  const levelStyles =
    risk?.level === 'high'
      ? { badge: 'bg-rose-100 text-rose-800 border-rose-200', bar: 'bg-rose-500', label: 'High Risk' }
      : risk?.level === 'medium'
        ? { badge: 'bg-amber-100 text-amber-800 border-amber-200', bar: 'bg-amber-500', label: 'Medium Risk' }
        : { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', bar: 'bg-emerald-500', label: 'Low Risk' };

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#0f0b3b]">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="text-sm font-semibold text-[#5e4bff] hover:underline">
            ← Verify another job
          </Link>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActionMode('report');
                setActionStatus(null);
              }}
              className="rounded-full border border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Report as scam
            </button>
            <button
              type="button"
              onClick={() => {
                setActionMode('feedback');
                setActionStatus(null);
              }}
              className="rounded-full border border-[#eceef5] bg-white px-4 py-1.5 text-xs font-semibold text-[#4b5563] hover:bg-gray-50"
            >
              Result looks wrong
            </button>
          </div>
        </div>

        {actionStatus && (
          <div role="status" className="mb-5 rounded-xl bg-[#eef0ff] px-4 py-3 text-sm text-[#3c2fd6]">
            {actionStatus}
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-[#eceef5] bg-white p-10 text-center text-sm text-[#6b7280]">
            Loading verification result...
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
            {error}
          </div>
        )}

        {data && (
          <div className="space-y-6">
            {/* Risk Score Summary */}
            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-3.5 py-1 text-xs font-bold uppercase ${levelStyles.badge}`}
                  >
                    {risk ? levelStyles.label : data.submission.status}
                  </span>
                  <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
                    {data.extractedJob?.jobTitle || 'Job Posting Assessment'}
                  </h1>
                  <p className="mt-1 text-sm text-[#6b7280]">
                    {data.extractedJob?.company || 'Company not specified'}
                    {data.extractedJob?.location ? ` · ${data.extractedJob.location}` : ''}
                  </p>
                </div>

                {risk && (
                  <div className="min-w-[180px] rounded-2xl border border-[#eceef5] bg-[#f8f9fc] p-4 text-center">
                    <div className="text-xs font-semibold uppercase text-[#6b7280]">Risk Score</div>
                    <div className="mt-1 text-3xl font-extrabold">{risk.score}/100</div>
                    <div
                      aria-label={`Risk score ${risk.score} out of 100`}
                      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200"
                    >
                      <div
                        className={`h-full ${levelStyles.bar}`}
                        style={{ width: `${risk.score}%` }}
                      />
                    </div>
                    <div className="mt-2 text-xs text-[#6b7280]">
                      Confidence: {Math.round(risk.confidence * 100)}%
                    </div>
                  </div>
                )}
              </div>

              {risk && risk.confidence < 0.5 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <strong>Insufficient data caveat:</strong> Several verification checks were incomplete
                  or unavailable. Treat this result as preliminary and verify independently.
                </div>
              )}

              {data.submission.ingestNotice && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {data.submission.ingestNotice}
                </div>
              )}

              <p className="mt-4 text-xs text-[#6b7280]">{data.disclaimer}</p>
            </section>

            {/* Top Reasons & Recommendations */}
            {risk && (
              <div className="grid gap-6 md:grid-cols-2">
                <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold">Key Reasons & Evidence</h2>
                  {risk.reasons.length === 0 ? (
                    <p className="mt-3 text-sm text-[#6b7280]">
                      No suspicious indicators were triggered across completed checks.
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-3">
                      {risk.reasons.slice(0, 6).map((reason, idx) => (
                        <li
                          key={`${reason.checkName}-${idx}`}
                          className={`rounded-xl border p-3.5 ${
                            idx < 3 ? 'border-[#d9d5ff] bg-[#f8f7ff]' : 'border-[#eceef5] bg-[#f8f9fc]'
                          }`}
                        >
                          <button
                            type="button"
                            aria-expanded={expandedReasonIdx === idx}
                            onClick={() =>
                              setExpandedReasonIdx(expandedReasonIdx === idx ? null : idx)
                            }
                            className="flex w-full items-start justify-between gap-2 text-left"
                          >
                            <span className="text-sm font-semibold">{reason.summary}</span>
                            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-[#5e4bff]">
                              +{reason.impact}
                            </span>
                          </button>
                          {expandedReasonIdx === idx && (
                            <p className="mt-2 text-xs text-[#4b5563]">
                              {reason.evidence} · Category: {reason.category}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold">Safety Recommendations</h2>
                  <ul className="mt-4 space-y-2.5 text-sm text-[#374151]">
                    {risk.recommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#5e4bff]" />
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-xs text-[#6b7280]">
                    Scoring version: {risk.scoringVersion}
                  </p>
                </section>
              </div>
            )}

            {/* Extracted Details (Editable + Re-run) */}
            {data.extractedJob && (
              <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">Extracted Details</h2>
                  <button
                    type="button"
                    onClick={() => setEditing(!editing)}
                    className="rounded-full border border-[#eceef5] px-4 py-1.5 text-xs font-semibold text-[#5e4bff] hover:bg-[#f8f7ff]"
                  >
                    {editing ? 'Cancel' : 'Edit & Re-run'}
                  </button>
                </div>

                {editing ? (
                  <form onSubmit={handleRerun} className="mt-4 grid gap-3 sm:grid-cols-2">
                    {Object.entries(editForm).map(([field, val]) => (
                      <div key={field}>
                        <label
                          htmlFor={`edit-${field}`}
                          className="block text-xs font-semibold capitalize text-[#6b7280]"
                        >
                          {field}
                        </label>
                        <input
                          id={`edit-${field}`}
                          type="text"
                          value={val}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, [field]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-xl border border-[#eceef5] px-3 py-2 text-sm"
                        />
                      </div>
                    ))}
                    <div className="sm:col-span-2 pt-2">
                      <button
                        type="submit"
                        disabled={rerunning}
                        className="rounded-full bg-[#5e4bff] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4c38f5]"
                      >
                        {rerunning ? 'Re-running...' : 'Save & Re-run Verification'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ['Company', data.extractedJob.company],
                      ['Job Title', data.extractedJob.jobTitle],
                      ['Email', data.extractedJob.email],
                      ['Phone', data.extractedJob.phone],
                      ['Website', data.extractedJob.website],
                      ['Salary', data.extractedJob.salary],
                      ['Location', data.extractedJob.location],
                      ['Recruiter', data.extractedJob.recruiterName],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-[#f8f9fc] p-3">
                        <dt className="text-xs font-semibold text-[#6b7280]">{label}</dt>
                        <dd className="mt-1 truncate text-sm font-medium">
                          {value || <span className="text-[#9ca3af]">Not detected</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            )}

            {/* Highlighted Job Text */}
            {highlightedSegments.length > 0 && (
              <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
                <h2 className="text-lg font-bold">Job Posting Text (Highlighted Spans)</h2>
                <div className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#eceef5] bg-[#f8f9fc] p-4 text-sm leading-relaxed">
                  {highlightedSegments.map((seg, i) =>
                    seg.highlighted ? (
                      <mark
                        key={i}
                        title={`Flagged by rule: ${seg.ruleId ?? 'content'}`}
                        className="rounded bg-rose-200 px-1 py-0.5 font-semibold text-rose-950"
                      >
                        {seg.text}
                      </mark>
                    ) : (
                      <span key={i}>{seg.text}</span>
                    ),
                  )}
                </div>
              </section>
            )}

            {/* Verification Checks Checklist */}
            <section className="rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold">Verification Checks ({data.checks.length})</h2>
              <div className="mt-4 divide-y divide-[#eceef5]">
                {data.checks.map((chk, idx) => {
                  const statusBadge =
                    chk.status === 'passed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : chk.status === 'failed'
                        ? 'bg-rose-50 text-rose-700'
                        : chk.status === 'suspicious'
                          ? 'bg-amber-50 text-amber-800'
                          : chk.status === 'incomplete'
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-gray-50 text-gray-500';
                  return (
                    <div
                      key={`${chk.name}-${idx}`}
                      className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{chk.name}</span>
                          <span className="rounded bg-[#f3f4f8] px-2 py-0.5 text-[11px] font-medium uppercase text-[#6b7280]">
                            {chk.category}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#4b5563]">{chk.evidence}</p>
                        <p className="mt-0.5 text-[11px] text-[#9ca3af]">Source: {chk.source}</p>
                      </div>
                      <span
                        className={`self-start rounded-full px-3 py-1 text-xs font-bold uppercase sm:self-center ${statusBadge}`}
                      >
                        {chk.status.replace('_', ' ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {actionMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold">
              {actionMode === 'report' ? 'Report Suspicious Posting' : 'Report Assessment Feedback'}
            </h2>
            <form onSubmit={handleReportOrFeedback} className="mt-4 space-y-3">
              <textarea
                required
                minLength={5}
                rows={4}
                placeholder={
                  actionMode === 'report'
                    ? 'Describe the suspicious activity (e.g. asked for Rs 2000 registration fee)...'
                    : 'Tell us what looks inaccurate...'
                }
                value={actionText}
                onChange={(e) => setActionText(e.target.value)}
                className="w-full rounded-xl border border-[#eceef5] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActionMode(null)}
                  className="rounded-full border border-[#eceef5] px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#5e4bff] px-5 py-2 text-xs font-semibold text-white"
                >
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
