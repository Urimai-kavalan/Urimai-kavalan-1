import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/useLanguage';
import { useAuth } from '../context/useAuth';
import { fetchApi } from '../utils/api';
import {
  FileText,
  Upload,
  Download,
  Loader2,
  AlertCircle,
  CheckCircle,
  Calendar,
  ShieldCheck,
} from 'lucide-react';

interface CaseItem {
  id: string;
  firNumber: string | null;
  policeStation: string;
}

interface DocumentItem {
  id: string;
  caseId: string;
  documentType: string;
  isVerified: boolean;
  ocrConfidence: number | null;
  uploadedAt: string;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;

export const Documents: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();

  const isLawyer = user?.role === 'LAWYER';

  const canVerify =
    user?.role === 'PLV' ||
    user?.role === 'SYS_ADMIN';

  // Lawyers can view documents but cannot upload them.
  const canUpload = !isLawyer;

  const isReviewer =
    user?.role === 'PLV' ||
    user?.role === 'SYS_ADMIN';

  // Lawyers must only see cases assigned to them.
  const casesEndpoint = isLawyer
    ? '/cases/assigned'
    : isReviewer
      ? '/cases'
      : '/cases/me';

  const [cases, setCases] = useState<CaseItem[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [documents, setDocuments] = useState<DocumentItem[]>([]);

  const [documentType, setDocumentType] = useState('FIR');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [verifyingDocumentId, setVerifyingDocumentId] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Load cases according to the logged-in user's role.
  useEffect(() => {
    let active = true;

    const loadCases = async () => {
      setLoading(true);
      setError('');

      try {
        const data = await fetchApi(casesEndpoint);

        if (!active) return;

        const userCases = data.cases || [];

        setCases(userCases);
        setSelectedCaseId(userCases[0]?.id || '');
      } catch (err: any) {
        if (active) {
          setError(err.message || t('documents.load_error'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadCases();

    return () => {
      active = false;
    };
  }, [casesEndpoint, t]);

  // Load documents whenever the selected case changes.
  useEffect(() => {
    if (!selectedCaseId) {
      setDocuments([]);
      return;
    }

    let active = true;

    const loadDocuments = async () => {
      setError('');

      try {
        const data = await fetchApi(
          `/documents/${encodeURIComponent(selectedCaseId)}`
        );

        if (active) {
          setDocuments(data.documents || []);
        }
      } catch (err: any) {
        if (active) {
          setDocuments([]);
          setError(err.message || t('documents.load_error'));
        }
      }
    };

    loadDocuments();

    return () => {
      active = false;
    };
  }, [selectedCaseId, t]);

  // Upload a document.
  const handleUpload = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!canUpload) {
      setError('You do not have permission to upload documents.');
      return;
    }

    if (!selectedCaseId || !selectedFile) {
      setError(t('documents.select_file_error'));
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setError(t('documents.file_size_error'));
      return;
    }

    setUploading(true);
    setError('');
    setSuccess('');

    try {
      const formData = new FormData();

      formData.append('file', selectedFile);
      formData.append('documentType', documentType);

      await fetchApi(
        `/documents/${encodeURIComponent(selectedCaseId)}`,
        {
          method: 'POST',
          body: formData,
        }
      );

      setSelectedFile(null);
      setSuccess(t('documents.upload_success'));

      const fileInput = window.document.getElementById(
        'document-file'
      ) as HTMLInputElement | null;

      if (fileInput) {
        fileInput.value = '';
      }

      const data = await fetchApi(
        `/documents/${encodeURIComponent(selectedCaseId)}`
      );

      setDocuments(data.documents || []);
    } catch (err: any) {
      setError(err.message || t('documents.upload_error'));
    } finally {
      setUploading(false);
    }
  };

  // Verify a document. Only PLV and Admin can perform this action.
  const handleVerify = async (doc: DocumentItem) => {
    if (!canVerify || doc.isVerified) return;

    setVerifyingDocumentId(doc.id);
    setError('');
    setSuccess('');

    try {
      await fetchApi(
        `/documents/${encodeURIComponent(doc.id)}/verify`,
        {
          method: 'POST',
        }
      );

      setSuccess('Document verified successfully.');

      const data = await fetchApi(
        `/documents/${encodeURIComponent(selectedCaseId)}`
      );

      setDocuments(data.documents || []);
    } catch (err: any) {
      setError(err.message || 'Unable to verify document.');
    } finally {
      setVerifyingDocumentId('');
    }
  };

  // Download a document.
  const handleDownload = async (doc: DocumentItem) => {
    try {
      setError('');

      const token = localStorage.getItem('token');

      const response = await fetch(
        `/api/documents/${encodeURIComponent(doc.id)}/download`,
        {
          headers: token
            ? { Authorization: `Bearer ${token}` }
            : {},
        }
      );

      if (response.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
        return;
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(
          data.error || t('documents.download_error')
        );
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      const disposition = response.headers.get('Content-Disposition');

      const filenameMatch = disposition?.match(
        /filename="?([^"]+)"?/i
      );

      const filename =
        filenameMatch?.[1] || `${doc.documentType}.file`;

      const link = window.document.createElement('a');

      link.href = objectUrl;
      link.download = filename;

      window.document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    } catch (err: any) {
      setError(err.message || t('documents.download_error'));
    }
  };

  const documentTypeLabels: Record<string, string> = {
    FIR: t('documents.type_fir'),
    IDENTITY_PROOF: t('documents.type_identity_proof'),
    COURT_ORDER: t('documents.type_court_order'),
    EVIDENCE: t('documents.type_evidence'),
    OTHER: t('documents.type_other'),
  };

  if (loading) {
    return (
      <div className="p-8 flex justify-center text-text-muted">
        <Loader2 className="animate-spin mr-2" />
        {t('documents.loading')}
      </div>
    );
  }

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary mb-1">
          {t('documents.title')}
        </h1>

        <p className="text-text-secondary">
          {t('documents.subtitle')}
        </p>
      </header>

      {error && (
        <div className="p-3 rounded-lg bg-error-bg text-error-text flex items-center gap-2">
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 rounded-lg bg-success-bg text-success-text flex items-center gap-2">
          <CheckCircle size={18} />
          {success}
        </div>
      )}

      {cases.length === 0 ? (
        <div className="card p-8 text-center">
          <FileText
            size={42}
            className="mx-auto mb-3 text-text-muted"
          />

          <h2 className="font-semibold text-text-primary">
            {isLawyer
              ? 'No assigned cases'
              : t('documents.no_cases')}
          </h2>

          <p className="text-sm text-text-secondary mt-2">
            {isLawyer
              ? 'Documents will appear here when cases are assigned to you.'
              : t('documents.register_first')}
          </p>
        </div>
      ) : (
        <>
          <section className="card p-5 space-y-4">
            <h2 className="font-semibold text-text-primary">
              {t('documents.select_case')}
            </h2>

            <select
              value={selectedCaseId}
              onChange={(event) =>
                setSelectedCaseId(event.target.value)
              }
              className="w-full border border-gray-300 rounded-lg p-3 bg-white text-text-primary"
            >
              {cases.map((caseItem) => (
                <option key={caseItem.id} value={caseItem.id}>
                  {caseItem.firNumber
                    ? `FIR: ${caseItem.firNumber}`
                    : t('documents.pending_fir')}{' '}
                  - {caseItem.policeStation}
                </option>
              ))}
            </select>
          </section>

          {canUpload && (
            <section className="card p-5 space-y-4">
              <h2 className="font-semibold text-text-primary flex items-center gap-2">
                <Upload size={19} />
                {t('documents.upload')}
              </h2>

              <form onSubmit={handleUpload} className="space-y-4">
                <div>
                  <label
                    htmlFor="document-type"
                    className="block text-sm font-medium text-text-primary mb-2"
                  >
                    {t('documents.document_type')}
                  </label>

                  <select
                    id="document-type"
                    value={documentType}
                    onChange={(event) =>
                      setDocumentType(event.target.value)
                    }
                    className="w-full border border-gray-300 rounded-lg p-3 bg-white"
                  >
                    <option value="FIR">
                      {t('documents.type_fir')}
                    </option>

                    <option value="IDENTITY_PROOF">
                      {t('documents.type_identity_proof')}
                    </option>

                    <option value="COURT_ORDER">
                      {t('documents.type_court_order')}
                    </option>

                    <option value="EVIDENCE">
                      {t('documents.type_evidence')}
                    </option>

                    <option value="OTHER">
                      {t('documents.type_other')}
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="document-file"
                    className="block text-sm font-medium text-text-primary mb-2"
                  >
                    {t('documents.choose_file')}
                  </label>

                  <input
                    id="document-file"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(event) =>
                      setSelectedFile(
                        event.target.files?.[0] || null
                      )
                    }
                    className="w-full text-sm"
                  />

                  <p className="text-xs text-text-secondary mt-2">
                    {t('documents.accepted_formats')}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      {t('documents.uploading')}
                    </>
                  ) : (
                    <>
                      <Upload size={18} />
                      {t('documents.upload')}
                    </>
                  )}
                </button>
              </form>
            </section>
          )}

          {isLawyer && (
            <div className="card p-4 text-sm text-text-secondary">
              You can view and download documents for your assigned
              cases. Document uploads and verification are handled by
              authorized roles.
            </div>
          )}

          <section className="space-y-4">
            <h2 className="text-lg font-bold text-text-primary">
              {t('documents.uploaded')}
            </h2>

            {documents.length === 0 ? (
              <div className="card p-8 text-center">
                <FileText
                  size={40}
                  className="mx-auto mb-3 text-text-muted"
                />

                <p className="text-text-secondary">
                  {t('documents.empty')}
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="card p-4 space-y-3"
                  >
                    <div className="aspect-[3/2] bg-bg-muted rounded flex items-center justify-center">
                      <FileText
                        size={42}
                        className="text-text-muted"
                      />
                    </div>

                    <div className="flex justify-between items-center gap-2">
                      <span className="text-sm font-semibold text-text-primary">
                        {documentTypeLabels[doc.documentType] ||
                          doc.documentType.replace(/_/g, ' ')}
                      </span>

                      {doc.isVerified ? (
                        <span className="text-xs bg-success-bg text-success-text px-2 py-1 rounded-full">
                          {t('documents.verified')}
                        </span>
                      ) : (
                        <span className="text-xs bg-bg-muted text-text-secondary px-2 py-1 rounded-full">
                          {t('documents.pending')}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-text-secondary flex items-center gap-2">
                      <Calendar size={13} />
                      {new Date(
                        doc.uploadedAt
                      ).toLocaleDateString()}
                    </p>

                    <button
                      type="button"
                      onClick={() => handleDownload(doc)}
                      className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
                    >
                      <Download size={16} />
                      {t('documents.download')}
                    </button>

                    {canVerify && !doc.isVerified && (
                      <button
                        type="button"
                        onClick={() => handleVerify(doc)}
                        disabled={verifyingDocumentId === doc.id}
                        className="w-full flex items-center justify-center gap-2 rounded-lg border border-green-600 text-green-700 py-2 text-sm font-medium hover:bg-green-50 disabled:opacity-50"
                      >
                        {verifyingDocumentId === doc.id ? (
                          <>
                            <Loader2
                              size={16}
                              className="animate-spin"
                            />
                            Verifying...
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={16} />
                            Verify Document
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};