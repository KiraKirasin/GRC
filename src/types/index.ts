// --- Risk Management ---

export interface RiskCriterion {
  id: number;
  category: string;
  categoryKey: string;
  subcategory: string;
  subcategoryKey: string;
  criterion: string;
  criterionKey: string;
  source: string;
}

export type RiskControlSource = 'manual' | 'repository';

/** Declared early for RiskMitigationAction */
export type TaskStatus = 'completed' | 'in_progress' | 'remaining' | 'due_soon' | 'overdue';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export interface RiskExistingControl {
  id: string;
  source: RiskControlSource;
  controlId?: string;
  controlCode?: string;
  title: string;
  framework?: string;
  notes?: string;
}

export interface RiskMitigationAction {
  id: string;
  source: RiskControlSource;
  controlId?: string;
  controlCode?: string;
  title: string;
  description: string;
  owner: string;
  owners?: string[];
  department?: string;
  dueDate: string;
  status: TaskStatus;
  taskId?: string;
  framework?: string;
}

export interface RiskFrameworkMapping {
  id: string;
  framework: string;
  requirement: string;
}

export interface RiskAcceptance {
  accepted: boolean;
  acceptedBy: string;
  expiration: string;
  exception: string;
}

export const EMPTY_RISK_ACCEPTANCE: RiskAcceptance = {
  accepted: false,
  acceptedBy: '',
  expiration: '',
  exception: '',
};

export type RiskRegisterType = 'general' | 'compliance';

export interface RiskItem {
  id: string;
  /** Display ID e.g. RISK-2026-0001 */
  riskCode: string;
  registerType: RiskRegisterType;
  title: string;
  assets: string;
  category: string;
  domain: string;
  /** Legal entity / company (separate from business unit) */
  company: string;
  businessUnit: string;
  riskOwner: string;
  technicalOwner: string;
  status: RiskStatus;
  createdDate: string;
  lastAssessment: string;
  /** Structured description parts */
  businessImpact: string;
  threat: string;
  vulnerability: string;
  descriptionTemplate: RiskDescriptionTemplate;
  /** Composed statement from template + parts */
  description: string;
  inherentLikelihood: number;
  inherentImpact: number;
  residualLikelihood: number;
  residualImpact: number;
  existingControls: RiskExistingControl[];
  mitigationsEnabled: boolean;
  mitigations: RiskMitigationAction[];
  frameworkMappings: RiskFrameworkMapping[];
  acceptance: RiskAcceptance;
  notes: string;
  // Compliance-risk incident card fields
  discoveryDate: string;
  occurrenceDate: string;
  complianceSubcategory: string;
  process: string;
  managementMethod: string;
  managementReason: string;
  operationalRiskRegistered: boolean;
  nbuFlag: boolean;
  resolutionDate: string;
  lossType: 'potential' | 'real' | '';
  controlLevel: number;
  reassessmentReason: string;
  reassessmentDate: string;
  reassessmentLikelihood: number;
  reassessmentImpact: number;
  reassessmentControlLevel: number;
  reassessments?: Array<{ id: string; reassessmentDate: string; likelihood: number; impact: number; controlLevel: number; reason: string }>;
  confidential: boolean;
  monitoring: string;
  attachments: RiskAttachmentMeta[];
  /** Legacy criteria-matrix link (optional) */
  criterionId?: number;
  /** @deprecated use riskOwner */
  owner?: string;
  /** @deprecated use mitigations */
  treatmentPlan?: string;
  createdAt: string;
  updatedAt: string;
}

export type RiskStatus = 'identified' | 'assessing' | 'mitigating' | 'accepted' | 'monitoring' | 'open' | 'closed';

export type RiskDescriptionTemplate = 'short' | 'formal';

export const RISK_BUSINESS_UNITS = [
  'IT',
  'Security',
  'Risk',
  'Compliance',
  'Operations',
  'Finance',
  'HR',
  'Product',
  'All',
] as const;

