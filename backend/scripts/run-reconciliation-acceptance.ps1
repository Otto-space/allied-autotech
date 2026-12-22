param(
    [ValidatePattern('^aat_finance_runtime_[a-z0-9_]+$')]
    [string]$RuntimeUser = 'aat_finance_runtime_dbbe875f8c8a',
    [switch]$FreshBaseline,
    [ValidatePattern('^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$')]
    [string]$ResumeBaseline,
    [switch]$FinancialSuite,
    [switch]$DatabaseSafety,
    [switch]$PolicyWorkspace,
    [switch]$PaymentExceptions,
    [switch]$RefundInspection,
    [switch]$WorkforceFinance,
    [switch]$ProvenanceAcceptance
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location -LiteralPath $repo
if ((git branch --show-current) -ne 'codex/financial-policy-v1.2.3-20261222' -or
    (git rev-parse HEAD) -ne 'ae161b4f3430a08b88d84a4de818b4f9bde725cf') {
    throw 'Repository source differs from the verified v1.2.3 base.'
}
function Assert-TestDisk {
    $free = (Get-PSDrive C).Free / 1GB
    Write-Host ('C: free: {0:N2} GiB' -f $free)
    if ($free -lt 35) { throw 'Acceptance requires 30 GiB reserve plus 5 GiB expected growth.' }
}
Assert-TestDisk
if ($ProvenanceAcceptance -and (!$ResumeBaseline -or $FreshBaseline -or $FinancialSuite -or $DatabaseSafety -or $PolicyWorkspace -or $PaymentExceptions -or $RefundInspection -or $WorkforceFinance)) { throw 'Provenance acceptance requires an explicit existing isolated baseline and a separate run; no replay or new database.' }
if ($WorkforceFinance -and (!$FreshBaseline -or $FinancialSuite -or $DatabaseSafety -or $PolicyWorkspace -or $PaymentExceptions -or $RefundInspection)) { throw 'Workforce finance requires its own fresh baseline and separate run.' }
if ($FreshBaseline -and $ResumeBaseline) { throw 'Choose either creation or baseline verification resume.' }
if ($FinancialSuite -and !$FreshBaseline) { throw 'Stage D requires its own NEW baseline. Use -FinancialSuite -FreshBaseline.' }
if ($DatabaseSafety -and ((!$FreshBaseline -and !$ResumeBaseline) -or $FinancialSuite)) { throw 'Database safety requires a fresh or explicitly resumed empty baseline and cannot be combined with the financial suite.' }
if ($PolicyWorkspace -and (!$FreshBaseline -or $DatabaseSafety -or $FinancialSuite)) { throw 'Policy workspace tests require their own fresh baseline and a separate run.' }
if ($PaymentExceptions -and (!$FreshBaseline -or $DatabaseSafety -or $FinancialSuite -or $PolicyWorkspace)) { throw 'Payment exception tests require their own fresh baseline and a separate run.' }
if ($RefundInspection -and (!$FreshBaseline -or $DatabaseSafety -or $FinancialSuite -or $PolicyWorkspace -or $PaymentExceptions)) { throw 'Refund inspection requires its own fresh baseline and a separate run.' }
if (($FreshBaseline -or $ResumeBaseline) -and $RuntimeUser -ne 'aat_finance_runtime_acceptance_20261218') {
    throw 'Fresh baseline provisioning requires the separate acceptance login, preserving the original runtime role.'
}
$runtime = Get-Credential -UserName $RuntimeUser -Message 'Password for the selected restricted local test runtime login'
$setup = $null
if (!$ProvenanceAcceptance) {
    $setup = Get-Credential -UserName 'aat_finance_setup_dbbe875f8c8a' -Message 'Separate isolated test schema setup password'
}
if (!$runtime -or (!$ProvenanceAcceptance -and !$setup)) { throw 'Credential entry cancelled.' }
if ($runtime.UserName -ne $RuntimeUser -or
    (!$ProvenanceAcceptance -and $setup.UserName -ne 'aat_finance_setup_dbbe875f8c8a')) { throw 'Unexpected test roles.' }
$values = @{
    NODE_ENV = 'test'; DEPLOYMENT_ENV = 'local'; RUN_DATABASE_TESTS = 'true'
    DB_HOST = '127.0.0.1'; DB_PORT = '5432'; TEST_DB_PORT = '5432'
    DB_NAME = 'aat_financial_readiness_20261218_104131_52260be9ee77_test'
    TEST_DB_NAME = 'aat_financial_readiness_20261218_104131_52260be9ee77_test'
    DB_USER = $runtime.UserName; DB_PASSWORD = $runtime.GetNetworkCredential().Password
    TEST_DB_ADMIN_USER = $(if ($setup) { $setup.UserName } else { '' })
    TEST_DB_ADMIN_PASSWORD = $(if ($setup) { $setup.GetNetworkCredential().Password } else { '' })
    DB_SSL_MODE = 'disable'
    CONFIRM_EMPTY_MIGRATION_DATABASE = $(if ($ProvenanceAcceptance) { 'false' } else { 'true' })
    RUN_DATABASE_SAFETY_TESTS = $(if ($DatabaseSafety) { 'true' } else { 'false' })
    RUN_PROVENANCE_DATABASE_TESTS = $(if ($ProvenanceAcceptance) { 'true' } else { 'false' })
    RUN_PROVISIONED_WORKSPACE_TESTS = $(if ($PolicyWorkspace -or $PaymentExceptions -or $RefundInspection -or $WorkforceFinance) { 'true' } else { 'false' })
    RUN_WORKFORCE_FINANCE_TESTS = $(if ($WorkforceFinance) { 'true' } else { 'false' })
    WORKFORCE_FINANCE_RESUME = ''
    RUN_REFUND_INSPECTION_TESTS = $(if ($RefundInspection) { 'true' } else { 'false' })
    WORK_REFUND_REUSE_FIXTURES = 'false'
    RUN_PAYMENT_EXCEPTION_TESTS = $(if ($PaymentExceptions) { 'true' } else { 'false' })
    RUN_POLICY_WORKSPACE_TESTS = $(if ($PolicyWorkspace) { 'true' } else { 'false' })
    FINANCE_READ_ONLY_TEST = 'false'
    TEST_DB_SAFETY_USER = ''
    TEST_DB_SAFETY_PASSWORD = ''
}
if ($FreshBaseline -or $ResumeBaseline) {
    $freshDatabase = $ResumeBaseline
    if ($FreshBaseline) {
        $freshDatabase = 'aat_reconciliation_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '_' + [guid]::NewGuid().ToString('N').Substring(0,8) + '_test'
    }
    $values.DB_NAME = $freshDatabase
    $values.TEST_DB_NAME = $freshDatabase
    $provisioner = Get-Credential -UserName 'postgres' -Message 'Local PostgreSQL baseline verification/provisioning password'
    if (!$provisioner -or $provisioner.UserName -ne 'postgres') { throw 'Local provisioner entry cancelled or changed.' }
}
# Keep temporary migration copies beneath this writable checkout instead of the
# Windows profile Temp tree that rejected cleanup. No cleanup check is bypassed.
$taskTemp = Join-Path $repo ('backend\.tmp\aat-acceptance-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $taskTemp -Force | Out-Null
$values.TEMP = $taskTemp
$values.TMP = $taskTemp
if ($WorkforceFinance) {
    $values.WORKFORCE_FINANCE_EVIDENCE = Join-Path $taskTemp 'workforce-finance-evidence.json'
    $values.WORKFORCE_FINANCE_FIXTURES = Join-Path $taskTemp 'workforce-finance-fixtures.json'
}
if ($RefundInspection) {
    $values.WORK_REFUND_FIXTURES = Join-Path $taskTemp 'refund-inspection-fixtures.json'
}
if ($PolicyWorkspace) {
    $values.WORK_FINANCE_POLICY_FIXTURES = Join-Path $taskTemp 'finance-policy-fixtures.json'
    $values.WORK_REFUND_TIMING_FIXTURES = Join-Path $taskTemp 'refund-timing-fixtures.json'
}
$previous = @{}
foreach ($key in $values.Keys) {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
$log = Join-Path $env:TEMP ('AAT-Reconciliation-Repair-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
function Invoke-AcceptanceNode {
    param([string[]]$NodeArguments, [string]$FailureMessage)
    # Windows PowerShell 5.1 turns native stderr into ErrorRecord objects.
    # Capture all output before checking the exit code, rather than terminating
    # on the first stderr line and losing the PostgreSQL diagnostic.
    $savedPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & node @NodeArguments 2>&1 |
            ForEach-Object { $_.ToString() } |
            Tee-Object -FilePath $log -Append |
            Out-Host
        $nodeExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $savedPreference
    }
    if ($nodeExitCode -ne 0) {
        throw "$FailureMessage (Node exit code: $nodeExitCode). See $log"
    }
}
Push-Location backend
try {
    foreach ($key in $values.Keys) { [Environment]::SetEnvironmentVariable($key, $values[$key], 'Process') }
    Write-Host "Task migration temporary directory: $taskTemp"
    if ($ProvenanceAcceptance) {
        # This branch must exit before baseline creation, grants, or migration commands.
        Assert-TestDisk
        if ((Get-PSDrive C).Free / 1GB -lt 35) { throw 'Provenance requires 35 GiB free.' }
        if ($RuntimeUser -ne 'aat_finance_runtime_acceptance_20261218' -or
            $values.DB_NAME -ne $ResumeBaseline -or !$provisioner) {
            throw 'Explicit existing provenance baseline and restricted runtime required.'
        }
        Write-Host 'Provenance preflight: read-only schema/history and fresh fixture checks.'
        $env:DB_USER = $provisioner.UserName
        $env:DB_PASSWORD = $provisioner.GetNetworkCredential().Password
        Invoke-AcceptanceNode -NodeArguments @('scripts/provenance-acceptance-guard.mjs', 'history') -FailureMessage 'Provenance history or fixture verification failed'
        Invoke-AcceptanceNode -NodeArguments @('--import', 'tsx', 'scripts/check-database-safety.ts') -FailureMessage 'Read-only Prisma schema compatibility check failed'
        $env:DB_USER = $values.DB_USER
        $env:DB_PASSWORD = $values.DB_PASSWORD
        Invoke-AcceptanceNode -NodeArguments @('scripts/provenance-acceptance-guard.mjs', 'runtime') -FailureMessage 'Restricted runtime verification failed'
        Assert-TestDisk
        if ((Get-PSDrive C).Free / 1GB -lt 35) { throw 'Provenance requires 35 GiB free.' }
        $jsonReport = $log + '.json'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/financial-provenance.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $jsonReport)) -FailureMessage 'Provenance database/API acceptance failed'
        $report = Get-Content -LiteralPath $jsonReport -Raw | ConvertFrom-Json
        if ($report.success -ne $true -or $report.numTotalTests -lt 30 -or
            $report.numPassedTests -ne $report.numTotalTests -or
            $report.numFailedTests -ne 0 -or $report.numPendingTests -ne 0 -or
            $report.numTodoTests -ne 0 -or $report.testResults.Count -ne 1) {
            throw "Provenance acceptance incomplete. Review $jsonReport"
        }
        $env:DB_USER = $provisioner.UserName
        $env:DB_PASSWORD = $provisioner.GetNetworkCredential().Password
        Invoke-AcceptanceNode -NodeArguments @('scripts/provenance-acceptance-guard.mjs', 'history-after') -FailureMessage 'Post-acceptance migration history verification failed'
        $historyProof = @(Get-Content -LiteralPath $log | Where-Object { $_ -match '^\{"check":"provenance-history(?:-after)?",' } | ForEach-Object { $_ | ConvertFrom-Json })
        if ($historyProof.Count -ne 2 -or $historyProof[0].check -ne 'provenance-history' -or
            $historyProof[1].check -ne 'provenance-history-after' -or
            $historyProof[0].historyFingerprint -notmatch '^[a-f0-9]{64}$' -or
            $historyProof[0].historyFingerprint -ne $historyProof[1].historyFingerprint) {
            throw 'Migration history evidence changed or is incomplete.'
        }
        Write-Host "PROVENANCE ACCEPTANCE PASSED: $($report.numPassedTests) passed; zero failed or skipped. No migration applied. JSON: $jsonReport"
        return
    }
    if ($FreshBaseline -or $ResumeBaseline) {
        $provision = @'
import pg from 'pg';
const e = process.env;
if (e.NODE_ENV !== 'test' || e.DEPLOYMENT_ENV !== 'local' || e.DB_HOST !== '127.0.0.1' || e.DB_PORT !== '5432' ||
    e.DB_NAME !== e.TEST_DB_NAME || !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(e.DB_NAME) || e.DB_USER !== 'postgres')
  throw new Error('Fresh local target verification failed');
const c = new pg.Client({host:e.DB_HOST,port:5432,database:'postgres',user:e.DB_USER,password:e.DB_PASSWORD,ssl:false,connectionTimeoutMillis:5000});
try {
  await c.connect();
  const {rows:[r]} = await c.query(`SELECT current_database() AS db, current_user AS role, host(inet_server_addr()) AS host, inet_server_port() AS port,
    EXISTS(SELECT 1 FROM pg_database WHERE datname=$1) AS exists FROM pg_roles WHERE rolname=current_user`,[e.DB_NAME]);
  if (!r || r.db !== 'postgres' || r.role !== 'postgres' || r.host !== '127.0.0.1' || r.port !== 5432 || r.exists)
    throw new Error('Refusing to create or reuse an unexpected database');
  await c.query('CREATE DATABASE ' + pg.escapeIdentifier(e.DB_NAME) + ' TEMPLATE template0');
  console.log('Created NEW isolated baseline: ' + e.DB_NAME);
} finally { await c.end(); }
'@
        $env:DB_USER = $provisioner.UserName
        $env:DB_PASSWORD = $provisioner.GetNetworkCredential().Password
        if ($FreshBaseline) {
            Write-Host 'Preparing a NEW isolated baseline. Existing databases will not be reset, replayed or deleted.'
            Invoke-AcceptanceNode -NodeArguments @('--input-type=module', '-e', $provision) -FailureMessage 'Fresh database creation failed'
            Assert-TestDisk
            Invoke-AcceptanceNode -NodeArguments @('--import', 'tsx', 'scripts/verify-migrations.ts') -FailureMessage 'Fresh migration replay or schema comparison failed'
        } else {
            Write-Host "Resuming read-only verification on $ResumeBaseline. No migration replay."
        }
        $baselineGuard = @'
import pg from 'pg';
const e = process.env;
const c = new pg.Client({host:'127.0.0.1',port:5432,database:e.DB_NAME,user:e.DB_USER,password:e.DB_PASSWORD,ssl:false,connectionTimeoutMillis:5000});
try {
  await c.connect();
  const {rows:[r]} = await c.query('SELECT current_database() AS db, current_user AS role, host(inet_server_addr()) AS host, inet_server_port() AS port');
  if (r.db !== e.TEST_DB_NAME || !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(r.db) || r.host !== '127.0.0.1' || r.port !== 5432 || r.role !== 'postgres')
    throw new Error('Baseline identity mismatch');
  const {rows:[counts]} = await c.query('SELECT (SELECT count(*) FROM public.'+pg.escapeIdentifier('PaymentAttempt')+')::int AS attempts, (SELECT count(*) FROM public.'+pg.escapeIdentifier('PaymentReconciliationRun')+')::int AS runs');
  if (counts.attempts !== 0 || counts.runs !== 0) throw new Error('Baseline already contains reconciliation fixtures; refusing reuse');
  console.log('Read-only identity and empty reconciliation baseline checks passed.');
} finally { await c.end(); }
'@
        Invoke-AcceptanceNode -NodeArguments @('--input-type=module', '-e', $baselineGuard) -FailureMessage 'Empty baseline verification failed'
        Invoke-AcceptanceNode -NodeArguments @('--import', 'tsx', 'scripts/check-database-safety.ts') -FailureMessage 'Fresh baseline db:check failed'
        $grants = @'
import pg from 'pg';
const e = process.env;
const c = new pg.Client({host:'127.0.0.1',port:5432,database:e.DB_NAME,user:e.DB_USER,password:e.DB_PASSWORD,ssl:false,connectionTimeoutMillis:5000});
try {
  await c.connect();
  const {rows:[r]} = await c.query('SELECT current_database() AS db, current_user AS role, host(inet_server_addr()) AS host, inet_server_port() AS port');
  if (r.db !== e.TEST_DB_NAME || !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(r.db) || r.role !== 'postgres' || r.host !== '127.0.0.1' || r.port !== 5432)
    throw new Error('Fresh grant target mismatch');
  const runtime = pg.escapeIdentifier('aat_finance_runtime_acceptance_20261218');
  const setup = pg.escapeIdentifier('aat_finance_setup_dbbe875f8c8a');
  await c.query('BEGIN');
  await c.query('GRANT CONNECT ON DATABASE '+pg.escapeIdentifier(r.db)+' TO '+runtime);
  await c.query('GRANT CONNECT, CREATE ON DATABASE '+pg.escapeIdentifier(r.db)+' TO '+setup);
  await c.query('GRANT USAGE, CREATE ON SCHEMA public TO '+setup);
  await c.query('GRANT USAGE ON SCHEMA public TO '+runtime);
  await c.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO '+runtime);
  await c.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO '+runtime);
  await c.query('REVOKE ALL ON TABLE public."_prisma_migrations" FROM '+runtime);
  await c.query('COMMIT');
  console.log('Configured separate acceptance runtime and schema setup access on the NEW database only.');
} finally { await c.end(); }
'@
        Invoke-AcceptanceNode -NodeArguments @('--input-type=module', '-e', $grants) -FailureMessage 'Fresh target permission setup failed'
        $env:DB_USER = $values.DB_USER
        $env:DB_PASSWORD = $values.DB_PASSWORD
        if ($DatabaseSafety) {
            $env:TEST_DB_SAFETY_USER = $provisioner.UserName
            $env:TEST_DB_SAFETY_PASSWORD = $provisioner.GetNetworkCredential().Password
        }
        Remove-Variable provisioner
    }
    $probe = @'
import { connectTestSchemaSetup } from './tests/helpers/test-schema-connection.ts';
let client;
try {
  client = await connectTestSchemaSetup();
  const result = await client.query(`SELECT current_database() AS database, current_user AS setup_role,
    host(inet_server_addr()) AS host, inet_server_port() AS port,
    has_database_privilege(current_user,current_database(),'CREATE') AS setup_create,
    has_database_privilege($1,current_database(),'CREATE') AS runtime_create,
    r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls
    FROM pg_roles r WHERE rolname=current_user`, [process.env.DB_USER]);
  console.log(JSON.stringify({runtime_role:process.env.DB_USER, ...result.rows[0]}));
} catch (error) {
  console.error('Stage A database verification failed:', error.code ?? 'verification', error.message);
  process.exitCode = 1;
} finally { if (client) await client.end(); }
'@
    Write-Host 'Stage A: read-only target and role verification'
    Invoke-AcceptanceNode -NodeArguments @('--import', 'tsx', '--input-type=module', '-e', $probe) -FailureMessage 'Stage A failed. No tests started'
    if ($WorkforceFinance) {
        Assert-TestDisk
        Write-Host 'Final five managed-finance cases: fresh workforce, orders and bookings; original assertions preserved.'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/workforce-finance.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $log + '.json')) -FailureMessage 'Workforce finance acceptance failed'
        Write-Host "Preservation evidence: $env:WORKFORCE_FINANCE_EVIDENCE"
        return
    }
    if ($RefundInspection) {
        Assert-TestDisk
        Write-Host 'Refund inspection: four synthetic cases, delegated stages, private data and cancellation ledger checks.'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/work-refunds.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $log + '.json')) -FailureMessage 'Refund inspection acceptance failed'
        return
    }
    if ($PaymentExceptions) {
        Assert-TestDisk
        Write-Host 'Payment exception inspection: three cases on synthetic payment/actors only. No provider calls.'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/work-payment-exceptions.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $log + '.json')) -FailureMessage 'Payment exception acceptance failed'
        return
    }
    if ($PolicyWorkspace) {
        Assert-TestDisk
        Write-Host 'Policy workspace acceptance: 3 finance-policy and 4 refund-timing cases; synthetic approval only.'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/work-finance-policy.test.ts', 'tests/integration/work-refund-timing.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $log + '.json')) -FailureMessage 'Policy workspace acceptance failed'
        Write-Host 'Policy workspace command passed. Remaining workforce cases are separate.'
        return
    }
    if ($DatabaseSafety) {
        Assert-TestDisk
        Write-Host 'Dedicated isolated safety acceptance: restricted application login; separate rollback-only provisioning connection.'
        Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/database-runtime-role.test.ts', 'tests/integration/database-schema-safety.test.ts', '--maxWorkers=1', '--reporter=default', '--reporter=json', ('--outputFile=' + $log + '.json')) -FailureMessage 'Database safety acceptance failed'
        Write-Host 'Database safety command passed. The 19 provisioned workforce cases remain separate.'
        return
    }
    if ($FinancialSuite) {
        Assert-TestDisk
        $manifest = Join-Path $PSScriptRoot 'financial-integration-and-accounts-tests.txt'
        $suitePaths = @(Get-Content -LiteralPath $manifest | Where-Object { $_ -and !$_.StartsWith('#') })
        if ($suitePaths.Count -ne 34) { throw 'The authoritative financial suite must contain exactly 34 paths.' }
        foreach ($suitePath in $suitePaths) {
            if ($suitePath -notmatch '^tests/(integration|unit|api)/[a-z0-9-]+\.test\.ts$' -or !(Test-Path -LiteralPath $suitePath)) {
                throw "Invalid or missing financial suite path: $suitePath"
            }
        }
        Write-Host 'Stage D: authoritative 34-file Financial Integration and Accounts suite'
        Write-Host 'Prior A-C evidence: 18 December 2026, 16:54 Lagos; all 28 reconciliation cases passed.'
        Write-Host 'Provisioned workspace and privileged safety fixture tests retain their existing opt-in gates; skips are not passes.'
        $jsonReport = $log + '.json'
        $suiteArguments = @('node_modules/vitest/vitest.mjs', 'run') + $suitePaths + @('--maxWorkers=1', '--reporter=default', '--reporter=json', '--outputFile=' + $jsonReport)
        Invoke-AcceptanceNode -NodeArguments $suiteArguments -FailureMessage 'Stage D failed. Review the actual assertions before any further action'
        Write-Host "Stage D command passed. Review skipped-test prerequisites separately. JSON evidence: $jsonReport"
        return
    }
    Assert-TestDisk
    Write-Host 'Stage B: previously failing test only'
    Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/payment-reconciliation.test.ts', '-t', 'backfills unseen, recurring and terminal attempts from existing immutable observations', '--maxWorkers=1') -FailureMessage 'Stage B failed. Stage C was not started'
    Assert-TestDisk
    Write-Host 'Stage C: complete reconciliation integration file'
    Invoke-AcceptanceNode -NodeArguments @('node_modules/vitest/vitest.mjs', 'run', 'tests/integration/payment-reconciliation.test.ts', '--maxWorkers=1') -FailureMessage 'Stage C failed. Broader acceptance must wait'
    Write-Host 'Stages A-C passed. Stage D remains pending review of the authoritative financial suite.'
} finally {
    foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process') }
    $values.Clear()
    Remove-Variable runtime,setup,provisioner -ErrorAction SilentlyContinue
    Pop-Location
    Assert-TestDisk
    Write-Host "Evidence log: $log"
}
