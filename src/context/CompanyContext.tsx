import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiFetch } from '../lib/api';
import { COMPANIES, type Company } from '../types';

interface CompanyContextValue {
  companies: Company[];
  companyNames: string[];
  refreshCompanies: () => Promise<void>;
}

const CompanyContext = createContext<CompanyContextValue | undefined>(undefined);

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [companies, setCompanies] = useState<Company[]>(COMPANIES.map((legalName, index) => ({
    id: `legacy-${index}`,
    legalName,
    country: '',
    city: '',
    address: '',
    management: '',
    createdAt: '',
    updatedAt: '',
  })));

  const refreshCompanies = useCallback(async () => {
    const response = await apiFetch('/api/companies');
    if (!response.ok) throw new Error('Failed to load companies');
    const data = await response.json() as Company[];
    setCompanies(data);
  }, []);

  useEffect(() => {
    void refreshCompanies().catch(() => undefined);
  }, [refreshCompanies]);

  const value = useMemo(() => ({
    companies,
    companyNames: companies.map(company => company.legalName),
    refreshCompanies,
  }), [companies, refreshCompanies]);

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompanyDirectory(): CompanyContextValue {
  const context = useContext(CompanyContext);
  if (!context) throw new Error('useCompanyDirectory must be used within CompanyProvider');
  return context;
}