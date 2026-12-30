import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRisks } from '../context/RiskContext';
import { useCompliance } from '../context/ComplianceContext';
import AssigneeInput from '../components/AssigneeInput';
import { useCompanyDirectory } from '../context/CompanyContext';
import {
  CONTROL_FRAMEWORKS,
  COMPLIANCE_MANAGEMENT_METHODS,
  COMPLIANCE_RISK_CATEGORIES,
  COMPLIANCE_RISK_PROCESSES,
  COMPLIANCE_RISK_SUBCATEGORIES,
  EMPTY_RISK_ACCEPTANCE,
  FRAMEWORKS,
  RISK_BUSINESS_UNITS,
  RISK_CATEGORIES,
  RISK_DOMAINS,
  RiskDescriptionTemplate,
  RiskExistingControl,
  RiskFrameworkMapping,
  RiskItem,
  RiskMitigationAction,
  RiskStatus,
  TaskStatus,
  calculateRiskLevel,
  calculateResidualRiskScore,
  formatRiskDescription,
  genRiskEntityId,
  getRiskLevelColor,
  getRiskLevelLabel,
  nextRiskCode,
  nextComplianceRiskCode,
  normalizeRiskItem,
  RiskAttachmentMeta,
} from '../types';
import { apiFetch } from '../lib/api';

const LIKERT_GENERAL = [1, 2, 3, 4, 5];
const LIKERT_COMPLIANCE = [1, 2, 3, 4];

const ALL_FRAMEWORKS = [
  ...CONTROL_FRAMEWORKS,
  ...FRAMEWORKS.filter((f) => !CONTROL_FRAMEWORKS.some((c) => c.name === f.name)),
];

const statusColors: Record<string, string> = {
  identified: 'bg-gray-100 text-gray-700',
  assessing: 'bg-blue-100 text-blue-700',
  mitigating: 'bg-yellow-100 text-yellow-700',
  accepted: 'bg-green-100 text-green-700',
  monitoring: 'bg-purple-100 text-purple-700',
};

type RiskFormState = Omit<RiskItem, 'id' | 'createdAt' | 'updatedAt'>;

function emptyForm(riskCode = ''): RiskFormState {
  const today = new Date().toISOString().slice(0, 10);
  const base = {
    riskCode,
    title: '',
    assets: '',
    category: '',
    domain: '',
    company: '',
    businessUnit: '',
    riskOwner: '',
    technicalOwner: '',
    status: 'identified' as RiskStatus,
    createdDate: today,
    lastAssessment: today,
    businessImpact: '',
    threat: '',
    vulnerability: '',
    descriptionTemplate: 'short' as RiskDescriptionTemplate,
    description: '',
    inherentLikelihood: 1,
    inherentImpact: 1,
    residualLikelihood: 1,
    residualImpact: 1,
    existingControls: [] as RiskExistingControl[],
    mitigationsEnabled: false,
    mitigations: [] as RiskMitigationAction[],
    frameworkMappings: [] as RiskFrameworkMapping[],
    acceptance: { ...EMPTY_RISK_ACCEPTANCE },
    notes: '',
    registerType: 'general' as 'general' | 'compliance',
    discoveryDate: '',
    occurrenceDate: '',
    complianceSubcategory: '',
    process: '',
    managementMethod: '',
    managementReason: '',
    operationalRiskRegistered: false,
    nbuFlag: false,
    resolutionDate: '',
    lossType: '' as '' | 'potential' | 'real',
    controlLevel: 1,
    reassessmentReason: '',
    reassessmentDate: '',
    reassessmentLikelihood: 1,
    reassessmentImpact: 1,
    reassessmentControlLevel: 1,
    confidential: false,
    monitoring: '',
    attachments: [] as RiskAttachmentMeta[],
  };
  return {
    ...base,
    description: formatRiskDescription(base),
  };
}

