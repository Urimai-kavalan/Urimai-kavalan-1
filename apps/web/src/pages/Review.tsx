import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/useLanguage';
import { fetchApi } from '../utils/api';

type ReviewDecision = 'CONFIRMED' | 'OVERRIDDEN';

interface Finding {
  rule: string;
  status: string;
  reasons: string[];
  citations: string[];
  eligibleFrom?: string;
}

interface AssessmentResult {
  findings?: Finding[];
  warnings?: string[];
}

interface Assessment {
  id: string;
  overall: string;
  result?: AssessmentResult | null;
  reviewDecision?: string | null;
  createdAt?: string;
  reviewNote?: string | null;
  overrideOverall?: string | null;
}

interface CaseRow {
  id: string;
  firNumber?: string | null;
  cnrNumber?: string | null;
  policeStation: string;
  districtId: string;
  status: string;
  createdAt: string;
  accused?: {
    id: string;
    name: string;
    custodyStartDate?: string | null;
    dataVerified?: boolean;
    offences?: {
      id: string;
      act: string;
      section: string;
      isBailable?: boolean | null;
      maxSentenceYears?: number | null;
      punishableWithDeathOrLife?: boolean;
    }[];
  } | null;
  documents?: {
    id: string;
    documentType: string;
    isVerified: boolean;
    uploadedAt?: string;
  }[];
  assessments?: Assessment[];
}

