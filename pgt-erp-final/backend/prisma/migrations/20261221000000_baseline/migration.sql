-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'operations',
    "branch" TEXT NOT NULL DEFAULT 'SWL',
    "phone" TEXT,
    "initials" TEXT NOT NULL DEFAULT '--',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLogin" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "ob" INTEGER NOT NULL DEFAULT 0,
    "creditDays" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isGSTClient" BOOLEAN NOT NULL DEFAULT false,
    "gstPct" TEXT NOT NULL DEFAULT '16',
    "gstDeduct20" BOOLEAN NOT NULL DEFAULT false,
    "ntnCnic" TEXT,
    "buyerRegistrationType" TEXT,
    "buyerProvince" TEXT,
    "serviceCodeId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "bank" TEXT,
    "type" TEXT NOT NULL DEFAULT 'broker',
    "balance" INTEGER NOT NULL DEFAULT 0,
    "ob" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fleet" (
    "id" SERIAL NOT NULL,
    "reg" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT '40 Ft Container',
    "owner" TEXT NOT NULL DEFAULT 'Owner Driver',
    "brokerId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'Available',
    "ins" TEXT,
    "yr" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fleet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" SERIAL NOT NULL,
    "date" TEXT NOT NULL,
    "clientId" INTEGER NOT NULL,
    "vendorId" INTEGER NOT NULL,
    "vehicleId" INTEGER NOT NULL,
    "builty" TEXT,
    "bl" TEXT,
    "vtype" TEXT NOT NULL DEFAULT '40 Ft Container',
    "product" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "weight" DOUBLE PRECISION,
    "freightMode" TEXT NOT NULL DEFAULT 'lumpSum',
    "cRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cFreight" INTEGER NOT NULL DEFAULT 0,
    "vFreightMode" TEXT NOT NULL DEFAULT 'lumpSum',
    "vRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vFreight" INTEGER NOT NULL DEFAULT 0,
    "munshiyana" INTEGER NOT NULL DEFAULT 0,
    "localShift" INTEGER NOT NULL DEFAULT 0,
    "haltingCharges" INTEGER NOT NULL DEFAULT 0,
    "clientHalting" INTEGER NOT NULL DEFAULT 0,
    "vendorHalting" INTEGER NOT NULL DEFAULT 0,
    "weightStationCharges" INTEGER NOT NULL DEFAULT 0,
    "vendorWeightStation" INTEGER NOT NULL DEFAULT 0,
    "province" TEXT NOT NULL DEFAULT 'Punjab',
    "isGSTInvoice" BOOLEAN NOT NULL DEFAULT false,
    "gstPct" TEXT NOT NULL DEFAULT '16',
    "gstDeduct20" BOOLEAN NOT NULL DEFAULT false,
    "gstAmount" INTEGER NOT NULL DEFAULT 0,
    "gstDeduction" INTEGER NOT NULL DEFAULT 0,
    "totalInvoice" INTEGER NOT NULL DEFAULT 0,
    "incomeTax" INTEGER NOT NULL DEFAULT 0,
    "invoiceTotal" INTEGER NOT NULL DEFAULT 0,
    "profit" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Booked',
    "driverId" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" SERIAL NOT NULL,
    "partyType" TEXT NOT NULL,
    "clientId" INTEGER,
    "vendorId" INTEGER,
    "entryDate" TEXT NOT NULL,
    "voucherNo" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "debit" INTEGER NOT NULL DEFAULT 0,
    "credit" INTEGER NOT NULL DEFAULT 0,
    "runningBalance" INTEGER NOT NULL DEFAULT 0,
    "tripId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" SERIAL NOT NULL,
    "date" TEXT NOT NULL,
    "cat" TEXT NOT NULL,
    "desc" TEXT NOT NULL,
    "amt" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'out',
    "office" TEXT NOT NULL DEFAULT 'SWL',
    "balance" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pos" TEXT,
    "dept" TEXT NOT NULL DEFAULT 'Operations',
    "phone" TEXT,
    "salary" INTEGER NOT NULL DEFAULT 0,
    "advance" INTEGER NOT NULL DEFAULT 0,
    "deduction" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Active',
    "joinDate" TEXT,
    "bank" TEXT,
    "acc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" SERIAL NOT NULL,
    "month" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "gross" INTEGER NOT NULL DEFAULT 0,
    "advances" INTEGER NOT NULL DEFAULT 0,
    "net" INTEGER NOT NULL DEFAULT 0,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'Paid',
    "processedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_lines" (
    "id" SERIAL NOT NULL,
    "payrollRunId" INTEGER NOT NULL,
    "staffId" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "position" TEXT,
    "gross" INTEGER NOT NULL DEFAULT 0,
    "advanceDeducted" INTEGER NOT NULL DEFAULT 0,
    "otherDeduction" INTEGER NOT NULL DEFAULT 0,
    "net" INTEGER NOT NULL DEFAULT 0,
    "bank" TEXT,
    "acc" TEXT,

    CONSTRAINT "payroll_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" SERIAL NOT NULL,
    "table" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "oldValues" TEXT,
    "newValues" TEXT,
    "userId" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deleted_trips" (
    "id" SERIAL NOT NULL,
    "tripId" INTEGER NOT NULL,
    "snapshot" TEXT NOT NULL,
    "deletedBy" TEXT,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredAt" TIMESTAMP(3),
    "isRestored" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "deleted_trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "partyType" TEXT NOT NULL,
    "clientId" INTEGER,
    "vendorId" INTEGER,
    "date" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "bank" TEXT NOT NULL DEFAULT '',
    "method" TEXT NOT NULL DEFAULT 'Online Transfer',
    "ref" TEXT,
    "isEdited" BOOLEAN NOT NULL DEFAULT false,
    "oldAmount" INTEGER,
    "editedAt" TEXT,
    "editedBy" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_advances" (
    "id" SERIAL NOT NULL,
    "staffId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT,
    "type" TEXT NOT NULL DEFAULT 'advance',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_options" (
    "id" SERIAL NOT NULL,
    "category" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_invoices" (
    "id" SERIAL NOT NULL,
    "tripId" INTEGER,
    "clientId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "localNumber" TEXT NOT NULL,
    "fbrInvoiceNo" TEXT,
    "qrPayload" TEXT,
    "payload" TEXT NOT NULL,
    "error" TEXT,
    "fbrDated" TEXT,
    "fbrResponse" TEXT,
    "submittedAt" TIMESTAMP(3),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "idempotencyKey" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_profiles" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "businessName" TEXT,
    "ntnCnic" TEXT,
    "province" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "bankName" TEXT,
    "bankAccount" TEXT,
    "bankNumber" TEXT,
    "scenarioId" TEXT,
    "defaultSaleType" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_codes" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "hsCode" TEXT NOT NULL,
    "uom" TEXT NOT NULL DEFAULT 'Numbers, pieces, units',
    "saleType" TEXT NOT NULL DEFAULT 'Services',
    "rate" TEXT NOT NULL DEFAULT '16%',
    "sroScheduleNo" TEXT,
    "sroItemSerialNo" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_documents" (
    "id" SERIAL NOT NULL,
    "tripId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'builty',
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_logs" (
    "id" SERIAL NOT NULL,
    "clientId" INTEGER,
    "phone" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'whatsapp',
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_counters" (
    "id" INTEGER NOT NULL,
    "next_value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "invoice_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_query_logs" (
    "id" SERIAL NOT NULL,
    "userId" TEXT,
    "apiKeyId" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'chat',
    "question" TEXT NOT NULL,
    "toolsCalled" TEXT NOT NULL DEFAULT '[]',
    "answerSummary" TEXT,
    "denied" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_query_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_api_keys" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Report Viewer',
    "createdById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_briefings" (
    "id" SERIAL NOT NULL,
    "briefDate" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "emailedTo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_briefings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "clients_name_key" ON "clients"("name");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_name_key" ON "vendors"("name");

-- CreateIndex
CREATE UNIQUE INDEX "fleet_reg_key" ON "fleet"("reg");

-- CreateIndex
CREATE UNIQUE INDEX "custom_options_category_value_key" ON "custom_options"("category", "value");

-- CreateIndex
CREATE UNIQUE INDEX "tax_invoices_localNumber_key" ON "tax_invoices"("localNumber");

-- CreateIndex
CREATE UNIQUE INDEX "tax_invoices_idempotencyKey_key" ON "tax_invoices"("idempotencyKey");

-- CreateIndex
CREATE INDEX "tax_invoices_tripId_idx" ON "tax_invoices"("tripId");

-- CreateIndex
CREATE INDEX "tax_invoices_status_idx" ON "tax_invoices"("status");

-- CreateIndex
CREATE INDEX "trip_documents_tripId_idx" ON "trip_documents"("tripId");

-- CreateIndex
CREATE INDEX "reminder_logs_clientId_idx" ON "reminder_logs"("clientId");

-- CreateIndex
CREATE INDEX "agent_query_logs_userId_createdAt_idx" ON "agent_query_logs"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_api_keys_keyHash_key" ON "agent_api_keys"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "owner_briefings_briefDate_key" ON "owner_briefings"("briefDate");

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_kind_key" ON "alert_rules"("kind");

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_serviceCodeId_fkey" FOREIGN KEY ("serviceCodeId") REFERENCES "service_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fleet" ADD CONSTRAINT "fleet_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "fleet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_query_logs" ADD CONSTRAINT "agent_query_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_query_logs" ADD CONSTRAINT "agent_query_logs_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "agent_api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_api_keys" ADD CONSTRAINT "agent_api_keys_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