function ScoreTable({
  likelihood,
  impact,
  t,
}: {
  likelihood: number;
  impact: number;
  t: (k: string, d?: string) => string;
}) {
  const score = calculateRiskLevel(likelihood, impact);
  const rating = getRiskLevelLabel(score);
  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-gray-200">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            <th className="text-left py-2 px-3 font-medium text-gray-500">{t('riskRegister.metric')}</th>
            <th className="text-left py-2 px-3 font-medium text-gray-500">{t('riskRegister.value')}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-gray-100">
            <td className="py-2 px-3 text-gray-600">{t('riskRegister.likelihood')}</td>
            <td className="py-2 px-3 font-medium">{likelihood}</td>
          </tr>
          <tr className="border-b border-gray-100">
            <td className="py-2 px-3 text-gray-600">{t('riskRegister.impact')}</td>
            <td className="py-2 px-3 font-medium">{impact}</td>
          </tr>
          <tr className="border-b border-gray-100">
            <td className="py-2 px-3 text-gray-600">{t('riskRegister.score')}</td>
            <td className="py-2 px-3 font-medium">{score}</td>
          </tr>
          <tr>
            <td className="py-2 px-3 text-gray-600">{t('riskRegister.rating')}</td>
            <td className="py-2 px-3">
              <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${getRiskLevelColor(score)}`}>
                {t(`riskLevels.${rating}`)}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function LikertRow({
  label,
  value,
  onChange,
  scale = 'general',
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  scale?: 'general' | 'compliance';
}) {
  const values = scale === 'compliance' ? LIKERT_COMPLIANCE : LIKERT_GENERAL;
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">{label}</label>
      <div className="flex gap-1">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={`flex-1 py-1.5 text-xs rounded border ${
              value === v
                ? 'bg-brand-200 border-brand-400 text-brand-700'
                : 'border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

function complianceRiskLabel(score: number) {
  const key = getRiskLevelLabel(score);
  const labels: Record<string, { label: string; color: string }> = {
    low: { label: 'Низький', color: 'bg-green-100 text-green-800' },
    medium: { label: 'Середній', color: 'bg-yellow-100 text-yellow-800' },
    high: { label: 'Високий', color: 'bg-orange-100 text-orange-800' },
    critical: { label: 'Значний', color: 'bg-red-100 text-red-800' },
  };
  return labels[key] || { label: 'Невідомий', color: 'bg-gray-100 text-gray-800' };
}

function complianceResidualScore(inherentScore: number, controlLevel: number) {
  return calculateResidualRiskScore(inherentScore, controlLevel);
}

function RiskMatrix4x4({ likelihood, impact }: { likelihood: number; impact: number }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="min-w-[240px] w-full text-xs border-collapse">
        <thead>
          <tr>
            <th className="p-1 text-gray-500">Вплив \ Ймовірність</th>
            {[1, 2, 3, 4].map((value) => <th key={value} className="p-1 border text-gray-600">{value}</th>)}
          </tr>
        </thead>
        <tbody>
          {[4, 3, 2, 1].map((impactValue) => (
            <tr key={impactValue}>
              <th className="p-1 border text-gray-600">{impactValue}</th>
              {[1, 2, 3, 4].map((likelihoodValue) => {
                const score = likelihoodValue * impactValue;
                const level = complianceRiskLabel(score);
                const colors: Record<string, string> = {
                  'Низький': 'bg-green-200', 'Середній': 'bg-yellow-200', 'Високий': 'bg-orange-200', 'Значний': 'bg-red-200',
                };
                const selected = likelihoodValue === likelihood && impactValue === impact;
                return (
                  <td key={likelihoodValue} className={`border p-2 text-center font-medium ${colors[level.label] || 'bg-gray-100'} ${selected ? 'ring-2 ring-brand-600 ring-inset' : ''}`}>
                    {score}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RiskRegister() {
  const { t } = useTranslation();
  const { companyNames } = useCompanyDirectory();
  const navigate = useNavigate();
  const { id: routeId } = useParams<{ id?: string }>();
  const pageMode = Boolean(routeId);
  const { risks, addRisk, updateRisk, deleteRisk, getRisk } = useRisks();
  const { controls, addTask, updateTask } = useCompliance();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RiskFormState>(() => emptyForm());
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [controlQuery, setControlQuery] = useState('');
  const [mitigationQuery, setMitigationQuery] = useState('');
  const [activeRegister, setActiveRegister] = useState<'general' | 'compliance'>('general');
  const [pendingAttachments, setPendingAttachments] = useState<File[]>([]);

  const isEditing = !!editingId;

  const filtered = risks.filter((r) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !search ||
      r.title.toLowerCase().includes(q) ||
      r.riskCode.toLowerCase().includes(q) ||
      r.riskOwner.toLowerCase().includes(q) ||
      r.domain.toLowerCase().includes(q) ||
      r.company.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.assets.toLowerCase().includes(q);
    const matchesCat = !filterCat || r.category === filterCat;
    const matchesStatus = !filterStatus || r.status === filterStatus;
    const matchesRegister = (r.registerType || 'general') === activeRegister;
    return matchesSearch && matchesCat && matchesStatus && matchesRegister;
  });

  const controlSuggestions = useMemo(() => {
    const q = controlQuery.trim().toLowerCase();
    if (!q) return controls.slice(0, 8);
    return controls
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.controlCode || '').toLowerCase().includes(q) ||
          c.framework.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [controls, controlQuery]);

  const mitigationSuggestions = useMemo(() => {
    const q = mitigationQuery.trim().toLowerCase();
    if (!q) return controls.slice(0, 8);
    return controls
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.controlCode || '').toLowerCase().includes(q) ||
          c.framework.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [controls, mitigationQuery]);

  const openAdd = () => {
    if (activeRegister === 'compliance') {
      const today = new Date().toISOString().slice(0, 10);
      setForm({ ...emptyForm(nextComplianceRiskCode(risks, today)), registerType: 'compliance', createdDate: today, status: 'open' });
    } else {
      setForm(emptyForm(nextRiskCode(risks)));
    }
    setEditingId(null);
    setControlQuery('');
    setMitigationQuery('');
    setShowForm(true);
  };

  const fillFormFromRisk = (r: RiskItem) => {
    const n = normalizeRiskItem(r);
    setForm({
      riskCode: n.riskCode,
      registerType: n.registerType,
      title: n.title,
      assets: n.assets,
      category: n.category,
      domain: n.domain,
      company: n.company,
      businessUnit: n.businessUnit,
      riskOwner: n.riskOwner,
      technicalOwner: n.technicalOwner,
      status: n.status,
      createdDate: n.createdDate,
      lastAssessment: n.lastAssessment,
      businessImpact: n.businessImpact,
      threat: n.threat,
      vulnerability: n.vulnerability,
      descriptionTemplate: n.descriptionTemplate,
      description: n.description,
      inherentLikelihood: n.inherentLikelihood,
      inherentImpact: n.inherentImpact,
      residualLikelihood: n.residualLikelihood,
      residualImpact: n.residualImpact,
      existingControls: n.existingControls,
      mitigationsEnabled: n.mitigationsEnabled,
      mitigations: n.mitigations,
      frameworkMappings: n.frameworkMappings,
      acceptance: { ...n.acceptance },
      notes: n.notes,
      discoveryDate: n.discoveryDate,
      occurrenceDate: n.occurrenceDate,
      complianceSubcategory: n.complianceSubcategory,
      process: n.process,
      managementMethod: n.managementMethod,
      managementReason: n.managementReason,
      operationalRiskRegistered: n.operationalRiskRegistered,
      nbuFlag: n.nbuFlag,
      resolutionDate: n.resolutionDate,
      lossType: n.lossType,
      controlLevel: n.controlLevel,
      reassessmentReason: n.reassessmentReason,
      reassessmentDate: n.reassessmentDate,
      reassessmentLikelihood: n.reassessmentLikelihood,
      reassessmentImpact: n.reassessmentImpact,
      reassessmentControlLevel: n.reassessmentControlLevel,
      confidential: n.confidential,
      monitoring: n.monitoring,
      attachments: n.attachments,
      criterionId: n.criterionId,
    });
    setEditingId(r.id);
    setControlQuery('');
    setMitigationQuery('');
  };

  const openEdit = (r: RiskItem) => {
    fillFormFromRisk(r);
    setShowForm(true);
  };

  const openInWindow = (r: RiskItem) => {
    window.open(`/risks/${r.id}`, '_blank', 'noopener,noreferrer');
  };

  const patchDescriptionParts = (
    patch: Partial<Pick<RiskFormState, 'businessImpact' | 'assets' | 'threat' | 'vulnerability' | 'descriptionTemplate'>>,
  ) => {
    setForm((f) => {
      const next = { ...f, ...patch };
      return {
        ...next,
        description: formatRiskDescription(next),
      };
    });
  };

  useEffect(() => {
    if (!routeId) return;
    const r = getRisk(routeId);
    if (r) {
      fillFormFromRisk(r);
      setShowForm(false);
    }
  }, [routeId, risks]);

  const syncMitigationTasks = (
    riskId: string,
    riskCode: string,
    mitigations: RiskMitigationAction[],
    enabled: boolean,
    mappings: RiskFrameworkMapping[],
  ): RiskMitigationAction[] => {
    if (!enabled) return mitigations;
    const defaultFw = mappings[0]?.framework || '';
    return mitigations.map((m) => {
      if (!m.title.trim()) return m;
      const payload = {
        title: m.title.trim(),
        description: m.description || `Risk mitigation for ${riskCode}`,
        category: 'Risk Mitigation',
        assignee: (m.owners && m.owners.length > 0 ? m.owners : [m.owner].filter(Boolean)).join(', '),
        dueDate: m.dueDate,
        priority: 'high' as const,
        status: m.status,
        framework: m.framework || defaultFw,
        sourceRiskId: riskId,
        sourceRiskCode: riskCode,
      };
      if (m.taskId) {
        updateTask(m.taskId, payload);
        return m;
      }
      const created = addTask(payload);
      return { ...m, taskId: created.id };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.registerType !== 'compliance' && !form.title.trim()) return;

    if (form.registerType === 'compliance') {
      const today = new Date().toISOString().slice(0, 10);
      if (form.createdDate > today) return;
      if (form.discoveryDate && form.discoveryDate > form.createdDate) return;
      if (form.occurrenceDate && form.discoveryDate && form.occurrenceDate > form.discoveryDate) return;
      if (form.status === 'closed' && (!form.resolutionDate || form.resolutionDate > today)) return;
      if (form.reassessmentDate && (form.reassessmentDate < form.createdDate || form.reassessmentDate > today)) return;
      if (form.managementMethod === 'Прийняття' && (
        !form.managementReason.trim() ||
        !form.acceptance.acceptedBy.trim() ||
        !form.acceptance.expiration.trim()
      )) return;
    }

    let targetId = editingId;
    if (isEditing && editingId) {
      const withTasks = syncMitigationTasks(editingId, form.riskCode, form.mitigations, form.mitigationsEnabled, form.frameworkMappings);
      await updateRisk(editingId, { ...form, mitigations: withTasks, owner: form.riskOwner });
    } else {
      const created = await addRisk({ ...form, owner: form.riskOwner });
      targetId = created.id;
      const withTasks = syncMitigationTasks(created.id, created.riskCode, form.mitigations, form.mitigationsEnabled, form.frameworkMappings);
      if (withTasks.some((m, i) => m.taskId !== form.mitigations[i]?.taskId)) {
        await updateRisk(created.id, { mitigations: withTasks });
      }
    }

    if (targetId && pendingAttachments.length > 0) {
      const body = new FormData();
      pendingAttachments.forEach((file) => body.append('files', file));
      await apiFetch(`/api/risks/${targetId}/attachments`, { method: 'POST', body });
    }

    setPendingAttachments([]);
    setShowForm(false);
    setForm(emptyForm());
    setEditingId(null);
    if (pageMode) navigate('/risks');
  };

  const addExistingFromRepo = (controlId: string) => {
    const c = controls.find((x) => x.id === controlId);
    if (!c) return;
    const row: RiskExistingControl = {
      id: genRiskEntityId(),
      source: 'repository',
      controlId: c.id,
      controlCode: c.controlCode,
      title: c.title,
      framework: c.framework,
    };
    setForm((f) => ({ ...f, existingControls: [...f.existingControls, row] }));
    setControlQuery('');
  };

  const addExistingManual = () => {
    setForm((f) => ({
      ...f,
      existingControls: [
        ...f.existingControls,
        { id: genRiskEntityId(), source: 'manual', title: '', controlCode: '', framework: '', notes: '' },
      ],
    }));
  };

  const addMitigationFromRepo = (controlId: string) => {
    const c = controls.find((x) => x.id === controlId);
    if (!c) return;
    const row: RiskMitigationAction = {
      id: genRiskEntityId(),
      source: 'repository',
      controlId: c.id,
      controlCode: c.controlCode,
      title: `Mitigate: ${c.controlCode || ''} ${c.title}`.trim(),
      description: c.description || '',
      owner: form.riskOwner || form.technicalOwner || '',
      dueDate: '',
      status: 'remaining',
      framework: c.framework,
    };
    setForm((f) => ({ ...f, mitigationsEnabled: true, mitigations: [...f.mitigations, row] }));
    setMitigationQuery('');
  };

  const addMitigationManual = () => {
    setForm((f) => ({
      ...f,
      mitigationsEnabled: true,
      mitigations: [
        ...f.mitigations,
        {
          id: genRiskEntityId(),
          source: 'manual',
          title: '',
          description: '',
          owner: f.riskOwner || f.technicalOwner || '',
          dueDate: '',
          status: 'remaining' as TaskStatus,
        },
      ],
    }));
  };

  const addMapping = () => {
    setForm((f) => ({
      ...f,
      frameworkMappings: [
        ...f.frameworkMappings,
        { id: genRiskEntityId(), framework: '', requirement: '' },
      ],
    }));
  };

  return (
    <div>
      {!pageMode && (
      <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('riskRegister.title')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('riskRegister.description')}</p>
        </div>
        <button
          onClick={openAdd}
          className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors font-medium text-sm"
        >
          + {t('riskRegister.addRisk')}
        </button>
      </div>

      <div className="flex gap-2 mb-4 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveRegister('general')}
          className={`px-4 py-2 text-sm font-medium border-b-2 ${activeRegister === 'general' ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >Загальні ризики</button>
        <button
          type="button"
          onClick={() => setActiveRegister('compliance')}
          className={`px-4 py-2 text-sm font-medium border-b-2 ${activeRegister === 'compliance' ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
        >Комплаєнс-ризики</button>
      </div>

      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('common.search')}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm flex-1 min-w-[200px]"
        />
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="">{t('common.all')} — {t('riskRegister.category')}</option>
          {RISK_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="">{t('common.all')} — {t('riskRegister.status')}</option>
          {(Object.keys(t('riskRegister.statuses', { returnObjects: true }) as object)).map((s) => (
            <option key={s} value={s}>{t(`riskRegister.statuses.${s}`)}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl shadow-sm border border-gray-200">
          <p className="text-gray-400 text-lg">{t('riskRegister.noRisks')}</p>
          <p className="text-gray-400 text-sm mt-1">{t('riskRegister.addFirst')}</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.riskId')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.riskTitle')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.category')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.domain')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.inherent')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.residual')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.riskOwner')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.status')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('riskRegister.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const inScore = calculateRiskLevel(r.inherentLikelihood, r.inherentImpact);
                const resScore = calculateRiskLevel(r.residualLikelihood, r.residualImpact);
                return (
                  <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-3 px-4 text-gray-500 font-mono text-xs">{r.riskCode || '—'}</td>
                    <td className="py-3 px-4 text-gray-900 max-w-xs truncate font-medium">{r.title || '—'}</td>
                    <td className="py-3 px-4 text-gray-600 text-xs">{r.category || '—'}</td>
                    <td className="py-3 px-4 text-gray-600 text-xs">{r.domain || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${getRiskLevelColor(inScore)}`}>
                        {inScore} · {t(`riskLevels.${getRiskLevelLabel(inScore)}`)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${getRiskLevelColor(resScore)}`}>
                        {resScore} · {t(`riskLevels.${getRiskLevelLabel(resScore)}`)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-600 max-w-[120px] truncate">{r.riskOwner || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${statusColors[r.status]}`}>
                        {t(`riskRegister.statuses.${r.status}`)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex gap-2 flex-wrap">
                        <button onClick={() => openEdit(r)} className="text-brand-600 hover:text-brand-800 text-xs font-medium">
                          {t('common.edit')}
                        </button>
                        <button onClick={() => openInWindow(r)} className="text-brand-600 hover:text-brand-800 text-xs font-medium">
                          {t('riskRegister.openInWindow')}
                        </button>
                        <Link to={`/risks/${r.id}`} className="text-brand-600 hover:text-brand-800 text-xs font-medium">
                          {t('riskRegister.openPage')}
                        </Link>
                        <button onClick={() => setDeleteConfirm(r.id)} className="text-red-600 hover:text-red-800 text-xs font-medium">
                          {t('common.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </>
      )}

      {pageMode && !editingId && (
        <div className="text-center py-16 bg-white rounded-xl shadow-sm border border-gray-200">
          <p className="text-gray-500 mb-3">{t('riskRegister.riskNotFound')}</p>
          <Link to="/risks" className="text-sm text-brand-600 font-medium">{t('riskRegister.backToRegister')}</Link>
        </div>
      )}

      {deleteConfirm && !pageMode && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 shadow-xl max-w-sm w-full mx-4">
            <p className="text-gray-900 font-medium mb-4">{t('riskRegister.deleteConfirm')}</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">
                {t('common.cancel')}
              </button>
              <button
                onClick={() => { deleteRisk(deleteConfirm); setDeleteConfirm(null); }}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700"
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {(showForm || (pageMode && editingId)) && (
        <div className={pageMode
          ? 'w-full'
          : 'fixed inset-0 bg-black/40 flex items-start justify-center z-50 overflow-hidden p-4 pt-8'}>
          <div className={pageMode
            ? 'bg-white rounded-xl border border-gray-200 shadow-sm max-w-4xl w-full max-h-[calc(100vh-6rem)] flex flex-col overflow-hidden'
            : 'bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden'}>
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 shrink-0 bg-white">
              <div className="min-w-0">
                {pageMode && (
                  <Link to="/risks" className="text-xs text-brand-600 hover:text-brand-800 font-medium">
                    ← {t('riskRegister.backToRegister')}
                  </Link>
                )}
                <h3 className="text-lg font-semibold text-gray-900 truncate">
                  {isEditing || pageMode ? t('riskRegister.editRisk') : t('riskRegister.addRisk')}
                  {(form.riskCode || form.title) ? ` · ${form.riskCode || form.title}` : ''}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {editingId && !pageMode && (
                  <button
                    type="button"
                    onClick={() => window.open(`/risks/${editingId}`, '_blank', 'noopener,noreferrer')}
                    className="px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 rounded-lg hover:bg-brand-100"
                  >
                    {t('riskRegister.openInWindow')}
                  </button>
                )}
                {!pageMode && (
                  <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none px-1">&times;</button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-4">
            <form onSubmit={handleSubmit} className="space-y-6" id="risk-card-form">
              {/* 1. Identity */}
              {form.registerType !== 'compliance' && (
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.sectionIdentity')}</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.riskId')}</label>
                    <input type="text" value={form.riskCode} onChange={(e) => setForm({ ...form, riskCode: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.riskTitle')}</label>
                    <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" required placeholder={t('riskRegister.titlePlaceholder')} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.company')}</label>
                    <select value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      <option value="">—</option>
                      {companyNames.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.businessUnit')}</label>
                    <select value={form.businessUnit} onChange={(e) => setForm({ ...form, businessUnit: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      <option value="">—</option>
                      {RISK_BUSINESS_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.category')}</label>
                    <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      <option value="">—</option>
                      {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.domain')}</label>
                    <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      <option value="">—</option>
                      {RISK_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.status')}</label>
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as RiskStatus })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      {(Object.keys(t('riskRegister.statuses', { returnObjects: true }) as object)).map((s) => (
                        <option key={s} value={s}>{t(`riskRegister.statuses.${s}`)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.riskOwner')}</label>
                    <AssigneeInput value={form.riskOwner} onChange={riskOwner => setForm({ ...form, riskOwner })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.technicalOwner')}</label>
                    <AssigneeInput value={form.technicalOwner} onChange={technicalOwner => setForm({ ...form, technicalOwner })} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.created')}</label>
                    <input type="date" value={form.createdDate} onChange={(e) => setForm({ ...form, createdDate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.lastAssessment')}</label>
                    <input type="date" value={form.lastAssessment} onChange={(e) => setForm({ ...form, lastAssessment: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                  </div>
                </div>
              </section>
              )}

              {/* Description statement */}
              {form.registerType !== 'compliance' && (
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.sectionDescription')}</h4>
                <p className="text-xs text-gray-500">{t('riskRegister.descriptionHint')}</p>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.descriptionTemplate')}</label>
                  <select
                    value={form.descriptionTemplate}
                    onChange={(e) => patchDescriptionParts({ descriptionTemplate: e.target.value as RiskDescriptionTemplate })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  >
                    <option value="short">{t('riskRegister.templateShort')}</option>
                    <option value="formal">{t('riskRegister.templateFormal')}</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.businessImpact')}</label>
                    <input
                      type="text"
                      value={form.businessImpact}
                      onChange={(e) => patchDescriptionParts({ businessImpact: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      placeholder="<Business Impact>"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.assets')}</label>
                    <input
                      type="text"
                      value={form.assets}
                      onChange={(e) => patchDescriptionParts({ assets: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      placeholder="<Asset>"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.threat')}</label>
                    <input
                      type="text"
                      value={form.threat}
                      onChange={(e) => patchDescriptionParts({ threat: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      placeholder="<Threat>"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.vulnerability')}</label>
                    <input
                      type="text"
                      value={form.vulnerability}
                      onChange={(e) => patchDescriptionParts({ vulnerability: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      placeholder="<Vulnerability>"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('riskRegister.composedDescription')}</label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-gray-50"
                    rows={3}
                  />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, description: formatRiskDescription(f) }))}
                    className="mt-1 text-xs text-brand-600 hover:text-brand-800 font-medium"
                  >
                    {t('riskRegister.rebuildDescription')}
                  </button>
                </div>
              </section>
              )}

              {/* 2. Inherent */}
              {form.registerType !== 'compliance' && (
              <section>
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1 mb-3">{t('riskRegister.inherentAssessment')}</h4>
                <p className="text-xs text-gray-500 mb-3">{t('riskRegister.scoreFormula')}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <LikertRow scale="general" label={`${t('riskRegister.likelihood')} (1–5)`} value={form.inherentLikelihood} onChange={(v) => setForm({ ...form, inherentLikelihood: v })} />
                    <LikertRow scale="general" label={`${t('riskRegister.impact')} (1–5)`} value={form.inherentImpact} onChange={(v) => setForm({ ...form, inherentImpact: v })} />
                  </div>
                  <ScoreTable likelihood={form.inherentLikelihood} impact={form.inherentImpact} t={(k) => t(k)} />
                </div>
              </section>
              )}

              {/* 3. Existing controls */}
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.existingControls')}</h4>
                <p className="text-xs text-gray-500">{t('riskRegister.existingControlsHint')}</p>
                <div className="relative">
                  <input
                    type="text"
                    value={controlQuery}
                    onChange={(e) => setControlQuery(e.target.value)}
                    placeholder={t('riskRegister.searchControls')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  {controlQuery.trim() && controlSuggestions.length > 0 && (
                    <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {controlSuggestions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => addExistingFromRepo(c.id)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-brand-50 border-b border-gray-50 last:border-0"
                        >
                          <span className="font-mono text-brand-700">{c.controlCode || '—'}</span>
                          <span className="text-gray-700 ml-2">{c.title}</span>
                          <span className="text-gray-400 ml-2">{c.framework}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button type="button" onClick={addExistingManual} className="text-xs text-brand-600 hover:text-brand-800 font-medium">
                  + {t('riskRegister.addManualControl')}
                </button>
                {form.existingControls.length > 0 && (
                  <div className="space-y-2">
                    {form.existingControls.map((ec, idx) => (
                      <div key={ec.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start bg-gray-50 rounded-lg p-2">
                        <input
                          className="md:col-span-2 px-2 py-1.5 border border-gray-300 rounded text-xs font-mono"
                          placeholder={t('riskRegister.controlCode')}
                          value={ec.controlCode || ''}
                          onChange={(e) => setForm({
                            ...form,
                            existingControls: form.existingControls.map((x, i) => i === idx ? { ...x, controlCode: e.target.value } : x),
                          })}
                        />
                        <input
                          className="md:col-span-4 px-2 py-1.5 border border-gray-300 rounded text-xs"
                          placeholder={t('riskRegister.controlTitle')}
                          value={ec.title}
                          onChange={(e) => setForm({
                            ...form,
                            existingControls: form.existingControls.map((x, i) => i === idx ? { ...x, title: e.target.value } : x),
                          })}
                        />
                        <select
                          className="md:col-span-3 px-2 py-1.5 border border-gray-300 rounded text-xs"
                          value={ec.framework || ''}
                          onChange={(e) => setForm({
                            ...form,
                            existingControls: form.existingControls.map((x, i) => i === idx ? { ...x, framework: e.target.value } : x),
                          })}
                        >
                          <option value="">—</option>
                          {ALL_FRAMEWORKS.map((f) => <option key={f.name} value={f.name}>{f.shortName}</option>)}
                        </select>
                        <input
                          className="md:col-span-2 px-2 py-1.5 border border-gray-300 rounded text-xs"
                          placeholder={t('riskRegister.notes')}
                          value={ec.notes || ''}
                          onChange={(e) => setForm({
                            ...form,
                            existingControls: form.existingControls.map((x, i) => i === idx ? { ...x, notes: e.target.value } : x),
                          })}
                        />
                        <button
                          type="button"
                          className="md:col-span-1 text-red-600 text-xs"
                          onClick={() => setForm({ ...form, existingControls: form.existingControls.filter((_, i) => i !== idx) })}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Mitigations */}
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.mitigationSection')}</h4>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <span>{t('riskRegister.mitigationAction')}?</span>
                  <select
                    value={form.mitigationsEnabled ? 'yes' : 'no'}
                    onChange={(e) => setForm({ ...form, mitigationsEnabled: e.target.value === 'yes' })}
                    className="px-2 py-1 border border-gray-300 rounded text-sm"
                  >
                    <option value="no">{t('common.no')}</option>
                    <option value="yes">{t('common.yes')}</option>
                  </select>
                </label>
                {form.mitigationsEnabled && (
                  <>
                    <p className="text-xs text-gray-500">{t('riskRegister.mitigationHint')}</p>
                    <div className="relative">
                      <input
                        type="text"
                        value={mitigationQuery}
                        onChange={(e) => setMitigationQuery(e.target.value)}
                        placeholder={t('riskRegister.searchControls')}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      />
                      {mitigationQuery.trim() && mitigationSuggestions.length > 0 && (
                        <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                          {mitigationSuggestions.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => addMitigationFromRepo(c.id)}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-brand-50 border-b border-gray-50 last:border-0"
                            >
                              <span className="font-mono text-brand-700">{c.controlCode || '—'}</span>
                              <span className="text-gray-700 ml-2">{c.title}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button type="button" onClick={addMitigationManual} className="text-xs text-brand-600 hover:text-brand-800 font-medium">
                      + {t('riskRegister.addManualMitigation')}
                    </button>
                    <div className="space-y-3">
                      {form.mitigations.map((m, idx) => (
                        <div key={m.id} className="border border-gray-200 rounded-lg p-3 space-y-2 bg-amber-50/40">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-medium text-gray-600">
                              {m.source === 'repository' ? t('riskRegister.fromRepository') : t('riskRegister.manual')}
                              {m.controlCode ? ` · ${m.controlCode}` : ''}
                            </span>
                            <button
                              type="button"
                              className="text-red-600 text-xs"
                            >
                              {t('common.delete')}
                            </button>
                          </div>
                          <input
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            placeholder={t('riskRegister.mitigationTitle')}
                            value={m.title}
                            onChange={(e) => setForm({
                              ...form,
                              mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, title: e.target.value } : x),
                            })}
                          />
                          <textarea
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                            rows={2}
                            placeholder={t('common.description')}
                            value={m.description}
                            onChange={(e) => setForm({
                              ...form,
                              mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, description: e.target.value } : x),
                            })}
                          />
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">{t('riskRegister.timeline')}</label>
                              <input
                                type="date"
                                className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                                value={m.dueDate}
                                onChange={(e) => setForm({
                                  ...form,
                                  mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, dueDate: e.target.value } : x),
                                })}
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">{t('riskRegister.status')}</label>
                              <select
                                className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                                value={m.status}
                                onChange={(e) => setForm({
                                  ...form,
                                  mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, status: e.target.value as TaskStatus } : x),
                                })}
                              >
                                {(Object.keys(t('tasks.statuses', { returnObjects: true }) as object)).map((s) => (
                                  <option key={s} value={s}>{t(`tasks.statuses.${s}`)}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">{t('riskRegister.owner')}</label>
                              <AssigneeInput
                                className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                                value={m.owner}
                                onChange={owner => setForm({
                                  ...form,
                                  mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, owner, owners: owner ? [owner, ...(x.owners || []).filter((v) => v !== owner)] : x.owners } : x),
                                })}
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <input
                              type="text"
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                              placeholder="Додаткові виконавці (через кому)"
                              value={(m.owners || []).join(', ')}
                              onChange={(e) => setForm({
                                ...form,
                                mitigations: form.mitigations.map((x, i) => i === idx ? {
                                  ...x,
                                  owners: e.target.value.split(',').map((v) => v.trim()).filter(Boolean),
                                } : x),
                              })}
                            />
                            <input
                              type="text"
                              className="w-full px-2 py-1.5 border border-gray-300 rounded text-sm"
                              placeholder="Підрозділ-виконавець"
                              value={m.department || ''}
                              onChange={(e) => setForm({
                                ...form,
                                mitigations: form.mitigations.map((x, i) => i === idx ? { ...x, department: e.target.value } : x),
                              })}
                            />
                          </div>
                          {m.taskId && (
                            <p className="text-xs text-emerald-700">{t('riskRegister.linkedTask')}: {m.taskId.slice(0, 8)}…</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>

              {/* 5. Framework mapping */}
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.frameworkMapping')}</h4>
                <p className="text-xs text-gray-500">{t('riskRegister.frameworkMappingHint')}</p>
                <button type="button" onClick={addMapping} className="text-xs text-brand-600 hover:text-brand-800 font-medium">
                  + {t('riskRegister.addMapping')}
                </button>
                {form.frameworkMappings.length > 0 && (
                  <div className="space-y-2">
                    <div className="hidden md:grid grid-cols-12 gap-2 text-xs font-medium text-gray-500 px-1">
                      <span className="col-span-5">{t('riskRegister.framework')}</span>
                      <span className="col-span-6">{t('riskRegister.requirement')}</span>
                    </div>
                    {form.frameworkMappings.map((m, idx) => (
                      <div key={m.id} className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <select
                          className="md:col-span-5 px-2 py-1.5 border border-gray-300 rounded text-sm"
                          value={m.framework}
                          onChange={(e) => setForm({
                            ...form,
                            frameworkMappings: form.frameworkMappings.map((x, i) => i === idx ? { ...x, framework: e.target.value } : x),
                          })}
                        >
                          <option value="">—</option>
                          {ALL_FRAMEWORKS.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
                          <option value="NIS2">NIS2</option>
                          <option value="CRA">CRA</option>
                          <option value="CIS Controls">CIS Controls</option>
                          <option value="NIST CSF">NIST CSF</option>
                        </select>
                        <input
                          className="md:col-span-6 px-2 py-1.5 border border-gray-300 rounded text-sm"
                          placeholder="e.g. A.8.16"
                          value={m.requirement}
                          onChange={(e) => setForm({
                            ...form,
                            frameworkMappings: form.frameworkMappings.map((x, i) => i === idx ? { ...x, requirement: e.target.value } : x),
                          })}
                        />
                        <button
                          type="button"
                          className="md:col-span-1 text-red-600 text-sm"
                          onClick={() => setForm({ ...form, frameworkMappings: form.frameworkMappings.filter((_, i) => i !== idx) })}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 6. Residual */}
              {form.registerType !== 'compliance' && (
              <section>
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1 mb-3">{t('riskRegister.residualAssessment')}</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <LikertRow scale="general" label={`${t('riskRegister.likelihood')} (1–5)`} value={form.residualLikelihood} onChange={(v) => setForm({ ...form, residualLikelihood: v })} />
                    <LikertRow scale="general" label={`${t('riskRegister.impact')} (1–5)`} value={form.residualImpact} onChange={(v) => setForm({ ...form, residualImpact: v })} />
                  </div>
                  <ScoreTable likelihood={form.residualLikelihood} impact={form.residualImpact} t={(k) => t(k)} />
                </div>
              </section>
              )}

              {/* 7. Acceptance */}
              {form.registerType !== 'compliance' && (
              <section className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">{t('riskRegister.riskAcceptance')}</h4>
                <div className="overflow-hidden rounded-lg border border-gray-200">
                  <table className="w-full text-sm">
                    <tbody>
                      <tr className="border-b border-gray-100">
                        <td className="py-2 px-3 text-gray-500 w-40">{t('riskRegister.accepted')}</td>
                        <td className="py-2 px-3">
                          <select
                            value={form.acceptance.accepted ? 'yes' : 'no'}
                            onChange={(e) => setForm({
                              ...form,
                              acceptance: { ...form.acceptance, accepted: e.target.value === 'yes' },
                              status: e.target.value === 'yes' ? 'accepted' : form.status,
                            })}
                            className="px-2 py-1 border border-gray-300 rounded text-sm"
                          >
                            <option value="no">{t('common.no')}</option>
                            <option value="yes">{t('common.yes')}</option>
                          </select>
                        </td>
                      </tr>
                      <tr className="border-b border-gray-100">
                        <td className="py-2 px-3 text-gray-500">{t('riskRegister.acceptedBy')}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={form.acceptance.acceptedBy}
                            onChange={(e) => setForm({ ...form, acceptance: { ...form.acceptance, acceptedBy: e.target.value } })}
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                            placeholder="CISO"
                          />
                        </td>
                      </tr>
                      <tr className="border-b border-gray-100">
                        <td className="py-2 px-3 text-gray-500">{t('riskRegister.expiration')}</td>
                        <td className="py-2 px-3">
                          <input
                            type="date"
                            value={form.acceptance.expiration}
                            onChange={(e) => setForm({ ...form, acceptance: { ...form.acceptance, expiration: e.target.value } })}
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                          />
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-gray-500">{t('riskRegister.exception')}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={form.acceptance.exception}
                            onChange={(e) => setForm({ ...form, acceptance: { ...form.acceptance, exception: e.target.value } })}
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                            placeholder="EXC-0012"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {form.registerType === 'compliance' && (
                <section className="space-y-4">
                  <h4 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-1">Картка комплаєнс-ризику / інциденту КР</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Реєстраційний номер інциденту КР *</label>
                      <input required type="text" value={form.riskCode} onChange={(e) => setForm({ ...form, riskCode: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Назва ризику</label>
                      <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Дата реєстрації (Комплаєнс) *</label>
                      <input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.createdDate} onChange={(e) => { const date = e.target.value; setForm({ ...form, createdDate: date, riskCode: isEditing ? form.riskCode : nextComplianceRiskCode(risks, date) }); }} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Дата виявлення повідомлювачем *</label>
                      <input required type="date" max={form.createdDate || new Date().toISOString().slice(0, 10)} value={form.discoveryDate} onChange={(e) => setForm({ ...form, discoveryDate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Дата виникнення інциденту</label>
                      <input type="date" max={form.discoveryDate || form.createdDate} value={form.occurrenceDate} onChange={(e) => setForm({ ...form, occurrenceDate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Повідомлювачі ДКК про інцидент *</label>
                      <select required value={form.businessUnit} onChange={(e) => setForm({ ...form, businessUnit: e.target.value, nbuFlag: e.target.value === 'НБУ' ? true : form.nbuFlag })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option>
                        {[...RISK_BUSINESS_UNITS, 'НБУ', 'ДПС', 'Мінфін', 'Інше'] .map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Категорія КР *</label>
                      <select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value, complianceSubcategory: '' })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option>
                        {COMPLIANCE_RISK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Підкатегорія КР *</label>
                      <select required value={form.complianceSubcategory} onChange={(e) => setForm({ ...form, complianceSubcategory: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option>
                        {(COMPLIANCE_RISK_SUBCATEGORIES[form.category] || []).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Процес *</label>
                      <select required value={form.process} onChange={(e) => setForm({ ...form, process: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option>
                        {COMPLIANCE_RISK_PROCESSES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Статус інциденту *</label>
                      <select required value={form.status === 'closed' ? 'closed' : 'open'} onChange={(e) => setForm({ ...form, status: e.target.value as RiskStatus, resolutionDate: e.target.value === 'open' ? '' : form.resolutionDate })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="open">Відкритий</option>
                        <option value="closed">Закритий</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Моніторинг</label>
                      <input type="text" value={form.monitoring} onChange={(e) => setForm({ ...form, monitoring: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Опис інциденту КР *</label>
                    <textarea required rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Метод управління КР *</label>
                      <select required value={form.managementMethod} onChange={(e) => {
                        const accepted = e.target.value === 'Прийняття';
                        setForm({
                          ...form,
                          managementMethod: e.target.value,
                          status: accepted ? 'accepted' : form.status === 'accepted' ? 'open' : form.status,
                          acceptance: { ...form.acceptance, accepted },
                        });
                      }} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option>
                        {COMPLIANCE_MANAGEMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    {form.managementMethod === 'Прийняття' && (
                      <>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Хто прийняв ризик *</label>
                          <AssigneeInput value={form.acceptance.acceptedBy} onChange={(acceptedBy) => setForm({ ...form, acceptance: { ...form.acceptance, acceptedBy } })} />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Термін прийняття *</label>
                          <input required type="date" min={form.createdDate} value={form.acceptance.expiration} onChange={(e) => setForm({ ...form, acceptance: { ...form.acceptance, accepted: true, expiration: e.target.value } })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Номер винятку / рішення</label>
                          <input type="text" value={form.acceptance.exception} onChange={(e) => setForm({ ...form, acceptance: { ...form.acceptance, accepted: true, exception: e.target.value } })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="EXC-0012" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Причина прийняття ризику *</label>
                          <textarea required rows={2} value={form.managementReason} onChange={(e) => setForm({ ...form, managementReason: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                        </div>
                      </>
                    )}
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={form.operationalRiskRegistered} onChange={(e) => setForm({ ...form, operationalRiskRegistered: e.target.checked })} /> Реєстрація в базі подій ОР
                    </label>
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={form.nbuFlag} onChange={(e) => setForm({ ...form, nbuFlag: e.target.checked })} /> Ознака «НБУ»
                    </label>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Дата вирішення / закриття *</label>
                      <input required={form.status === 'closed'} disabled={form.status !== 'closed'} type="date" min={form.createdDate} value={form.resolutionDate} onChange={(e) => setForm({ ...form, resolutionDate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm disabled:bg-gray-100" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Вид втрат *</label>
                      <select required value={form.lossType} onChange={(e) => setForm({ ...form, lossType: e.target.value as '' | 'potential' | 'real' })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                        <option value="">—</option><option value="potential">Потенційні</option><option value="real">Реальні</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Сума втрат / Вплив (1–4) *</label>
                      <LikertRow scale="compliance" label="Рівень втрат" value={form.inherentImpact} onChange={(v) => setForm({ ...form, inherentImpact: v })} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Ймовірність реалізації (1–4) *</label>
                      <LikertRow label="Ймовірність" value={form.inherentLikelihood} onChange={(v) => setForm({ ...form, inherentLikelihood: v })} />
                    </div>
                  </div>

                  {(() => {
                    const inherentScore = form.inherentLikelihood * form.inherentImpact;
                    const residualScore = complianceResidualScore(inherentScore, form.controlLevel);
                    const inherent = complianceRiskLabel(inherentScore);
                    const residual = complianceRiskLabel(residualScore);
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="p-3 rounded-lg border"><div className="text-xs text-gray-500">Рівень вхідного КР</div><span className={`inline-block mt-1 px-2 py-1 rounded text-sm ${inherent.color}`}>{inherent.label}</span></div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Рівень контролю КР (1–4)</label>
                                                                                                                                                                                                                                                                                                                                                                                                                                     <LikertRow scale="compliance" label="Рівень контролю" value={form.controlLevel} onChange={(v) => setForm({ ...form, controlLevel: v })} />
                        </div>
                        <div className="p-3 rounded-lg border"><div className="text-xs text-gray-500">Рівень залишкового КР</div><span className={`inline-block mt-1 px-2 py-1 rounded text-sm ${residual.color}`}>{residual.label}</span></div>
                      </div>
                    );
                  })()}
                  <RiskMatrix4x4 likelihood={form.inherentLikelihood} impact={form.inherentImpact} />

                  <div className="rounded-lg border border-gray-200 p-3 space-y-3">
                    <h5 className="text-sm font-semibold text-gray-800">Переоцінка КР</h5>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Підстава переоцінки *</label>
                        <textarea required rows={2} value={form.reassessmentReason} onChange={(e) => setForm({ ...form, reassessmentReason: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Дата переоцінки *</label>
                        <input required type="date" min={form.createdDate} max={new Date().toISOString().slice(0, 10)} value={form.reassessmentDate} onChange={(e) => setForm({ ...form, reassessmentDate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                      </div>
                    </div>
                    {(() => {
                      const reassessmentScore = form.reassessmentLikelihood * form.reassessmentImpact;
                      const reassessmentResidual = complianceResidualScore(reassessmentScore, form.reassessmentControlLevel);
                      const reassessmentLevel = complianceRiskLabel(reassessmentResidual);
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <LikertRow scale="compliance" label="Ймовірність після переоцінки" value={form.reassessmentLikelihood} onChange={(v) => setForm({ ...form, reassessmentLikelihood: v })} />
                          <LikertRow scale="compliance" label="Вплив після переоцінки" value={form.reassessmentImpact} onChange={(v) => setForm({ ...form, reassessmentImpact: v })} />
                          <LikertRow scale="compliance" label="Рівень контролю після переоцінки" value={form.reassessmentControlLevel} onChange={(v) => setForm({ ...form, reassessmentControlLevel: v })} />
                          <div className="md:col-span-3 p-3 rounded-lg border bg-white"><span className="text-xs text-gray-500">Рівень після переоцінки: </span><span className={`inline-block px-2 py-1 rounded text-sm ${reassessmentLevel.color}`}>{reassessmentLevel.label}</span></div>
                          <RiskMatrix4x4 likelihood={form.reassessmentLikelihood} impact={form.reassessmentImpact} />
                        </div>
                      );
                    })()}
                    {Array.isArray(form.reassessments) && form.reassessments.length > 0 && (
                      <div className="border-t pt-3 space-y-2">
                        <div className="text-xs font-semibold text-gray-600">Історія переоцінок</div>
                        {form.reassessments.map((item) => (
                          <div key={item.id} className="grid grid-cols-2 md:grid-cols-5 gap-2 rounded border border-gray-100 p-2 text-xs">
                            <span>{item.reassessmentDate}</span><span>Ймовірність: {item.likelihood}</span><span>Вплив: {item.impact}</span><span>Контроль: {item.controlLevel}</span>
                            <span className="md:col-span-5 text-gray-600">{item.reason}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input type="checkbox" checked={form.confidential} onChange={(e) => setForm({ ...form, confidential: e.target.checked })} /> Конфіденційно
                    </label>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Коментар</label>
                      <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Вкладення</label>
                                       <input type="file" multiple accept=".msg,.pdf,.doc,.docx,.xls,.xlsx,image/*" onChange={(e) => setPendingAttachments(Array.from(e.target.files || []))} className="block w-full text-sm text-gray-600" />
                    {pendingAttachments.length > 0 && <p className="text-xs text-gray-500 mt-1">Обрано: {pendingAttachments.map((f) => f.name).join(', ')}</p>}
                  </div>
                </section>
              )}

              <div className="flex justify-end gap-3 pt-2 sticky bottom-0 bg-white pb-1">
                <button
                  type="button"
                  onClick={() => {
                    if (pageMode) navigate('/risks');
                    else setShowForm(false);
                  }}
                  className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
                >
                  {t('common.cancel')}
                </button>
                <button type="submit" className="px-4 py-2 text-sm bg-brand-600 text-white rounded-lg hover:bg-brand-700">
                  {isEditing || pageMode ? t('common.save') : t('common.add')}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
