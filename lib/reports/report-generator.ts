/**
 * Report data contracts.
 *
 * An earlier client-side PDF/Excel exporter (jsPDF + SheetJS) lived in this
 * file. Nothing in the application called it, and both libraries carried
 * critical/high advisories, so it was removed in Phase 1 (see
 * docs/security/DEPENDENCY_REMEDIATION.md). Reports are generated as JSON by
 * app/api/reports/generate.
 */

export interface ReportData {
  scanSession: {
    id: number;
    sessionId: string;
    fileName: string;
    status: string;
    createdAt: string;
    completedAt?: string;
    totalChecks: number;
    completedChecks: number;
    riskScore?: number;
  };
  results: {
    id: number;
    ruleId: number;
    ruleName: string;
    ruleDescription: string;
    category: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    status: 'pass' | 'fail' | 'warning' | 'info';
    message: string;
    confidence: number;
    affectedItems?: string[];
    recommendations?: string[];
    createdAt: string;
  }[];
  summary: {
    totalResults: number;
    resultsByStatus: Record<string, number>;
    resultsBySeverity: Record<string, number>;
    resultsByCategory: Record<string, number>;
    riskDistribution: {
      critical: number;
      high: number;
      medium: number;
      low: number;
    };
  };
  organization?: {
    name: string;
    domain?: string;
  };
  user: {
    firstName: string;
    lastName: string;
    email: string;
  };
  systemInfo?: {
    lastLogin?: string;
    deviceName?: string;
    ipAddress?: string;
    userAgent?: string;
  };
}

export interface ReportOptions {
  format: 'pdf' | 'excel' | 'csv';
  includeCharts?: boolean;
  includeSummary?: boolean;
  includeDetails?: boolean;
  includeRecommendations?: boolean;
  filterBy?: {
    severity?: string[];
    status?: string[];
    category?: string[];
  };
  customFields?: string[];
  branding?: {
    logo?: string;
    companyName?: string;
    reportTitle?: string;
  };
}

// Utility function to generate report filename
export function generateReportFilename(
  scanSessionId: string, 
  format: string, 
  timestamp: Date = new Date()
): string {
  const dateStr = timestamp.toISOString().split('T')[0];
  const timeStr = timestamp.toTimeString().split(' ')[0].replace(/:/g, '-');
  return `appcompat-report-${scanSessionId}-${dateStr}-${timeStr}.${format}`;
}