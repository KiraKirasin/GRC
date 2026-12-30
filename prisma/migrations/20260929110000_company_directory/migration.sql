CREATE TABLE "Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legalName" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "management" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "Company_legalName_key" ON "Company"("legalName");

INSERT INTO "Company" ("id", "legalName", "createdAt", "updatedAt") VALUES
    ('company_novapay_llc', 'NovaPay LLC', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('company_novapay_solutions', 'Novapay Solutions', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('company_novapay_moldova', 'Novapay Moldova', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('company_novapay_eu_uab', 'NovaPay EU UAB', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