export const Review = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isTamil = lang === 'ta';

  const isLawyer = user?.role === 'LAWYER';
  const isPlv = user?.role === 'PLV';
  const isAdmin = user?.role === 'SYS_ADMIN';

  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [expandedCase, setExpandedCase] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overrideValues, setOverrideValues] = useState<Record<string, string>>({});

  const text = {
    title: isLawyer
      ? isTamil ? 'சட்ட வழக்கு ஆய்வு' : 'Legal Case Review'
      : isTamil ? 'வழக்கு சரிபார்ப்பு மற்றும் ஆய்வு' : 'Case Verification & Review',
    description: isLawyer
      ? isTamil
        ? 'உங்களுக்கு ஒதுக்கப்பட்ட வழக்குகளை ஆய்வு செய்து உங்கள் சட்டக் கருத்தைப் பதிவு செய்யவும்.'
        : 'Review your assigned cases, examine preliminary assessments and record your legal opinion.'
      : isTamil
        ? 'வழக்குத் தகவல்களைச் சரிபார்த்து தகுதி மதிப்பீட்டை உருவாக்கவும்.'
        : 'Verify case information and generate preliminary eligibility assessments.',
    loading: isTamil ? 'வழக்குகள் ஏற்றப்படுகின்றன...' : 'Loading cases...',
    noCases: isTamil ? 'வழக்குகள் எதுவும் இல்லை' : 'No cases available',
    noCasesDescription: isLawyer
      ? isTamil
        ? 'உங்களுக்கு இதுவரை வழக்குகள் ஒதுக்கப்படவில்லை.'
        : 'No cases have been assigned to you yet.'
      : isTamil
        ? 'ஆய்வு செய்ய வழக்குகள் இல்லை.'
        : 'There are no cases available for review.',
    documents: isTamil ? 'ஆவணங்கள்' : 'Documents',
    offences: isTamil ? 'குற்றப்பிரிவுகள்' : 'Offences',
    assessment: isTamil ? 'தகுதி மதிப்பீடு' : 'Eligibility Assessment',
    factsVerified: isTamil ? 'தகவல்கள் சரிபார்க்கப்பட்டன' : 'Facts Verified',
    factsPending: isTamil ? 'தகவல்கள் நிலுவையில் உள்ளன' : 'Facts Pending Verification',
    verify: isTamil ? 'தகவல்களைச் சரிபார்க்கவும்' : 'Verify Accused Facts',
    generate: isTamil ? 'மதிப்பீட்டை உருவாக்கவும்' : 'Run Eligibility Assessment',
    note: isTamil ? 'உங்கள் சட்டக் கருத்து' : 'Your Legal Opinion',
    notePlaceholder: isTamil
      ? 'உங்கள் ஆய்வு மற்றும் காரணங்களை குறைந்தது 10 எழுத்துகளில் பதிவு செய்யவும்.'
      : 'Record your review and reasons (minimum 10 characters).',
    confirm: isTamil ? 'மதிப்பீட்டை உறுதிப்படுத்தவும்' : 'Confirm Assessment',
    override: isTamil ? 'மதிப்பீட்டை மாற்றவும்' : 'Override Assessment',
    overrideValue: isTamil ? 'மாற்று மதிப்பீடு' : 'Override Outcome',
    pending: isTamil ? 'ஆய்வு நிலுவையில் உள்ளது' : 'Awaiting Legal Review',
    reviewed: isTamil ? 'ஆய்வு முடிக்கப்பட்டது' : 'Reviewed',
    noAssessment: isTamil
      ? 'இன்னும் தகுதி மதிப்பீடு உருவாக்கப்படவில்லை.'
      : 'No eligibility assessment has been generated yet.',
    aiNotice: isTamil
      ? 'AI மதிப்பீடு ஒரு ஆரம்ப உதவி மட்டுமே. இறுதி சட்ட முடிவை மனித ஆய்வாளர் எடுக்க வேண்டும்.'
      : 'AI assessments are preliminary decision-support information. They are not final legal decisions.',
  };

  const loadCases = async () => {
    setLoading(true);
    setError('');

    try {
      const endpoint = isLawyer ? '/cases/assigned' : '/cases';
      const data = await fetchApi(endpoint);
      setCases(data.cases || []);
    } catch (err: any) {
      setError(
        err?.message ||
          (isTamil ? 'வழக்குகளைப் பெற முடியவில்லை.' : 'Unable to load cases.')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && (isLawyer || isPlv || isAdmin)) {
      loadCases();
    } else {
      setLoading(false);
    }
  }, [user, isLawyer, isPlv, isAdmin, isTamil]);

  const refreshCases = async () => {
    setSuccess('');
    await loadCases();
  };

  const formatDate = (value?: string | null) => {
    if (!value) return '—';

    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleDateString(isTamil ? 'ta-IN' : 'en-IN');
  };

  const verifyFacts = async (caseItem: CaseRow) => {
    setBusy(caseItem.id);
    setError('');
    setSuccess('');

    try {
      await fetchApi(`/cases/${caseItem.id}/accused/verify`, {
        method: 'POST',
      });

      setSuccess(
        isTamil
          ? 'குற்றம் சாட்டப்பட்டவரின் தகவல்கள் சரிபார்க்கப்பட்டன.'
          : 'Accused facts successfully verified.'
      );

      await loadCases();
    } catch (err: any) {
      setError(err?.message || 'Unable to verify case facts.');
    } finally {
      setBusy(null);
    }
  };

  const generateAssessment = async (caseItem: CaseRow) => {
    setBusy(caseItem.id);
    setError('');
    setSuccess('');

    try {
      await fetchApi(`/cases/${caseItem.id}/eligibility`, {
        method: 'POST',
      });

      setSuccess(
        isTamil
          ? 'ஆரம்ப தகுதி மதிப்பீடு உருவாக்கப்பட்டது.'
          : 'Preliminary eligibility assessment generated.'
      );

      await loadCases();
    } catch (err: any) {
      setError(err?.message || 'Unable to generate assessment.');
    } finally {
      setBusy(null);
    }
  };

  const submitLegalReview = async (
    caseId: string,
    assessment: Assessment,
    decision: ReviewDecision
  ) => {
    const note = notes[assessment.id]?.trim() || '';
    const overrideOverall = overrideValues[assessment.id]?.trim() || '';

    if (note.length < 10) {
      setError(
        isTamil
          ? 'குறைந்தது 10 எழுத்துகள் கொண்ட கருத்தை உள்ளிடவும்.'
          : 'Please enter a legal opinion of at least 10 characters.'
      );
      return;
    }

    if (decision === 'OVERRIDDEN' && !overrideOverall) {
      setError(
        isTamil
          ? 'மாற்று மதிப்பீட்டை உள்ளிடவும்.'
          : 'Please enter the revised assessment outcome.'
      );
      return;
    }

    setBusy(assessment.id);
    setError('');
    setSuccess('');

    try {
      await fetchApi(
        `/cases/${caseId}/eligibility/${assessment.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            note,
            overrideOverall:
              decision === 'OVERRIDDEN' ? overrideOverall : undefined,
          }),
        }
      );

      setSuccess(
        decision === 'CONFIRMED'
          ? isTamil
            ? 'மதிப்பீடு உறுதிப்படுத்தப்பட்டது.'
            : 'Assessment confirmed successfully.'
          : isTamil
            ? 'மதிப்பீடு மாற்றப்பட்டது.'
            : 'Assessment overridden successfully.'
      );

      setNotes((current) => ({
        ...current,
        [assessment.id]: '',
      }));

      setOverrideValues((current) => ({
        ...current,
        [assessment.id]: '',
      }));

      await loadCases();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit legal review.');
    } finally {
      setBusy(null);
    }
  };

  // PART 2 STARTS BELOW THIS LINE
  if (!isLawyer && !isPlv && !isAdmin) {
    return (
      <div className="max-w-5xl mx-auto p-6">
        <div className="rounded-xl border bg-white p-8 text-center">
          <AlertCircle className="mx-auto mb-3 text-red-500" size={36} />
          <h2 className="text-xl font-semibold">
            {isTamil ? 'அணுகல் மறுக்கப்பட்டது' : 'Access Restricted'}
          </h2>
          <p className="mt-2 text-text-secondary">
            {isTamil
              ? 'இந்தப் பக்கத்தைப் பார்க்க உங்களுக்கு அனுமதி இல்லை.'
              : 'You do not have permission to access this page.'}
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-6 text-center">
        {text.loading}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Scale className="text-primary" size={28} />
            <h1 className="text-2xl font-bold text-primary">
              {text.title}
            </h1>
          </div>
          <p className="text-text-secondary mt-2">
            {text.description}
          </p>
        </div>

        <button
          type="button"
          onClick={refreshCases}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 border rounded-lg px-4 py-2 hover:bg-gray-50"
        >
          <RefreshCw size={16} />
          {isTamil ? 'புதுப்பிக்கவும்' : 'Refresh'}
        </button>
      </header>

      {isLawyer && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <div className="flex items-start gap-3">
            <Scale size={20} className="shrink-0 mt-0.5" />
            <p>{text.aiNotice}</p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 text-red-700 p-4"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 text-green-700 p-4"
        >
          {success}
        </div>
      )}

      {cases.length === 0 ? (
        <div className="rounded-xl border bg-white p-10 text-center">
          <FileText size={38} className="mx-auto text-gray-400 mb-4" />
          <h2 className="text-lg font-semibold">{text.noCases}</h2>
          <p className="text-sm text-text-secondary mt-2">
            {text.noCasesDescription}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {cases.map((caseItem) => {
            const expanded = expandedCase === caseItem.id;
            const latestAssessment = caseItem.assessments?.[0];

            return (
              <article
                key={caseItem.id}
                className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-primary">
                        {caseItem.accused?.name || 'Accused details unavailable'}
                      </h2>
                      <p className="text-sm text-text-secondary mt-1">
                        FIR: {caseItem.firNumber || '—'}
                      </p>
                      <p className="text-sm text-text-secondary">
                        CNR: {caseItem.cnrNumber || '—'}
                      </p>
                      <p className="text-sm text-text-secondary">
                        {caseItem.policeStation}
                      </p>
                    </div>

                    <span className="rounded-full bg-blue-50 text-blue-700 px-3 py-1 text-xs self-start">
                      {caseItem.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-5 text-sm">
                    <div>
                      <p className="text-text-secondary">
                        {isTamil ? 'மாவட்டம்' : 'District'}
                      </p>
                      <p className="font-medium">{caseItem.districtId}</p>
                    </div>
                    <div>
                      <p className="text-text-secondary">
                        {isTamil ? 'பதிவு தேதி' : 'Registered On'}
                      </p>
                      <p className="font-medium">
                        {formatDate(caseItem.createdAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-text-secondary">{text.documents}</p>
                      <p className="font-medium">
                        {caseItem.documents?.length ?? 0}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCase(expanded ? null : caseItem.id)
                    }
                    className="mt-5 flex items-center gap-2 text-primary font-medium"
                  >
                    {expanded
                      ? isTamil ? 'விவரங்களை மறைக்கவும்' : 'Hide Details'
                      : isTamil ? 'விவரங்களைப் பார்க்கவும்' : 'View Details'}
                    {expanded ? (
                      <ChevronUp size={18} />
                    ) : (
                      <ChevronDown size={18} />
                    )}
                  </button>
                </div>

                {expanded && (
                  <div className="border-t bg-gray-50 p-5 space-y-6">
                    <section>
                      <h3 className="font-semibold mb-3">
                        {isTamil ? 'வழக்கு விவரங்கள்' : 'Case Information'}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <p><strong>Case ID:</strong> {caseItem.id}</p>
                        <p><strong>FIR:</strong> {caseItem.firNumber || '—'}</p>
                        <p><strong>CNR:</strong> {caseItem.cnrNumber || '—'}</p>
                        <p><strong>Police Station:</strong> {caseItem.policeStation}</p>
                        <p><strong>District:</strong> {caseItem.districtId}</p>
                        <p>
                          <strong>Facts Verified:</strong>{' '}
                          {caseItem.accused?.dataVerified ? 'Yes' : 'No'}
                        </p>
                      </div>
                    </section>

                    {caseItem.accused && (
                      <section>
                        <h3 className="font-semibold mb-3">
                          {isTamil ? 'குற்றம் சாட்டப்பட்டவர்' : 'Accused Information'}
                        </h3>
                        <p className="text-sm">
                          <strong>Name:</strong> {caseItem.accused.name}
                        </p>
                        <p className="text-sm mt-1">
                          <strong>Custody Start:</strong>{' '}
                          {formatDate(caseItem.accused.custodyStartDate)}
                        </p>
                        <p className="text-sm mt-1">
                          <strong>{text.factsVerified}:</strong>{' '}
                          {caseItem.accused.dataVerified ? 'Yes' : 'No'}
                        </p>
                      </section>
                    )}

                    <section>
                      <h3 className="font-semibold mb-3">{text.offences}</h3>
                      {caseItem.accused?.offences?.length ? (
                        <div className="space-y-2">
                          {caseItem.accused.offences.map((offence) => (
                            <div
                              key={offence.id}
                              className="rounded-lg border bg-white p-3 text-sm"
                            >
                              <p><strong>Act:</strong> {offence.act}</p>
                              <p><strong>Section:</strong> {offence.section}</p>
                              <p>
                                <strong>Bailable:</strong>{' '}
                                {offence.isBailable == null
                                  ? 'Unknown'
                                  : offence.isBailable ? 'Yes' : 'No'}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-text-secondary">
                          {isTamil ? 'குற்றப்பிரிவுகள் இல்லை.' : 'No offences recorded.'}
                        </p>
                      )}
                    </section>

                    <section>
                      <h3 className="font-semibold mb-3">{text.documents}</h3>
                      {caseItem.documents?.length ? (
                        <div className="space-y-2">
                          {caseItem.documents.map((document) => (
                            <div
                              key={document.id}
                              className="flex justify-between gap-3 rounded-lg border bg-white p-3 text-sm"
                            >
                              <span>{document.documentType}</span>
                              <span className={document.isVerified ? 'text-green-700' : 'text-amber-700'}>
                                {document.isVerified
                                  ? isTamil ? 'சரிபார்க்கப்பட்டது' : 'Verified'
                                  : isTamil ? 'நிலுவையில்' : 'Pending'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-text-secondary">
                          No documents available.
                        </p>
                      )}
                    </section>

                    {!isLawyer && (
                      <section className="flex flex-wrap gap-3">
                        {!caseItem.accused?.dataVerified && (
                          <button
                            type="button"
                            disabled={busy === caseItem.id}
                            onClick={() => verifyFacts(caseItem)}
                            className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
                          >
                            <CheckCircle size={16} />
                            {busy === caseItem.id ? '...' : text.verify}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy === caseItem.id}
                          onClick={() => generateAssessment(caseItem)}
                          className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
                        >
                          <ClipboardCheck size={16} />
                          {busy === caseItem.id ? '...' : text.generate}
                        </button>
                      </section>
                    )}

                    <section className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-semibold">{text.assessment}</h3>
                        {latestAssessment && (
                          <span className="text-xs rounded-full bg-gray-100 px-3 py-1">
                            {latestAssessment.reviewDecision || text.pending}
                          </span>
                        )}
                      </div>

                      {!latestAssessment ? (
                        <p className="text-sm text-text-secondary">
                          {text.noAssessment}
                        </p>
                      ) : (
                        <div className="rounded-lg border bg-white p-4 space-y-4">
                          <div>
                            <p className="text-xs text-text-secondary">
                              {isTamil ? 'மதிப்பீட்டு முடிவு' : 'Preliminary Outcome'}
                            </p>
                            <p className="font-semibold mt-1">
                              {latestAssessment.overall}
                            </p>
                          </div>

                          {latestAssessment.result?.findings?.length ? (
                            <div>
                              <h4 className="font-medium text-sm mb-2">
                                {isTamil ? 'கண்டறிதல்கள்' : 'Findings'}
                              </h4>
                              <div className="space-y-2">
                                {latestAssessment.result.findings.map((finding, index) => (
                                  <div
                                    key={`${finding.rule}-${index}`}
                                    className="rounded-lg bg-gray-50 p-3 text-sm"
                                  >
                                    <p className="font-medium">{finding.rule}</p>
                                    <p className="mt-1">
                                      <strong>Status:</strong> {finding.status}
                                    </p>
                                    {finding.eligibleFrom && (
                                      <p className="mt-1">
                                        <strong>
                                          {isTamil ? 'தகுதி தொடங்கும் தேதி:' : 'Eligible from:'}
                                        </strong>{' '}
                                        {finding.eligibleFrom}
                                      </p>
                                    )}
                                    {Array.isArray(finding.reasons) &&
                                      finding.reasons.length > 0 && (
                                      <ul className="list-disc pl-5 mt-2 text-text-secondary space-y-1">
                                        {finding.reasons.map((reason, reasonIndex) => (
                                          <li key={reasonIndex}>{reason}</li>
                                        ))}
                                      </ul>
                                    )}
                                    {Array.isArray(finding.citations) &&
                                      finding.citations.length > 0 && (
                                      <div className="mt-2 text-xs text-text-secondary">
                                        <strong>{isTamil ? 'சட்ட ஆதாரங்கள்:' : 'Citations:'}</strong>
                                        <ul className="list-disc pl-5 mt-1 space-y-1">
                                          {finding.citations.map((citation, citationIndex) => (
                                            <li key={citationIndex}>{citation}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {latestAssessment.result?.warnings?.length ? (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                              <h4 className="font-medium text-sm text-amber-900">
                                {isTamil ? 'எச்சரிக்கைகள்' : 'Warnings'}
                              </h4>
                              <ul className="list-disc pl-5 mt-2 text-sm text-amber-900 space-y-1">
                                {latestAssessment.result.warnings.map((warning, index) => (
                                  <li key={index}>{warning}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}

                          {isLawyer && !latestAssessment.reviewDecision && (
                            <div className="border-t pt-4 space-y-3">
                              <h4 className="font-semibold">
                                {isTamil ? 'சட்ட ஆய்வு' : 'Record Legal Review'}
                              </h4>

                              <label className="block text-sm font-medium">
                                {text.note}
                              </label>
                              <textarea
                                value={notes[latestAssessment.id] || ''}
                                onChange={(event) =>
                                  setNotes((current) => ({
                                    ...current,
                                    [latestAssessment.id]: event.target.value,
                                  }))
                                }
                                rows={4}
                                minLength={10}
                                placeholder={text.notePlaceholder}
                                className="w-full rounded-lg border border-gray-300 p-3 text-sm"
                              />

                              <label className="block text-sm font-medium">
                                {text.overrideValue}
                              </label>
                              <select
  value={overrideValues[latestAssessment.id] || ''}
  onChange={(e) =>
    setOverrideValues((prev) => ({
      ...prev,
      [latestAssessment.id]: e.target.value,
    }))
  }
  disabled={busy === latestAssessment.id}
  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
>
  <option value="">Select override outcome</option>
  <option value="ELIGIBLE_NOW">Eligible Now</option>
  <option value="ELIGIBLE_SOON">Eligible Soon</option>
  <option value="NOT_ELIGIBLE">Not Eligible</option>
  <option value="NEEDS_DATA">Needs Data</option>
</select>
                              <div className="flex flex-wrap gap-3">
                                <button
                                  type="button"
                                  disabled={busy === latestAssessment.id}
                                  onClick={() =>
                                    submitLegalReview(
                                      caseItem.id,
                                      latestAssessment,
                                      'CONFIRMED'
                                    )
                                  }
                                  className="btn-primary inline-flex items-center gap-2 disabled:opacity-50"
                                >
                                  <CheckCircle size={16} />
                                  {text.confirm}
                                </button>

                                <button
                                  type="button"
                                  disabled={busy === latestAssessment.id}
                                  onClick={() =>
                                    submitLegalReview(
                                      caseItem.id,
                                      latestAssessment,
                                      'OVERRIDDEN'
                                    )
                                  }
                                  className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 font-medium text-amber-900 disabled:opacity-50"
                                >
                                  <AlertCircle size={16} />
                                  {text.override}
                                </button>
                              </div>
                            </div>
                          )}

                          {latestAssessment.reviewDecision && (
                            <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-800">
                              <p className="font-medium">
                                {text.reviewed}: {latestAssessment.reviewDecision}
                              </p>
                              {latestAssessment.reviewDecision === 'OVERRIDDEN' &&
                                latestAssessment.overrideOverall && (
                                  <p className="mt-1">
                                    <strong>
                                      {isTamil ? 'வழக்கறிஞரின் முடிவு:' : 'Lawyer outcome:'}
                                    </strong>{' '}
                                    {latestAssessment.overrideOverall}
                                  </p>
                                )}
                              {latestAssessment.reviewNote && (
                                <p className="mt-1">
                                  {latestAssessment.reviewNote}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Review;