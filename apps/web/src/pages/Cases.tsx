import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { useLanguage } from '../context/useLanguage';
import { fetchApi } from '../utils/api';

interface CaseRecord {
  id: string;
  firNumber?: string | null;
  cnrNumber?: string | null;
  policeStation: string;
  districtId: string | null;
  status: string;
  createdAt: string;
  chargesheetFiledOn?: string | null;
  family?: { id: string; phoneNumber: string };
  assignedLawyer?: { id: string; phoneNumber: string } | null;
  accused?: {
    id: string;
    name: string;
    custodyStartDate?: string | null;
    isFirstTimeOffender?: boolean | null;
    otherPendingCases?: boolean;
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
    uploadedAt: string;
  }[];
  assessments?: {
    id: string;
    overall: string;
    reviewDecision?: string | null;
    createdAt?: string;
  }[];
}

export const Cases = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const isTamil = lang === 'ta';

  const isLawyer = user?.role === 'LAWYER';
  const isDistrictReviewer =
    user?.role === 'PLV' || user?.role === 'SYS_ADMIN';
  const isSystemAdmin = user?.role === 'SYS_ADMIN';

  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [unassignedCases, setUnassignedCases] = useState<CaseRecord[]>([]);
  const [assignableDistricts, setAssignableDistricts] = useState<string[]>([]);
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, {
    districtId: string;
    verificationNote: string;
    sourceReference: string;
  }>>({});
  const [assigningCase, setAssigningCase] = useState<string | null>(null);
  const [assignmentError, setAssignmentError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedCase, setExpandedCase] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const queueRefreshId = useRef(0);

  const casesEndpoint = isLawyer
    ? '/cases/assigned'
    : isDistrictReviewer
      ? '/cases'
      : '/cases/me';

  const refreshUnassignedQueue = useCallback(async () => {
    const requestId = ++queueRefreshId.current;
    const queue = await fetchApi('/cases/unassigned', {
      cache: 'no-store',
    });

    if (requestId === queueRefreshId.current) {
      setUnassignedCases(queue.cases || []);
      setAssignableDistricts(queue.districts || []);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const loadCases = async () => {
      setLoading(true);
      setError('');

      try {
        const data = await fetchApi(casesEndpoint);

        if (active) {
          setCases(data.cases || []);
        }

        if (isSystemAdmin) await refreshUnassignedQueue();
      } catch (err: unknown) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : isTamil
                ? 'வழக்குகளைப் பெற முடியவில்லை'
                : 'Unable to load cases'
          );
          if (isSystemAdmin) {
            setUnassignedCases([]);
            setAssignableDistricts([]);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    if (user) loadCases();

    return () => {
      active = false;
    };
  }, [user, casesEndpoint, isTamil, isSystemAdmin, refreshUnassignedQueue]);

  useEffect(() => {
    if (!isSystemAdmin) return;

    let active = true;
    const refreshQueue = async () => {
      try {
        await refreshUnassignedQueue();
      } catch (err) {
        if (active) {
          queueRefreshId.current += 1;
          setUnassignedCases([]);
          setAssignableDistricts([]);
          setAssignmentError(
            err instanceof Error
              ? err.message
              : isTamil
                ? 'ஒதுக்கப்படாத வழக்குகளைப் புதுப்பிக்க முடியவில்லை'
                : 'Unable to refresh the unassigned case queue'
          );
        }
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshQueue();
    };

    window.addEventListener('focus', refreshQueue);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      active = false;
      queueRefreshId.current += 1;
      window.removeEventListener('focus', refreshQueue);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [isSystemAdmin, isTamil, refreshUnassignedQueue]);

  const formatDate = (date?: string | null) => {
    if (!date) return '—';
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return '—';
    return parsed.toLocaleDateString(isTamil ? 'ta-IN' : 'en-IN');
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, { en: string; ta: string }> = {
      NEW: { en: 'New', ta: 'புதியது' },
      INTAKE_INCOMPLETE: {
        en: 'Intake Incomplete',
        ta: 'முழுமையற்ற பதிவு',
      },
      PENDING_VERIFICATION: {
        en: 'Pending Verification',
        ta: 'சரிபார்ப்பு நிலுவையில்',
      },
      PENDING_ASSIGNMENT: {
        en: 'Pending Assignment',
        ta: 'ஒதுக்கீடு நிலுவையில்',
      },
      ASSIGNED: { en: 'Assigned', ta: 'ஒதுக்கப்பட்டது' },
      UNDER_REVIEW: { en: 'Under Review', ta: 'ஆய்வில் உள்ளது' },
      CLOSED: { en: 'Closed', ta: 'முடிக்கப்பட்டது' },
    };

    return labels[status]?.[isTamil ? 'ta' : 'en'] || status;
  };

  const getJurisdictionPendingLabel = () =>
    isTamil ? 'அதிகார வரம்பு சரிபார்ப்பு நிலுவையில்' : 'Pending jurisdiction verification';

  const updateAssignmentDraft = (
    caseId: string,
    field: 'districtId' | 'verificationNote' | 'sourceReference',
    value: string
  ) => {
    setAssignmentDrafts((current) => ({
      ...current,
      [caseId]: {
        ...(current[caseId] || {
          districtId: '',
          verificationNote: '',
          sourceReference: '',
        }),
        [field]: value,
      },
    }));
  };

  const assignJurisdiction = async (caseItem: CaseRecord) => {
    const draft = assignmentDrafts[caseItem.id];
    if (!draft) return;

    setAssignmentError('');
    setAssigningCase(caseItem.id);

    try {
      const response = await fetchApi(`/cases/${caseItem.id}/jurisdiction`, {
        method: 'POST',
        body: JSON.stringify(draft),
      });

      setUnassignedCases((current) =>
        current.filter((item) => item.id !== caseItem.id)
      );
      setCases((current) =>
        current.map((item) =>
          item.id === caseItem.id ? { ...item, ...response.case } : item
        )
      );
      setAssignmentDrafts((current) => {
        const next = { ...current };
        delete next[caseItem.id];
        return next;
      });

      try {
        await refreshUnassignedQueue();
      } catch (err) {
        queueRefreshId.current += 1;
        setUnassignedCases([]);
        setAssignableDistricts([]);
        setAssignmentError(
          err instanceof Error
            ? `Assignment succeeded, but the queue refresh failed: ${err.message}`
            : 'Assignment succeeded, but the queue refresh failed. Reload the page.'
        );
      }
    } catch (err) {
      setAssignmentError(
        err instanceof Error
          ? err.message
          : isTamil
            ? 'அதிகார வரம்பை ஒதுக்க முடியவில்லை'
            : 'Unable to assign jurisdiction'
      );
    } finally {
      setAssigningCase(null);
    }
  };

  const filteredCases = cases.filter((caseItem) => {
    const query = searchTerm.toLowerCase();

    return (
      (caseItem.firNumber || '').toLowerCase().includes(query) ||
      (caseItem.cnrNumber || '').toLowerCase().includes(query) ||
      caseItem.policeStation.toLowerCase().includes(query) ||
      caseItem.status.toLowerCase().includes(query) ||
      (caseItem.accused?.name || '').toLowerCase().includes(query)
    );
  });

  const toggleDetails = (caseId: string) => {
    setExpandedCase((current) =>
      current === caseId ? null : caseId
    );
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-6 text-center">
        {isTamil ? 'வழக்குகள் ஏற்றப்படுகின்றன...' : 'Loading cases...'}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-primary">
          {isLawyer
            ? isTamil
              ? 'எனக்கு ஒதுக்கப்பட்ட வழக்குகள்'
              : 'My Assigned Cases'
            : isDistrictReviewer
              ? isTamil
                ? 'மாவட்ட வழக்குகள்'
                : 'District Cases'
              : isTamil
                ? 'எனது வழக்குகள்'
                : 'My Cases'}
        </h1>

        <p className="text-text-secondary mt-2">
          {isLawyer
            ? isTamil
              ? 'உங்களுக்கு ஒதுக்கப்பட்ட சட்ட உதவி வழக்குகளை மட்டும் பார்க்கவும் நிர்வகிக்கவும்.'
              : 'View and manage only the legal-aid cases assigned to you.'
            : isDistrictReviewer
              ? isTamil
                ? 'உங்கள் மாவட்டத்தில் உள்ள வழக்குகளைப் பார்வையிடவும்.'
                : 'View cases available in your district.'
              : isTamil
                ? 'நீங்கள் பதிவு செய்த வழக்குகளைப் பார்க்கவும் கண்காணிக்கவும்.'
                : 'View and track your registered cases.'}
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4"
        >
          {error}
        </div>
      )}

      {isSystemAdmin && (
        <section className="space-y-4" aria-labelledby="jurisdiction-queue-heading">
          <div>
            <h2 id="jurisdiction-queue-heading" className="text-xl font-semibold text-primary">
              {isTamil ? 'அதிகார வரம்பு சரிபார்ப்பு வரிசை' : 'Unassigned Jurisdiction Queue'}
            </h2>
            <p className="text-sm text-text-secondary mt-1">
              {isTamil
                ? 'அதிகாரப்பூர்வ ஆதாரத்தைச் சரிபார்த்த பிறகே மாவட்டத்தை ஒதுக்கவும்.'
                : 'Assign a district only after checking an official source.'}
            </p>
          </div>

          {assignmentError && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
              {assignmentError}
            </div>
          )}

          {unassignedCases.length === 0 ? (
            <p className="bg-white border rounded-xl p-5 text-text-secondary">
              {isTamil ? 'ஒதுக்கப்படாத வழக்குகள் இல்லை.' : 'No unassigned cases.'}
            </p>
          ) : (
            <div className="space-y-4">
              {unassignedCases.map((caseItem) => {
                const draft = assignmentDrafts[caseItem.id] || {
                  districtId: '',
                  verificationNote: '',
                  sourceReference: '',
                };

                return (
                  <article key={caseItem.id} className="bg-white border rounded-xl p-5 space-y-4">
                    <div className="text-sm space-y-1">
                      <p><strong>Case ID:</strong> {caseItem.id}</p>
                      <p><strong>Police station:</strong> {caseItem.policeStation}</p>
                      <p><strong>FIR:</strong> {caseItem.firNumber || '—'}</p>
                      <p><strong>Applicant:</strong> {caseItem.family?.phoneNumber || '—'}</p>
                    </div>

                    <form
                      className="grid gap-3 md:grid-cols-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void assignJurisdiction(caseItem);
                      }}
                    >
                      <label className="text-sm font-medium">
                        {isTamil ? 'ஒதுக்க வேண்டிய மாவட்டம்' : 'Assign district'}
                        <select
                          required
                          value={draft.districtId}
                          onChange={(event) =>
                            updateAssignmentDraft(caseItem.id, 'districtId', event.target.value)
                          }
                          className="mt-1 w-full border rounded-lg p-3 bg-white"
                        >
                          <option value="">
                            {isTamil ? 'மாவட்டத்தைத் தேர்ந்தெடுக்கவும்' : 'Select a district'}
                          </option>
                          {assignableDistricts.map((districtId) => (
                            <option key={districtId} value={districtId}>{districtId}</option>
                          ))}
                        </select>
                      </label>

                      <label className="text-sm font-medium">
                        {isTamil ? 'சரிபார்ப்பு ஆதாரக் குறிப்பு' : 'Verification source reference'}
                        <input
                          required
                          minLength={3}
                          value={draft.sourceReference}
                          onChange={(event) =>
                            updateAssignmentDraft(caseItem.id, 'sourceReference', event.target.value)
                          }
                          className="mt-1 w-full border rounded-lg p-3"
                          placeholder="FIR / document reference"
                        />
                      </label>

                      <label className="text-sm font-medium md:col-span-2">
                        {isTamil ? 'சரிபார்ப்பு குறிப்பு' : 'Verification note'}
                        <textarea
                          required
                          minLength={20}
                          value={draft.verificationNote}
                          onChange={(event) =>
                            updateAssignmentDraft(caseItem.id, 'verificationNote', event.target.value)
                          }
                          className="mt-1 w-full border rounded-lg p-3"
                          rows={3}
                        />
                      </label>

                      <button
                        type="submit"
                        disabled={assigningCase === caseItem.id || assignableDistricts.length === 0}
                        className="btn-primary disabled:opacity-50 md:col-span-2"
                      >
                        {assigningCase === caseItem.id
                          ? (isTamil ? 'ஒதுக்குகிறது...' : 'Assigning...')
                          : (isTamil ? 'மாவட்டத்தைச் சரிபார்த்து ஒதுக்கவும்' : 'Verify and Assign District')}
                      </button>
                    </form>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      <div className="relative">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="search"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={
            isTamil
              ? 'FIR, CNR, காவல் நிலையம் அல்லது பெயர் மூலம் தேடவும்'
              : 'Search FIR, CNR, police station or accused name'
          }
          className="w-full border border-gray-300 rounded-lg py-3 pl-10 pr-4"
        />
      </div>

      {filteredCases.length === 0 ? (
        <div className="bg-white border rounded-xl p-10 text-center">
          <FileText size={36} className="mx-auto text-gray-400 mb-4" />

          <h2 className="text-lg font-semibold text-text-primary">
            {isTamil ? 'வழக்குகள் எதுவும் இல்லை' : 'No Cases Found'}
          </h2>

          <p className="text-sm text-text-secondary mt-2">
            {searchTerm
              ? isTamil
                ? 'உங்கள் தேடலுக்கு பொருத்தமான வழக்குகள் இல்லை.'
                : 'No cases match your search.'
              : isLawyer
                ? isTamil
                  ? 'உங்களுக்கு இதுவரை வழக்குகள் ஒதுக்கப்படவில்லை.'
                  : 'No cases have been assigned to you yet.'
                : isDistrictReviewer
                  ? isTamil
                    ? 'இந்த மாவட்டத்தில் வழக்குகள் இல்லை.'
                    : 'No cases are available in this district.'
                  : isTamil
                    ? 'நீங்கள் இதுவரை வழக்குகளைப் பதிவு செய்யவில்லை.'
                    : 'You have not registered any cases yet.'}
          </p>

          {!isLawyer && !isDistrictReviewer && (
            <Link to="/register" className="inline-block btn-primary mt-5">
              {isTamil ? 'வழக்கைப் பதிவு செய்க' : 'Register Case'}
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCases.map((caseItem) => {
            const expanded = expandedCase === caseItem.id;

            return (
              <article
                key={caseItem.id}
                className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div className="space-y-2">
                      <h2 className="text-lg font-semibold text-primary">
                        {caseItem.accused?.name ||
                          (isTamil
                            ? 'பெயர் பதிவு செய்யப்படவில்லை'
                            : 'Accused details unavailable')}
                      </h2>

                      <p className="text-sm text-text-secondary">
                        FIR: {caseItem.firNumber || '—'}
                      </p>
                      <p className="text-sm text-text-secondary">
                        CNR: {caseItem.cnrNumber || '—'}
                      </p>
                      <p className="text-sm text-text-secondary">
                        {caseItem.policeStation}
                      </p>
                    </div>

                    <span className="inline-flex self-start rounded-full bg-blue-50 text-blue-700 px-3 py-1 text-sm">
                      {caseItem.districtId
                        ? getStatusLabel(caseItem.status)
                        : getJurisdictionPendingLabel()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5 text-sm">
                    <div>
                      <p className="text-text-secondary">
                        {isTamil ? 'மாவட்டம்' : 'District'}
                      </p>
                      <p className="font-medium mt-1">
                        {caseItem.districtId || getJurisdictionPendingLabel()}
                      </p>
                    </div>

                    <div>
                      <p className="text-text-secondary">
                        {isTamil ? 'பதிவு தேதி' : 'Registered On'}
                      </p>
                      <p className="font-medium mt-1">
                        {formatDate(caseItem.createdAt)}
                      </p>
                    </div>

                    <div>
                      <p className="text-text-secondary">
                        {isTamil ? 'ஆவணங்கள்' : 'Documents'}
                      </p>
                      <p className="font-medium mt-1">
                        {caseItem.documents?.length ?? '—'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleDetails(caseItem.id)}
                    className="mt-5 flex items-center gap-2 text-primary font-medium"
                  >
                    {expanded
                      ? isTamil
                        ? 'விவரங்களை மறைக்கவும்'
                        : 'Hide Details'
                      : isTamil
                        ? 'விவரங்களைப் பார்க்கவும்'
                        : 'View Details'}

                    {expanded ? (
                      <ChevronUp size={18} />
                    ) : (
                      <ChevronDown size={18} />
                    )}
                  </button>
                </div>

                {expanded && (
                  <div className="border-t bg-gray-50 p-5 space-y-5">
                    <div>
                      <h3 className="font-semibold mb-2">
                        {isTamil ? 'வழக்கு விவரங்கள்' : 'Case Information'}
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        <p><strong>Case ID:</strong> {caseItem.id}</p>
                        <p><strong>FIR:</strong> {caseItem.firNumber || '—'}</p>
                        <p><strong>CNR:</strong> {caseItem.cnrNumber || '—'}</p>
                        <p><strong>Police Station:</strong> {caseItem.policeStation}</p>
                        <p>
                          <strong>District:</strong>{' '}
                          {caseItem.districtId || getJurisdictionPendingLabel()}
                        </p>
                        <p>
                          <strong>Chargesheet Filed:</strong>{' '}
                          {formatDate(caseItem.chargesheetFiledOn)}
                        </p>
                      </div>
                    </div>

                    {caseItem.accused && (
                      <div>
                        <h3 className="font-semibold mb-2">
                          {isTamil ? 'குற்றம் சாட்டப்பட்டவர்' : 'Accused Information'}
                        </h3>

                        <div className="text-sm space-y-2">
                          <p><strong>Name:</strong> {caseItem.accused.name}</p>
                          <p>
                            <strong>Custody Start:</strong>{' '}
                            {formatDate(caseItem.accused.custodyStartDate)}
                          </p>
                          <p>
                            <strong>First-time Offender:</strong>{' '}
                            {caseItem.accused.isFirstTimeOffender == null
                              ? '—'
                              : caseItem.accused.isFirstTimeOffender
                                ? 'Yes'
                                : 'No'}
                          </p>
                          <p>
                            <strong>Other Pending Cases:</strong>{' '}
                            {caseItem.accused.otherPendingCases ? 'Yes' : 'No'}
                          </p>
                          <p>
                            <strong>Facts Verified:</strong>{' '}
                            {caseItem.accused.dataVerified ? 'Yes' : 'No'}
                          </p>
                        </div>

                        <h4 className="font-medium mt-4 mb-2">
                          {isTamil ? 'குற்றப்பிரிவுகள்' : 'Offences'}
                        </h4>

                        {caseItem.accused.offences?.length ? (
                          <div className="space-y-2">
                            {caseItem.accused.offences.map((offence) => (
                              <div
                                key={offence.id}
                                className="border rounded-lg bg-white p-3 text-sm"
                              >
                                <p><strong>Act:</strong> {offence.act}</p>
                                <p><strong>Section:</strong> {offence.section}</p>
                                <p>
                                  <strong>Bailable:</strong>{' '}
                                  {offence.isBailable == null
                                    ? 'Unknown'
                                    : offence.isBailable
                                      ? 'Yes'
                                      : 'No'}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-text-secondary">
                            {isTamil
                              ? 'குற்றப்பிரிவுகள் பதிவு செய்யப்படவில்லை.'
                              : 'No offences recorded.'}
                          </p>
                        )}
                      </div>
                    )}

                    {!isLawyer && (
                      <div>
                        <h3 className="font-semibold mb-2">
                          {isTamil ? 'ஒதுக்கப்பட்ட வழக்கறிஞர்' : 'Assigned Lawyer'}
                        </h3>
                        <p className="text-sm">
                          {caseItem.assignedLawyer?.phoneNumber || '—'}
                        </p>
                      </div>
                    )}

                    <div>
                      <h3 className="font-semibold mb-2">
                        {isTamil ? 'ஆவணங்கள்' : 'Documents'}
                      </h3>

                      {caseItem.documents?.length ? (
                        <div className="space-y-2">
                          {caseItem.documents.map((document) => (
                            <div
                              key={document.id}
                              className="bg-white border rounded-lg p-3 text-sm flex justify-between gap-3"
                            >
                              <span>{document.documentType}</span>
                              <span>
                                {document.isVerified ? 'Verified' : 'Pending'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-text-secondary">
                          {isTamil
                            ? 'ஆவண விவரங்கள் கிடைக்கவில்லை.'
                            : 'Document details are not available in this response.'}
                        </p>
                      )}
                    </div>

                    {(isLawyer || isDistrictReviewer) && (
                      <Link
                        to="/review"
                        className="inline-block btn-primary"
                      >
                        {isTamil ? 'வழக்கு ஆய்வைத் திறக்கவும்' : 'Open Case Review'}
                      </Link>
                    )}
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

export default Cases;