export const RISK_CATEGORIES = [
  'Application Security',
  'Infrastructure',
  'Data Protection',
  'Identity & Access',
  'Third-Party',
  'Operational',
  'Compliance',
  'Other',
] as const;

export const RISK_DOMAINS = [
  'AI Security',
  'Cloud Security',
  'Cybersecurity',
  'Privacy',
  'ICT Risk',
  'Business Continuity',
  'Other',
] as const;

export function genRiskEntityId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function nextRiskCode(existing: { riskCode?: string }[]): string {
  const year = new Date().getFullYear();
  const prefix = `RISK-${year}-`;
  let max = 0;
  for (const r of existing) {
    const code = r.riskCode || '';
    if (!code.startsWith(prefix)) continue;
    const n = Number(code.slice(prefix.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function formatRiskDescription(input: {
  businessImpact?: string;
  assets?: string;
  threat?: string;
  vulnerability?: string;
  descriptionTemplate?: RiskDescriptionTemplate;
}): string {
  const bi = (input.businessImpact || '').trim() || '<Business Impact>';
  const asset = (input.assets || '').trim() || '<Asset>';
  const threat = (input.threat || '').trim() || '<Threat>';
  const vuln = (input.vulnerability || '').trim() || '<Vulnerability>';
  if (input.descriptionTemplate === 'formal') {
    return `There is a risk of ${bi} affecting ${asset} in the event that ${threat} exploits ${vuln}.`;
  }
  return `Risk of ${bi} in ${asset} if ${threat} exploits ${vuln}.`;
}

export function normalizeRiskItem(raw: Partial<RiskItem> & { id?: string }): RiskItem {
  const now = new Date().toISOString();
  const createdAt = raw.createdAt || now;
  const acceptance = {
    ...EMPTY_RISK_ACCEPTANCE,
    ...(raw.acceptance || {}),
  };
  const businessImpact = raw.businessImpact || '';
  const assets = raw.assets || '';
  const threat = raw.threat || '';
  const vulnerability = raw.vulnerability || '';
  const descriptionTemplate: RiskDescriptionTemplate =
    raw.descriptionTemplate === 'formal' ? 'formal' : 'short';
  const description =
    raw.description?.trim() ||
    formatRiskDescription({ businessImpact, assets, threat, vulnerability, descriptionTemplate });
  return {
    id: raw.id || genRiskEntityId(),
    riskCode: raw.riskCode || '',
    registerType: raw.registerType === 'compliance' ? 'compliance' : 'general',
    title: raw.title || '',
    assets,
    category: raw.category || '',
    domain: raw.domain || '',
    company: raw.company || '',
    businessUnit: raw.businessUnit || '',
    riskOwner: raw.riskOwner || raw.owner || '',
    technicalOwner: raw.technicalOwner || '',
    status: raw.status || 'identified',
    createdDate: raw.createdDate || createdAt.slice(0, 10),
    lastAssessment: raw.lastAssessment || '',
    businessImpact,
    threat,
    vulnerability,
    descriptionTemplate,
    description,
    inherentLikelihood: Number(raw.inherentLikelihood) || 1,
    inherentImpact: Number(raw.inherentImpact) || 1,
    residualLikelihood: Number(raw.residualLikelihood) || 1,
    residualImpact: Number(raw.residualImpact) || 1,
    existingControls: Array.isArray(raw.existingControls) ? raw.existingControls : [],
    mitigationsEnabled: Boolean(raw.mitigationsEnabled),
    mitigations: Array.isArray(raw.mitigations) ? raw.mitigations : [],
    frameworkMappings: Array.isArray(raw.frameworkMappings) ? raw.frameworkMappings : [],
    acceptance,
    notes: raw.notes || raw.treatmentPlan || '',
    // Compliance-risk incident card fields
    discoveryDate: raw.discoveryDate || '',
    occurrenceDate: raw.occurrenceDate || '',
    complianceSubcategory: raw.complianceSubcategory || '',
    process: raw.process || '',
    managementMethod: raw.managementMethod || '',
    managementReason: raw.managementReason || '',
    operationalRiskRegistered: Boolean(raw.operationalRiskRegistered),
    nbuFlag: Boolean(raw.nbuFlag),
    resolutionDate: raw.resolutionDate || '',
    lossType: raw.lossType === 'potential' || raw.lossType === 'real' ? raw.lossType : '',
    controlLevel: Number(raw.controlLevel) >= 1 && Number(raw.controlLevel) <= 4 ? Number(raw.controlLevel) : 1,
    reassessmentReason: raw.reassessmentReason || '',
    reassessmentDate: raw.reassessmentDate || '',
    reassessmentLikelihood: Number(raw.reassessmentLikelihood) >= 1 && Number(raw.reassessmentLikelihood) <= 4 ? Number(raw.reassessmentLikelihood) : 1,
    reassessmentImpact: Number(raw.reassessmentImpact) >= 1 && Number(raw.reassessmentImpact) <= 4 ? Number(raw.reassessmentImpact) : 1,
    reassessmentControlLevel: Number(raw.reassessmentControlLevel) >= 1 && Number(raw.reassessmentControlLevel) <= 4 ? Number(raw.reassessmentControlLevel) : 1,
    reassessments: Array.isArray(raw.reassessments) ? raw.reassessments : [],
    confidential: Boolean(raw.confidential),
    monitoring: raw.monitoring || '',
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments.map((item: unknown, index: number) => {
          if (typeof item === 'string') return { id: `legacy-${index}`, name: item, storedName: '', size: 0, mimeType: '', uploadedAt: '' };
          if (item && typeof item === 'object') {
            const attachment = item as Record<string, unknown>;
            return {
              id: String(attachment.id || `attachment-${index}`),
              evidenceId: attachment.evidenceId ? String(attachment.evidenceId) : undefined,
              name: String(attachment.name || attachment.filename || 'Вкладення'),
              storedName: String(attachment.storedName || ''),
              size: Number(attachment.size || 0),
              mimeType: String(attachment.mimeType || attachment.type || ''),
              uploadedAt: String(attachment.uploadedAt || ''),
            };
          }
          return { id: `attachment-${index}`, name: 'Вкладення', storedName: '', size: 0, mimeType: '', uploadedAt: '' };
        })
      : [],
    criterionId: raw.criterionId,
    createdAt,
    updatedAt: raw.updatedAt || createdAt,
  };
}

// --- Tasks ---

export interface GRCTask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  framework: string;
  category: string;
  assignee: string;
  dueDate: string;
  /** Links mitigation action from a project control */
  sourceProjectId?: string;
  sourceControlId?: string;
  sourceControlCode?: string;
  /** Links mitigation action from a risk card */
  sourceRiskId?: string;
  sourceRiskCode?: string;
  createdAt: string;
  updatedAt: string;
}

// --- Controls ---

export type {
  ImplementationStatus, EvidenceStatus, DesignAssessment,
  OperatingEffectiveness, OverallControlStatus,
} from '../lib/controlStatus';
import type {
  ImplementationStatus, EvidenceStatus, DesignAssessment,
  OperatingEffectiveness, OverallControlStatus,
} from '../lib/controlStatus';

export interface ControlAccess {
  email: string;
  role: 'owner' | 'manager' | 'implementer' | 'reviewer' | 'viewer' | 'approver';
  name: string;
  addedAt: string;
}

export interface GRCControl {
  id: string;
  controlCode?: string;
  title: string;
  description: string;
  framework: string;
  category: string;
  status: ControlStatus;
  implementationStatus?: ImplementationStatus;
  evidenceStatus?: EvidenceStatus;
  designAssessment?: DesignAssessment;
  operatingEffectiveness?: OperatingEffectiveness;
  overallStatus?: OverallControlStatus;
  owner: string;
  evidence: string[];
  evidenceLinks: string[];
  attachments: string[];
  controlDesign: string;
  source: string;
  accessList: ControlAccess[];
  lastReviewed: string;
  createdAt: string;
  updatedAt: string;
} 

export type ControlStatus = 'implemented' | 'in_progress' | 'pending' | 'not_applicable';

export const CONTROL_FRAMEWORKS = [
  { name: 'NBU Resolution №95', shortName: 'НБУ №95', color: 'bg-brand-500' },
  { name: 'NBU Resolution №187', shortName: 'НБУ №187', color: 'bg-violet-500' },
  { name: 'NBU Resolution №143', shortName: 'НБУ №143', color: 'bg-blue-500' },
  { name: 'PCI DSS 4.0', shortName: 'PCI DSS', color: 'bg-pink-500' },
  { name: 'ISO 27001', shortName: 'ISO 27001', color: 'bg-emerald-500' },
  { name: 'Enterprise Control Library', shortName: 'ECL', color: 'bg-indigo-500' },
  { name: 'GDPR', shortName: 'GDPR', color: 'bg-orange-500' },
];

// --- Policies ---

export interface Policy {
  id: string;
  company: CompanyName;
  title: string;
  version: string;
  status: PolicyStatus;
  framework: string;
  owner: string;
  description: string;
  lastReviewed: string;
  links: string[];
  attachments: ControlAttachment[];
  createdAt: string;
  updatedAt: string;
}

export type PolicyStatus = 'published' | 'in_review' | 'draft' | 'archived';

// --- Documents ---

export interface GRCDocumentFile {
  name: string;
  size: number;
  type: string;
}

export interface GRCDocument {
  id: string;
  company: CompanyName;
  title: string;
  type: DocumentType;
  framework: string;
  status: 'active' | 'archived';
  files: GRCDocumentFile[];
  links: string[];
  uploadedAt: string;
  updatedAt: string;
}

export type DocumentType = 'procedure' | 'standard' | 'evidence' | 'report' | 'certificate' | 'policy' | 'other';

// --- Framework Progress ---

export interface FrameworkProgress {
  name: string;
  total: number;
  completed: number;
  color: string;
}

// --- Automated Checks ---

export interface AutomatedCheck {
  id: string;
  name: string;
  status: 'passed' | 'failed' | 'error';
  framework: string;
  lastRun: string;
  details: string;
}

// --- Roadmap Milestones ---

export interface Milestone {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  status: 'not_started' | 'in_progress' | 'completed' | 'delayed';
  framework: string;
  progress: number;
}

// --- Integration ---

export interface ConnectorConfig {
  // AWS
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  awsRegion?: string;
  awsRoleArn?: string;
  // GitHub
  githubToken?: string;
  githubOrganization?: string;
  githubRepository?: string;
  // GitLab
  gitlabToken?: string;
  gitlabUrl?: string;
  gitlabProjectId?: string;
  // MS 365
  m365TenantId?: string;
  m365ClientId?: string;
  m365ClientSecret?: string;
  // Azure
  azureTenantId?: string;
  azureSubscriptionId?: string;
  azureClientId?: string;
  azureClientSecret?: string;
  // Jira
  jiraUrl?: string;
  jiraUsername?: string;
  jiraApiToken?: string;
  jiraProject?: string;
  // Google Spaces / Google Workspace
  googleSpacesServiceAccount?: string;
  googleSpacesDomain?: string;
  // GCP
  gcpProjectId?: string;
  gcpServiceAccountKey?: string;
  gcpRegion?: string;
}

export type ConnectorType =
  | 'aws'
  | 'github'
  | 'gitlab'
  | 'm365'
  | 'azure'
  | 'jira'
  | 'google_spaces'
  | 'gcp';

export type IntegrationStatus = 'connected' | 'disconnected' | 'error' | 'configuring';

export interface Integration {
  id: string;
  name: string;
  type: string;
  connectorType: ConnectorType;
  status: IntegrationStatus;
  config: ConnectorConfig;
  lastSync: string;
  lastError?: string;
  version?: string;
}

// --- GRC Copilot ---

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

// --- Project / Engagement ---

export type ProjectType =
  | 'audit'
  | 'implementation'
  | 'annual_review'
  | 'gap_assessment'
  | 'certification'
  | 'nbu_check'
  | 'compliance_campaign'
  | 'remediation'
  | 'incident_post_review'
  | 'third_party_assessment'
  | 're_certification';

export type ProjectStatus =
  | 'created'
  | 'planning'
  | 'scope'
  | 'preparation'
  | 'execution'
  | 'review'
  | 'approval'
  | 'closure'
  | 'lessons_learned';

export interface ProjectScope {
  businessUnits: string[];
  /** @deprecated Prefer ProjectSystem via /api/projects/:id/systems */
  systems: string[];
  /** @deprecated Prefer ProjectAsset via /api/projects/:id/assets */
  assets: string[];
  frameworks: string[];
  controls: string[];
  policies: string[];
  vendors: string[];
}

export type SystemCriticality = 'low' | 'medium' | 'high' | 'critical';

/** Rich system inventory item in project scope */
export interface ProjectSystem {
  id: string;
  projectId: string;
  registrySystemId?: string;
  name: string;
  purpose: string;
  owner: string;
  serverLocation: string;
  techSpecs: string;
  os: string;
  failover: string;
  security: string;
  criticality: string;
  equipment: string;
  info: string;
  createdAt: string;
  updatedAt: string;
}

/** Rich asset inventory item in project scope */
export interface ProjectAsset {
  id: string;
  projectId: string;
  registrySystemId?: string;
  name: string;
  purpose: string;
  supportOwner: string;
  criticality: string;
  vendor: string;
  consumers: string;
  info: string;
  createdAt: string;
  updatedAt: string;
}

/** Per-asset evidence on a project control */
export type ControlAssetEvidenceMap = Record<string, { evidence: string[]; evidenceLinks: string[] }>;
/** Per-system evidence on a project control. */
export type ControlSystemEvidenceMap = Record<string, { evidence: string[]; evidenceLinks: string[] }>;

/** IS Registry system type prefixes */
export const IS_SYSTEM_TYPES = {
  infr: 'Infrastructure / servers',
  app: 'Application',
  sec: 'Security',
  net: 'Network',
  db: 'Database',
  data: 'Data platform',
  mon: 'Monitoring',
  int: 'Integration',
} as const;

export type IsSystemType = keyof typeof IS_SYSTEM_TYPES;

export const IS_APPLICATION_TYPES = [
  'self_developed',
  'third_party_service',
  'desktop_solution',
] as const;
export type IsApplicationType = (typeof IS_APPLICATION_TYPES)[number];

export const IS_PLACEMENTS = ['cloud', 'datacenter', 'on_prem', 'hybrid'] as const;
export type IsPlacement = (typeof IS_PLACEMENTS)[number];

/** Company-wide Information Systems Registry entry */
export interface InformationSystem {
  id: string;
  systemCode: string;
  systemType: IsSystemType | string;
  applicationType: IsApplicationType | string;
  placement: IsPlacement | string;
  company: string;
  name: string;
  purpose: string;
  supportOwner: string;
  supportOwner2: string;
  businessOwnerSystem: string;
  primaryUserType: 'internal' | 'external' | string;
  groupCompany: string;
  appServers: string;
  osContainer: string;
  dbServers: string;
  techSpecs: string;
  datacenter: string;
  failover: string;
  security: string;
  criticality: string;
  equipment: string;
  info: string;
  vendor: string;
  consumers: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'completed' | 'blocked';
  assignee: string;
  dueDate: string;
  evidence: string[];
  evidenceLinks: string[];
  controlRef?: string;
  completedAt?: string;
}

export interface ProjectReview {
  id: string;
  stage: 'security' | 'compliance' | 'internal_audit' | 'ciso' | 'management';
  status: 'pending' | 'approved' | 'rejected' | 'changes_requested';
  reviewer: string;
  comments: string;
  reviewedAt: string;
}

export interface ProjectFinding {
  id: string;
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'resolved' | 'accepted';
  description: string;
  remediation: string;
  controlRef?: string;
}

export type CompanyName = string;

export interface Company {
  id: string;
  legalName: CompanyName;
  country: string;
  city: string;
  address: string;
  management: string;
  createdAt: string;
  updatedAt: string;
}

export const COMPANIES: CompanyName[] = [
  'NovaPay LLC',
  'Novapay Solutions',
  'Novapay Moldova',
  'NovaPay EU UAB',
];

export interface Project {
  id: string;
  title: string;
  company: CompanyName;
  type: ProjectType;
  framework: string;
  status: ProjectStatus;
  description: string;
  owner: string;
  team: string[];
  scope: ProjectScope;
  tasks: ProjectTask[];
  reviews: ProjectReview[];
  findings: ProjectFinding[];
  startDate: string;
  targetDate: string;
  completedAt?: string;
  progress: number;
  controlCount?: number;
  archived?: boolean;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** Project-scoped control snapshot (does not mutate Controls Repository) */
export interface ControlAttachment {
  id: string;
  name: string;
  storedName: string;
  size: number;
  mimeType: string;
}

export interface ControlMitigationTask {
  taskId?: string;
  title: string;
  description: string;
  category: string;
  assignee: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
}

export interface ControlMitigation {
  enabled: boolean;
  tasks: ControlMitigationTask[];
  taskIds?: string[];
  /** Legacy single-task fields retained for existing saved controls. */
  title: string;
  description: string;
  category: string;
  assignee: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  taskId?: string;
}

export const EMPTY_MITIGATION: ControlMitigation = {
  enabled: false,
  tasks: [],
  title: '',
  description: '',
  category: '',
  assignee: '',
  dueDate: '',
  priority: 'medium',
  status: 'remaining',
};

export interface ProjectControl {
  id: string;
  projectId: string;
  sourceControlId: string;
  controlCode: string;
  title: string;
  description: string;
  organizationDescription: string;
  framework: string;
  category: string;
  status: ControlStatus;
  implementationStatus?: ImplementationStatus;
  evidenceStatus?: EvidenceStatus;
  designAssessment?: DesignAssessment;
  operatingEffectiveness?: OperatingEffectiveness;
  overallStatus?: OverallControlStatus;
  owner: string;
  evidence: string[];
  evidenceLinks: string[];
  attachments: ControlAttachment[];
  /** Comment per evidence item, keyed "file:<name>" | "link:<url>" | "attachment:<id>" */
  evidenceNotes: Record<string, string>;
  controlDesign: string;
  source: string;
  accessList: ControlAccess[];
  lastReviewed: string;
  mitigation: ControlMitigation;
  /** ProjectSystem ids this control applies to (multi-select) */
  systemIds: string[];
  /** Evidence per linked system */
  systemEvidence: ControlSystemEvidenceMap;
  /** ProjectAsset ids this control applies to (multi-select) */
  assetIds: string[];
  /** Evidence per linked asset */
  assetEvidence: ControlAssetEvidenceMap;
  createdAt: string;
  updatedAt: string;
}

export const PROJECT_TYPES: { type: ProjectType; label: string; icon: string }[] = [
  { type: 'audit', label: '🔍', icon: '🔍' },
  { type: 'implementation', label: '🛡️', icon: '🛡️' },
  { type: 'annual_review', label: '🔄', icon: '🔄' },
  { type: 'gap_assessment', label: '📋', icon: '📋' },
  { type: 'certification', label: '📑', icon: '📑' },
  { type: 'nbu_check', label: '🏦', icon: '🏦' },
  { type: 'compliance_campaign', label: '📜', icon: '📜' },
  { type: 'remediation', label: '⚠️', icon: '⚠️' },
  { type: 'incident_post_review', label: '🚨', icon: '🚨' },
  { type: 'third_party_assessment', label: '🏢', icon: '🏢' },
  { type: 're_certification', label: '🔄', icon: '🔄' },
];

export const PROJECT_STATUSES: { status: ProjectStatus; label: string; color: string }[] = [
  { status: 'created', label: 'Створено', color: 'bg-gray-100 text-gray-700' },
  { status: 'planning', label: 'Планування', color: 'bg-blue-100 text-blue-700' },
  { status: 'scope', label: 'Scope', color: 'bg-brand-200 text-brand-700' },
  { status: 'preparation', label: 'Підготовка', color: 'bg-purple-100 text-purple-700' },
  { status: 'execution', label: 'Виконання', color: 'bg-amber-100 text-amber-700' },
  { status: 'review', label: 'Review', color: 'bg-orange-100 text-orange-700' },
  { status: 'approval', label: 'Затвердження', color: 'bg-pink-100 text-pink-700' },
  { status: 'closure', label: 'Закриття', color: 'bg-emerald-100 text-emerald-700' },
  { status: 'lessons_learned', label: 'Lessons Learned', color: 'bg-teal-100 text-teal-700' },
];

// --- Shared utilities ---

export const RISK_LEVELS = [
  { min: 1, max: 3, label: 'low', color: 'bg-green-100 text-green-800', key: 'low' },
  { min: 4, max: 6, label: 'medium', color: 'bg-yellow-100 text-yellow-800', key: 'medium' },
  { min: 7, max: 12, label: 'high', color: 'bg-orange-100 text-orange-800', key: 'high' },
  { min: 13, max: 16, label: 'critical', color: 'bg-red-100 text-red-800', key: 'critical' },
];

export function calculateRiskLevel(likelihood: number, impact: number): number {
  const safeLikelihood = Math.min(4, Math.max(1, Math.trunc(Number(likelihood) || 1)));
  const safeImpact = Math.min(4, Math.max(1, Math.trunc(Number(impact) || 1)));
  return safeLikelihood * safeImpact;
}

export function getRiskLevelLabel(score: number): string {
  for (const l of RISK_LEVELS) {
    if (score >= l.min && score <= l.max) return l.key;
  }
  return 'unknown';
}

export function getRiskLevelColor(score: number): string {
  for (const l of RISK_LEVELS) {
    if (score >= l.min && score <= l.max) return l.color;
  }
  return 'bg-gray-100 text-gray-800';
}

// Residual risk matrix: reduce the inherent level for each control level above 1.
// Level 1 leaves the inherent level unchanged; levels 2–4 represent progressively stronger controls.
export function calculateResidualRiskScore(inherentScore: number, controlLevel: number): number {
  const safeInherentScore = Math.min(16, Math.max(1, Math.trunc(Number(inherentScore) || 1)));
  const safeControlLevel = Math.min(4, Math.max(1, Math.trunc(Number(controlLevel) || 1)));
  const inherentLevel = RISK_LEVELS.findIndex(l => safeInherentScore >= l.min && safeInherentScore <= l.max);
  const residualLevel = Math.max(0, inherentLevel - (safeControlLevel - 1));

  const residualLevelIndex = Math.min(RISK_LEVELS.length - 1, residualLevel);
  return RISK_LEVELS[residualLevelIndex].min;
}

export const FRAMEWORKS = [
  { name: 'Enterprise Control Library', shortName: 'ECL', color: 'bg-indigo-500' },
  { name: 'NBU Resolution №95', shortName: 'НБУ №95', color: 'bg-brand-500' },
  { name: 'NBU Resolution №187', shortName: 'НБУ №187', color: 'bg-violet-500' },
  { name: 'NBU Resolution №143', shortName: 'НБУ №143', color: 'bg-blue-500' },
  { name: 'PCI DSS 4.0', shortName: 'PCI DSS', color: 'bg-pink-500' },
  { name: 'ISO 27001', shortName: 'ISO 27001', color: 'bg-emerald-500' },
  { name: 'SOC 2', shortName: 'SOC 2', color: 'bg-purple-500' },
  { name: 'HIPAA', shortName: 'HIPAA', color: 'bg-red-500' },
  { name: 'NIST CSF', shortName: 'NIST CSF', color: 'bg-teal-500' },
];

export function frameworkShortName(name: string): string {
  const known = CONTROL_FRAMEWORKS.find(f => f.name === name) || FRAMEWORKS.find(f => f.name === name);
  return known?.shortName || name;
}

export function frameworksFromControls(controls: { framework: string }[]): { name: string; shortName: string }[] {
  const present = new Set(controls.map(c => c.framework).filter(Boolean));
  const preferred = [...CONTROL_FRAMEWORKS, ...FRAMEWORKS]
    .filter((f, i, arr) => present.has(f.name) && arr.findIndex(x => x.name === f.name) === i)
    .map(f => ({ name: f.name, shortName: f.shortName }));
  const preferredNames = new Set(preferred.map(f => f.name));
  const rest = [...present]
    .filter(name => !preferredNames.has(name))
    .sort()
    .map(name => ({ name, shortName: frameworkShortName(name) }));
  return [...preferred, ...rest];
}

export const COMPLIANCE_RISK_CATEGORIES = ['Регуляторний КР', 'Поведінка (етика)', 'Репутаційний КР'] as const;

export const COMPLIANCE_RISK_SUBCATEGORIES: Record<string, readonly string[]> = {
  'Регуляторний КР': ['Порушення фінансового моніторинга', 'Порушення валютного нагляду', 'Порушення платіжного законодавства', 'Інше регуляторне порушення'],
  'Поведінка (етика)': ['Конфлікт інтересів', 'Корупційний ризик', 'Порушення внутрішньої етики', 'Інше'],
  'Репутаційний КР': ['Скарги клієнтів', 'Негативне висвітлення', 'Порушення клієнтських зобов’язань', 'Інше'],
};

export const COMPLIANCE_RISK_PROCESSES = ['-', 'Фінансовий моніторинг', 'Грошові перекази', 'Валютний нагляд', 'Еквайринг', 'Інший процес'] as const;

export const COMPLIANCE_MANAGEMENT_METHODS = ['Пом’якшення або зниження', 'Прийняття', 'Передання', 'Уникнення'] as const;

export function nextComplianceRiskCode(existing: { riskCode?: string }[], registrationDate = new Date().toISOString().slice(0, 10)): string {
  const [year, month, day] = registrationDate.split('-');
  const prefix = `КР-${day}-${month}/${year}-`;
  let max = 0;
  for (const risk of existing) {
    const code = risk.riskCode || '';
    if (!code.startsWith(prefix)) continue;
    const n = Number(code.slice(prefix.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${max + 1}`;
}

export interface RiskAttachmentMeta {
  id: string;
  evidenceId?: string;
  name: string;
  storedName: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
}

export interface EvidenceSuggestion {
  id: string;
  source: 'document' | 'project' | 'control' | 'system' | 'asset' | 'task' | 'risk';
  title: string;
  value: string;
  url?: string;
  framework?: string;
  controlCode?: string;
  riskCode?: string;
  score: number;
  reasons: string[];
  evidenceDate?: string;
  expiresAt?: string;
}

export function compareControlCodes(a: string = '', b: string = ''): number {
  const left = String(a || '').trim();
  const right = String(b || '').trim();
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
}

export function compareDomainsByStandard(a: string = '', b: string = ''): number {
  const left = String(a || '').trim();
  const right = String(b || '').trim();
  if (!left) return right ? 1 : 0;
  if (!right) return -1;
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
}

