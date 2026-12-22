import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, Pill } from 'lucide-react';
import { DoctorDiagnosisView } from './DoctorDiagnosisView';
import { DoctorPrescriptionView } from './DoctorPrescriptionView';
import type { DoctorDateFilterMode } from './DoctorEMRView';

export type DiagnosisSubTabId = 'diagnosis' | 'prescription';

export interface DoctorDiagnosisContainerViewProps {
  selectedEncounterId?: string;
  onNavigateTab?: (tabId: string) => void;
  dateFilterMode?: DoctorDateFilterMode;
  customDate?: string;
}

export const DoctorDiagnosisContainerView: React.FC<DoctorDiagnosisContainerViewProps> = ({
  selectedEncounterId,
  onNavigateTab,
  dateFilterMode,
  customDate,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab');
  const activeSubTab: DiagnosisSubTabId =
    subtabParam === 'prescription' ? 'prescription' : 'diagnosis';

  const [visitedSubTabs, setVisitedSubTabs] = useState<Set<DiagnosisSubTabId>>(
    () => new Set([activeSubTab])
  );

  useEffect(() => {
    setVisitedSubTabs((prev) => {
      if (prev.has(activeSubTab)) return prev;
      const next = new Set(prev);
      next.add(activeSubTab);
      return next;
    });
  }, [activeSubTab]);

  // Pre-mount tab con còn lại sau 50ms để chuyển tab tức thì và giữ nguyên state
  useEffect(() => {
    const timer = setTimeout(() => {
      setVisitedSubTabs(new Set(['diagnosis', 'prescription']));
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const handleSelectSubTab = (subTab: DiagnosisSubTabId) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'icd10-diagnosis');
      next.set('subtab', subTab);
      return next;
    });
    window.dispatchEvent(new CustomEvent('workspace-refresh'));
  };

  // Thanh sub-tab đặt trong cột phải (lg:col-span-8), đồng bộ giao diện với Tab 1 (Hàng chờ & Hồ sơ)
  const subTabBar = (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1.5 bg-slate-100/90 rounded-2xl border border-slate-200/80">
      <button
        type="button"
        onClick={() => handleSelectSubTab('diagnosis')}
        className={`flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
          activeSubTab === 'diagnosis'
            ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
        }`}
      >
        <FileText className="w-4 h-4 text-blue-600" />
        <span>Chẩn đoán bệnh</span>
      </button>

      <button
        type="button"
        onClick={() => handleSelectSubTab('prescription')}
        className={`flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
          activeSubTab === 'prescription'
            ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
        }`}
      >
        <Pill className="w-4 h-4 text-blue-600" />
        <span>Kê đơn thuốc &amp; Ký số</span>
      </button>
    </div>
  );

  return (
    <div>
      {visitedSubTabs.has('diagnosis') && (
        <div className={activeSubTab === 'diagnosis' ? 'block' : 'hidden'}>
          <DoctorDiagnosisView
            selectedEncounterId={selectedEncounterId}
            onNavigateTab={onNavigateTab}
            dateFilterMode={dateFilterMode}
            customDate={customDate}
            subTabHeader={subTabBar}
          />
        </div>
      )}

      {visitedSubTabs.has('prescription') && (
        <div className={activeSubTab === 'prescription' ? 'block' : 'hidden'}>
          <DoctorPrescriptionView
            selectedEncounterId={selectedEncounterId}
            onNavigateTab={onNavigateTab}
            dateFilterMode={dateFilterMode}
            customDate={customDate}
            subTabHeader={subTabBar}
          />
        </div>
      )}
    </div>
  );
};
