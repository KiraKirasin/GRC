import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import {
  RiskItem,
  genRiskEntityId,
  nextRiskCode,
  normalizeRiskItem,
} from '../types';
import { apiFetch } from '../lib/api';

interface RiskContextType {
  risks: RiskItem[];
  addRisk: (risk: Omit<RiskItem, 'id' | 'createdAt' | 'updatedAt' | 'riskCode'> & { riskCode?: string }) => Promise<RiskItem>;
  updateRisk: (id: string, risk: Partial<RiskItem>) => Promise<RiskItem | undefined>;
  deleteRisk: (id: string) => Promise<void>;
  getRisk: (id: string) => RiskItem | undefined;
}

const RiskContext = createContext<RiskContextType | undefined>(undefined);

function loadRisks(): RiskItem[] {
  try {
    const saved = localStorage.getItem('grc-risks');
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r: Partial<RiskItem>) => normalizeRiskItem(r));
  } catch {
    return [];
  }
}

export function RiskProvider({ children }: { children: ReactNode }) {
  const [risks, setRisks] = useState<RiskItem[]>(loadRisks);

  useEffect(() => {
    apiFetch('/api/risks')
      .then((res) => res.ok ? res.json() : Promise.reject(new Error('Failed to load risks')))
      .then((data: RiskItem[]) => setRisks(data.map(normalizeRiskItem)))
      .catch(() => setRisks(loadRisks()));
  }, []);

  useEffect(() => {
    localStorage.setItem('grc-risks', JSON.stringify(risks));
  }, [risks]);

  const addRisk = useCallback(async (data: Omit<RiskItem, 'id' | 'createdAt' | 'updatedAt' | 'riskCode'> & { riskCode?: string }): Promise<RiskItem> => {
    const payload = { ...data, riskCode: data.riskCode?.trim() || nextRiskCode(risks) };
    try {
      const res = await apiFetch('/api/risks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const created = normalizeRiskItem(await res.json() as RiskItem);
        setRisks((prev) => [created, ...prev]);
        return created;
      }
    } catch { /* fallback below */ }

    const now = new Date().toISOString();
    const created = normalizeRiskItem({ ...payload, id: genRiskEntityId(), createdAt: now, updatedAt: now });
    setRisks((prev) => [created, ...prev]);
    return created;
  }, [risks]);

  const updateRisk = useCallback(async (id: string, data: Partial<RiskItem>): Promise<RiskItem | undefined> => {
    try {
      const res = await apiFetch(`/api/risks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const updated = normalizeRiskItem(await res.json() as RiskItem);
        setRisks((prev) => prev.map((r) => r.id === id ? updated : r));
        return updated;
      }
    } catch { /* fallback below */ }

    let updated: RiskItem | undefined;
    setRisks((prev) => prev.map((r) => {
      if (r.id !== id) return r;
      updated = normalizeRiskItem({ ...r, ...data, id: r.id, createdAt: r.createdAt, updatedAt: new Date().toISOString() });
      return updated;
    }));
    return updated;
  }, []);

  const deleteRisk = useCallback(async (id: string): Promise<void> => {
    try {
      const res = await apiFetch(`/api/risks/${id}`, { method: 'DELETE' });
      if (res.ok || res.status === 204) {
        setRisks((prev) => prev.filter((r) => r.id !== id));
        return;
      }
    } catch { /* fallback below */ }
    setRisks((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const getRisk = useCallback(
    (id: string) => risks.find((r) => r.id === id),
    [risks],
  );

  return (
    <RiskContext.Provider value={{ risks, addRisk, updateRisk, deleteRisk, getRisk }}>
      {children}
    </RiskContext.Provider>
  );
}

export function useRisks() {
  const ctx = useContext(RiskContext);
  if (!ctx) throw new Error('useRisks must be used within RiskProvider');
  return ctx;
}
