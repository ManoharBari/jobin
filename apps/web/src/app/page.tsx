'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  MAX_FILE_UPLOAD_BYTES,
  MIN_TEXT_SUBMISSION_LENGTH,
  PIPELINE_STAGES,
  type InputType,
  type StageProgress,
} from '@jobin/shared';
import { Navbar } from '../components/Navbar';
import { API_BASE, useAuth } from '../lib/auth-context';

export default function HomePage() {
  const router = useRouter();
  const { accessToken } = useAuth();

  const [inputType, setInputType] = useState<InputType>('url');
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [fileInput, setFileInput] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [statusData, setStatusData] = useState<{
    status: string;
    stageProgress?: StageProgress;
    ingestNotice?: string | null;
    failureReason?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const headers: HeadersInit = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
        const res = await fetch(`${API_BASE}/submissions/${activeId}`, { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setStatusData(data);

        if (data.status === 'completed') {
          router.push(`/submissions/${activeId}`);
          return;
        }
        if (data.status === 'failed') {
          return;
        }
        setTimeout(poll, 900);
      } catch {
        if (!cancelled) setTimeout(poll, 1500);
      }
    };

    poll();
    return () => {
      cancelled = true;
    };
  }, [activeId, accessToken, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setStatusData(null);

    if (inputType === 'url' && !/^https?:\/\/.+/i.test(urlInput.trim())) {
      setSubmitError('Please enter a valid http:// or https:// job URL.');
      return;
    }
    if (inputType === 'text' && textInput.trim().length < MIN_TEXT_SUBMISSION_LENGTH) {
      setSubmitError(`Please paste at least ${MIN_TEXT_SUBMISSION_LENGTH} characters of job text.`);
      return;
    }
    if (inputType === 'file') {
      if (!fileInput) {
        setSubmitError('Please select a PDF, DOCX, PNG, or JPG file.');
        return;
      }
      if (fileInput.size > MAX_FILE_UPLOAD_BYTES) {
        setSubmitError('File exceeds the 5 MB limit.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const headers: HeadersInit = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
      let res: Response;

      if (inputType === 'file' && fileInput) {
        const formData = new FormData();
        formData.append('file', fileInput);
        res = await fetch(`${API_BASE}/submissions`, {
          method: 'POST',
          headers,
          body: formData,
        });
      } else {
        const body = inputType === 'url' ? { url: urlInput.trim() } : { text: textInput.trim() };
        res = await fetch(`${API_BASE}/submissions`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.message || 'Submission failed');
        return;
      }

      setActiveId(data.id);
      setStatusData(data);
    } catch {
      setSubmitError('Could not connect to the verification API.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-[#0f0b3b]">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="text-center">
          <span className="inline-block rounded-full bg-[#eef0ff] px-3.5 py-1 text-xs font-semibold text-[#5e4bff]">
            Advisory Job Verification
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
            Verify before you apply.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-[#4b5563] sm:text-base">
            Submit a job posting URL, paste the description, or upload a PDF, DOCX, or screenshot to
            inspect suspicious indicators with transparent evidence.
          </p>
        </div>

        <section
          aria-label="Submit job posting"
          className="mt-8 rounded-2xl border border-[#eceef5] bg-white p-5 shadow-sm sm:p-7"
        >
          <div role="tablist" aria-label="Submission input method" className="flex flex-wrap gap-2">
            {(['url', 'text', 'file'] as const).map((tab) => (
              <button
                key={tab}
                role="tab"
                aria-selected={inputType === tab}
                type="button"
                onClick={() => {
                  setInputType(tab);
                  setSubmitError(null);
                }}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5e4bff] ${
                  inputType === tab
                    ? 'bg-[#5e4bff] text-white'
                    : 'bg-[#f3f4f8] text-[#4b5563] hover:text-[#0f0b3b]'
                }`}
              >
                {tab === 'url' ? 'Job URL' : tab === 'text' ? 'Paste Text' : 'Upload File'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {inputType === 'url' && (
              <div>
                <label htmlFor="job-url" className="sr-only">
                  Job posting URL
                </label>
                <input
                  id="job-url"
                  type="url"
                  required
                  placeholder="https://company.com/careers/software-engineer"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="w-full rounded-xl border border-[#eceef5] px-4 py-3 text-sm outline-none focus:border-[#5e4bff]"
                />
              </div>
            )}

            {inputType === 'text' && (
              <div>
                <label htmlFor="job-text" className="sr-only">
                  Job posting text
                </label>
                <textarea
                  id="job-text"
                  required
                  rows={6}
                  placeholder="Paste the full job posting text here (minimum 20 characters)..."
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  className="w-full rounded-xl border border-[#eceef5] px-4 py-3 text-sm outline-none focus:border-[#5e4bff]"
                />
              </div>
            )}

            {inputType === 'file' && (
              <div>
                <label htmlFor="job-file" className="block text-xs font-medium text-[#4b5563] mb-2">
                  Supported formats: PDF, DOCX, PNG, JPG (max 5 MB)
                </label>
                <input
                  id="job-file"
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg"
                  onChange={(e) => setFileInput(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-dashed border-[#d5d8e6] p-4 text-sm text-[#4b5563]"
                />
              </div>
            )}

            {submitError && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                {submitError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#5e4bff] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4c38f5] disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Run Verification'}
              </button>
              <span className="text-xs text-[#6b7280]">
                Advisory risk assessment only — never stored publicly.
              </span>
            </div>
          </form>
        </section>

        {statusData && activeId && (
          <section
            aria-live="polite"
            className="mt-6 rounded-2xl border border-[#eceef5] bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Running Verification Pipeline</h2>
              <span className="rounded-full bg-[#eef0ff] px-3 py-1 text-xs font-semibold uppercase text-[#5e4bff]">
                {statusData.status}
              </span>
            </div>

            {statusData.ingestNotice && (
              <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {statusData.ingestNotice}
              </div>
            )}

            {statusData.failureReason && (
              <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {statusData.failureReason}
              </div>
            )}

            {statusData.stageProgress && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {PIPELINE_STAGES.map((stage) => {
                  const st = statusData.stageProgress![stage];
                  const badgeCls =
                    st === 'completed'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : st === 'running'
                        ? 'bg-[#eef0ff] text-[#5e4bff] border-[#c7c2ff]'
                        : st === 'failed'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-[#f8f9fc] text-[#6b7280] border-[#eceef5]';
                  return (
                    <div
                      key={stage}
                      className={`rounded-xl border p-3 text-center ${badgeCls}`}
                    >
                      <div className="text-xs font-semibold uppercase">{stage}</div>
                      <div className="mt-1 text-sm font-bold capitalize">{st}</div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 text-right">
              <Link
                href={`/submissions/${activeId}`}
                className="text-sm font-semibold text-[#5e4bff] hover:underline"
              >
                Open full result page →
              </Link>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
