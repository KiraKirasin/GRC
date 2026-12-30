CREATE TABLE "SmtpSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 25,
    "secure" BOOLEAN NOT NULL DEFAULT false,
    "fromAddress" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    "updatedBy" TEXT
);
