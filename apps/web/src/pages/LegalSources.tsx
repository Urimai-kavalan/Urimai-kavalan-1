import React, { useCallback, useEffect, useState } from 'react';
import { fetchApi } from '../utils/api';
import { useAuth } from '../context/useAuth';

type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

interface LegalChunk {
  id: string;
  chunkIndex: number;
  content: string;
}

interface LegalSource {
  id: string;
  title: string;
  authority: string;
  actName?: string | null;
  jurisdiction: string;
  officialUrl?: string | null;
  language: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  version: string;
  verified: boolean;
  reviewStatus: ReviewStatus;
  verifiedAt?: string | null;
  verificationNote?: string | null;
  createdAt: string;
  updatedAt: string;
  reviewer?: { id: string } | null;
  chunks?: LegalChunk[];
}

const STATUS_STYLES: Record<ReviewStatus, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  APPROVED: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-800',
};

const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('en-IN') : 'Not specified';

export const LegalSources: React.FC = () => {
  const { user } = useAuth();

  const [sources, setSources] = useState<LegalSource[]>([]);
  const [filter, setFilter] = useState<'ALL' | ReviewStatus>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [form, setForm] = useState({
    title: '',
    authority: '',
    actName: '',
    jurisdiction: 'India',
    officialUrl: '',
    language: 'en',
    effectiveFrom: '',
    effectiveTo: '',
  });

  const allowed = user?.role === 'LEGAL_REVIEWER';

  const loadSources = useCallback(async () => {
    try {
      const data = await fetchApi('/legal-sources');
      setSources(data.sources ?? []);
      setError('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load legal sources.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) loadSources();
    else setLoading(false);
  }, [allowed, loadSources]);

  const updateForm = (
    field: keyof typeof form,
    value: string
  ) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const uploadSource = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError('');
    setMessage('');

    if (!selectedFile) {
      setError('Please select a PDF file.');
      return;
    }

    if (
      selectedFile.type !== 'application/pdf' ||
      !selectedFile.name.toLowerCase().endsWith('.pdf')
    ) {
      setError('Only PDF files are allowed.');
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError('PDF file must be smaller than 10 MB.');
      return;
    }

    if (!form.title.trim() || !form.authority.trim()) {
      setError('Source title and authority are required.');
      return;
    }

    if (!form.officialUrl.trim()) {
      setError('Provide the official source URL for reviewer verification.');
      return;
    }

    try {
      new URL(form.officialUrl);
      if (!/^https?:$/.test(new URL(form.officialUrl).protocol)) {
        throw new Error('Invalid protocol');
      }
    } catch {
      setError('Enter a valid HTTP or HTTPS official URL.');
      return;
    }

    if (
      form.effectiveFrom &&
      form.effectiveTo &&
      new Date(form.effectiveFrom) > new Date(form.effectiveTo)
    ) {
      setError('Effective end date cannot be before start date.');
      return;
    }

    setUploading(true);

    try {
      const payload = new FormData();

      payload.append('file', selectedFile);
      payload.append('title', form.title.trim());
      payload.append('authority', form.authority.trim());
      payload.append('actName', form.actName.trim());
      payload.append('jurisdiction', form.jurisdiction.trim());
      payload.append('officialUrl', form.officialUrl.trim());
      payload.append('language', form.language.trim());
      payload.append('effectiveFrom', form.effectiveFrom);
      payload.append('effectiveTo', form.effectiveTo);

      const result = await fetchApi('/legal-sources/ingest', {
        method: 'POST',
        body: payload,
      });

      setMessage(
        result.message ||
        'Legal PDF uploaded successfully and is pending review.'
      );

      setSelectedFile(null);
      setForm({
        title: '',
        authority: '',
        actName: '',
        jurisdiction: 'India',
        officialUrl: '',
        language: 'en',
        effectiveFrom: '',
        effectiveTo: '',
      });

      const fileInput = document.getElementById(
        'legal-source-pdf'
      ) as HTMLInputElement | null;

      if (fileInput) fileInput.value = '';

      await loadSources();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not upload legal PDF.'
      );
    } finally {
      setUploading(false);
    }
  };

  const reviewSource = async (
    id: string,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    const note = notes[id]?.trim() ?? '';

    if (note.length > 2000) {
      setError('Review note cannot exceed 2000 characters.');
      return;
    }

    setBusyId(id);
    setError('');
    setMessage('');

    try {
      const result = await fetchApi(`/legal-sources/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note }),
      });

      setMessage(result.message || 'Review saved successfully.');
      setNotes((previous) => ({ ...previous, [id]: '' }));
      await loadSources();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save review.'
      );
    } finally {
      setBusyId(null);
    }
  };

  if (!allowed) {
    return (
      <div className="p-6 text-center text-text-secondary">
        This page is restricted to legal reviewers.
      </div>
    );
  }

  const filteredSources = sources.filter(
    (source) =>
      filter === 'ALL' || source.reviewStatus === filter
  );

  const counts = {
    PENDING: sources.filter(
      (s) => s.reviewStatus === 'PENDING'
    ).length,
    APPROVED: sources.filter(
      (s) => s.reviewStatus === 'APPROVED'
    ).length,
    REJECTED: sources.filter(
      (s) => s.reviewStatus === 'REJECTED'
    ).length,
  };

  return (
    <div className="max-w-5xl mx-auto p-4 space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-text-primary">
          Legal Source Registry
        </h1>
        <p className="text-text-secondary mt-1">
          Upload, review and verify legal sources before they
          are used by the AI assistant.
        </p>
      </header>

      {/* Upload legal PDF */}
      <section className="card p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary">
            Register a Legal Source
          </h2>
          <p className="text-sm text-text-secondary mt-1">
            Upload an official legal PDF. New sources remain
            pending until a reviewer approves them.
          </p>
        </div>

        <form onSubmit={uploadSource} className="space-y-4">
          <div>
            <label
              htmlFor="legal-source-pdf"
              className="block text-sm font-medium mb-2"
            >
              Legal PDF <span className="text-red-600">*</span>
            </label>

            <input
              id="legal-source-pdf"
              type="file"
              accept=".pdf,application/pdf"
              required
              onChange={(event) =>
                setSelectedFile(event.target.files?.[0] ?? null)
              }
              className="w-full border rounded-lg p-3 text-sm"
            />

            <p className="text-xs text-text-muted mt-1">
              PDF only. Maximum file size: 10 MB.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Source title *
              </label>
              <input
                type="text"
                required
                maxLength={300}
                value={form.title}
                onChange={(e) =>
                  updateForm('title', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
                placeholder="Example: Bharatiya Nagarik Suraksha Sanhita"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Authority *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={form.authority}
                onChange={(e) =>
                  updateForm('authority', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
                placeholder="Example: Government of India"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Act name
              </label>
              <input
                type="text"
                maxLength={300}
                value={form.actName}
                onChange={(e) =>
                  updateForm('actName', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
                placeholder="Act or legislation name"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Jurisdiction
              </label>
              <input
                type="text"
                maxLength={150}
                value={form.jurisdiction}
                onChange={(e) =>
                  updateForm('jurisdiction', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Language
              </label>
              <select
                value={form.language}
                onChange={(e) =>
                  updateForm('language', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
              >
                <option value="en">English</option>
                <option value="ta">Tamil</option>
                <option value="hi">Hindi</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Official source URL *
              </label>
              <input
                type="url"
                required
                value={form.officialUrl}
                onChange={(e) =>
                  updateForm('officialUrl', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
                placeholder="https://official-government-website..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Effective from
              </label>
              <input
                type="date"
                value={form.effectiveFrom}
                onChange={(e) =>
                  updateForm('effectiveFrom', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Effective until
              </label>
              <input
                type="date"
                value={form.effectiveTo}
                onChange={(e) =>
                  updateForm('effectiveTo', e.target.value)
                }
                className="w-full border rounded-lg p-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={uploading}
            className="btn-primary px-5 py-3 text-sm disabled:opacity-50"
          >
            {uploading ? 'Uploading and extracting text...' : 'Upload Legal PDF'}
          </button>
        </form>
      </section>

      {/* Registry counts */}
      <div className="grid grid-cols-3 gap-3">
        {(['PENDING', 'APPROVED', 'REJECTED'] as ReviewStatus[]).map(
          (status) => (
            <div key={status} className="card p-3">
              <p className="text-xs text-text-secondary">{status}</p>
              <p className="text-2xl font-bold text-text-primary">
                {counts[status]}
              </p>
            </div>
          )
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map(
          (status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-2 rounded-lg text-sm border ${
                filter === status
                  ? 'bg-primary text-white border-primary'
                  : 'bg-white text-text-secondary border-gray-300'
              }`}
            >
              {status === 'ALL' ? 'All sources' : status}
            </button>
          )
        )}
      </div>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      {message && (
        <p className="text-sm text-green-700" role="status">
          {message}
        </p>
      )}

      {loading && (
        <p className="text-text-muted">Loading sources...</p>
      )}

      {!loading && filteredSources.length === 0 && (
        <div className="card p-6 text-center text-text-secondary">
          No legal sources found in this category.
        </div>
      )}

      {/* Registered sources */}
      {filteredSources.map((source) => (
        <article key={source.id} className="card p-4 space-y-3">
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <h2 className="font-bold text-lg text-text-primary">
                {source.title}
              </h2>
              <p className="text-sm text-text-secondary">
                {source.authority}
                {source.actName ? ` · ${source.actName}` : ''}
              </p>
            </div>

            <span
              className={`h-fit text-xs font-bold px-3 py-1 rounded-full ${STATUS_STYLES[source.reviewStatus]}`}
            >
              {source.reviewStatus}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <p><strong>Jurisdiction:</strong> {source.jurisdiction}</p>
            <p><strong>Language:</strong> {source.language}</p>
            <p><strong>Version:</strong> {source.version}</p>
            <p><strong>Effective from:</strong> {formatDate(source.effectiveFrom)}</p>
            <p><strong>Effective until:</strong> {formatDate(source.effectiveTo)}</p>
            <p><strong>Registered:</strong> {formatDate(source.createdAt)}</p>
          </div>

          {source.officialUrl && (
            <a
              href={source.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary underline break-all"
            >
              Open official source
            </a>
          )}

          {/* Extracted PDF text for reviewer verification */}
          {source.chunks && source.chunks.length > 0 && (
            <details className="border rounded-lg p-3">
              <summary className="cursor-pointer text-sm font-medium">
                View extracted PDF text ({source.chunks.length} chunks)
              </summary>

              <div className="mt-3 space-y-3">
                {source.chunks.map((chunk) => (
                  <div key={chunk.id} className="border-t pt-3">
                    <p className="text-xs font-semibold text-text-secondary mb-1">
                      Text section {chunk.chunkIndex + 1}
                    </p>
                    <p className="text-sm whitespace-pre-wrap break-words">
                      {chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          )}

          {source.reviewStatus !== 'PENDING' && (
            <div className="border-t pt-3 text-sm space-y-1">
              <p>
                <strong>Reviewed:</strong> {formatDate(source.verifiedAt)}
              </p>
              <p>
                <strong>Reviewer ID:</strong>{' '}
                {source.reviewer?.id ?? 'Not available'}
              </p>
              <p>
                <strong>Review note:</strong>{' '}
                {source.verificationNote || 'No note provided'}
              </p>
            </div>
          )}

          {source.reviewStatus === 'PENDING' && (
            <div className="border-t pt-3 space-y-3">
              <label className="block text-sm font-medium">
                Verification note
              </label>

              <textarea
                value={notes[source.id] ?? ''}
                onChange={(e) =>
                  setNotes((previous) => ({
                    ...previous,
                    [source.id]: e.target.value,
                  }))
                }
                rows={3}
                maxLength={2000}
                className="w-full border rounded-lg p-3 text-sm"
                placeholder="Record what you verified, including the official document or legal reference."
              />

              <p className="text-xs text-text-muted text-right">
                {(notes[source.id] ?? '').length}/2000
              </p>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busyId === source.id}
                  onClick={() => reviewSource(source.id, 'APPROVED')}
                  className="btn-primary text-sm py-2 disabled:opacity-50"
                >
                  {busyId === source.id ? 'Saving...' : 'Approve source'}
                </button>

                <button
                  type="button"
                  disabled={busyId === source.id}
                  onClick={() => reviewSource(source.id, 'REJECTED')}
                  className="text-sm py-2 px-4 border border-red-600 text-red-600 rounded-lg disabled:opacity-50"
                >
                  Reject source
                </button>
              </div>
            </div>
          )}
        </article>
      ))}
    </div>
  );
};