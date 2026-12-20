export function newFinancialReportingScope(deploymentEnvironment: string) {
  return deploymentEnvironment === "production"
    ? ("UNCLASSIFIED" as const)
    : ("SYNTHETIC_QA" as const);
}

export const verifiedCompanyRecords = { reportingScope: "VERIFIED_COMPANY" } as const;
