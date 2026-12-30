-- Persist reassessment history for compliance and general risks.
CREATE TABLE "RiskReassessment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "riskId" TEXT NOT NULL,
  "reassessmentDate" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT '',
  "likelihood" INTEGER NOT NULL DEFAULT 1,
  "impact" INTEGER NOT NULL DEFAULT 1,
  "controlLevel" INTEGER NOT NULL DEFAULT 1,
  "createdBy" TEXT NOT NULL DEFAULT '',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RiskReassessment_riskId_fkey" FOREIGN KEY ("riskId") REFERENCES "RiskItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RiskReassessment_riskId_idx" ON "RiskReassessment"("riskId");
CREATE INDEX "RiskReassessment_reassessmentDate_idx" ON "RiskReassessment"("reassessmentDate");
