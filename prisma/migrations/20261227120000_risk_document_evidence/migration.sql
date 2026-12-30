-- Add server-backed risk fields
ALTER TABLE "RiskItem" ADD COLUMN "riskCode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "registerType" TEXT NOT NULL DEFAULT 'general';
ALTER TABLE "RiskItem" ADD COLUMN "title" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "assets" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "category" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "domain" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "company" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "businessUnit" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "riskOwner" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "technicalOwner" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "createdDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "lastAssessment" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "businessImpact" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "threat" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "vulnerability" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "descriptionTemplate" TEXT NOT NULL DEFAULT 'short';
ALTER TABLE "RiskItem" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "existingControls" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "RiskItem" ADD COLUMN "mitigationsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RiskItem" ADD COLUMN "mitigations" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "RiskItem" ADD COLUMN "frameworkMappings" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "RiskItem" ADD COLUMN "acceptance" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "RiskItem" ADD COLUMN "discoveryDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "occurrenceDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "complianceSubcategory" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "process" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "managementMethod" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "managementReason" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "operationalRiskRegistered" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RiskItem" ADD COLUMN "nbuFlag" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RiskItem" ADD COLUMN "resolutionDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "lossType" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "controlLevel" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "RiskItem" ADD COLUMN "reassessmentReason" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "reassessmentDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "confidential" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RiskItem" ADD COLUMN "monitoring" TEXT NOT NULL DEFAULT '';
ALTER TABLE "RiskItem" ADD COLUMN "attachments" TEXT NOT NULL DEFAULT '[]';

CREATE INDEX "RiskItem_company_idx" ON "RiskItem"("company");
CREATE INDEX "RiskItem_registerType_idx" ON "RiskItem"("registerType");
CREATE INDEX "RiskItem_status_idx" ON "RiskItem"("status");
CREATE INDEX "RiskItem_riskCode_idx" ON "RiskItem"("riskCode");

-- Document evidence dates
ALTER TABLE "GRCDocument" ADD COLUMN "evidenceDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "GRCDocument" ADD COLUMN "expiresAt" TEXT NOT NULL DEFAULT '';

-- Stable evidence identity and bindings
CREATE TABLE "Evidence" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "company" TEXT NOT NULL DEFAULT '',
  "title" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'file',
  "source" TEXT NOT NULL DEFAULT 'document',
  "sourceId" TEXT NOT NULL DEFAULT '',
  "value" TEXT NOT NULL DEFAULT '',
  "url" TEXT NOT NULL DEFAULT '',
  "framework" TEXT NOT NULL DEFAULT '',
  "controlCode" TEXT NOT NULL DEFAULT '',
  "riskCode" TEXT NOT NULL DEFAULT '',
  "systemIds" TEXT NOT NULL DEFAULT '[]',
  "assetIds" TEXT NOT NULL DEFAULT '[]',
  "evidenceDate" TEXT NOT NULL DEFAULT '',
  "expiresAt" TEXT NOT NULL DEFAULT '',
  "attachments" TEXT NOT NULL DEFAULT '[]',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "EvidenceBinding" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "evidenceId" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT '',
  "attachedBy" TEXT NOT NULL DEFAULT '',
  "attachedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "EvidenceBinding_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Evidence_company_idx" ON "Evidence"("company");
CREATE INDEX "Evidence_source_idx" ON "Evidence"("source");
CREATE INDEX "Evidence_framework_idx" ON "Evidence"("framework");
CREATE INDEX "Evidence_controlCode_idx" ON "Evidence"("controlCode");
CREATE INDEX "Evidence_riskCode_idx" ON "Evidence"("riskCode");
CREATE INDEX "EvidenceBinding_targetType_targetId_idx" ON "EvidenceBinding"("targetType", "targetId");
CREATE UNIQUE INDEX "EvidenceBinding_evidenceId_targetType_targetId_scope_key" ON "EvidenceBinding"("evidenceId", "targetType", "targetId", "scope");
