import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Stethoscope, FileText, Calendar, ArrowLeft } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { Modal } from '../../components/common/Modal';
import { ZaloBotQrPanel } from '../../components/common/ZaloBotQrPanel';
import { ActiveExamBanner } from './components/ActiveExamBanner';
import type { EncounterItem } from '../../services/encounter/encounter.service';
import { DoctorPatientQueueView } from './DoctorPatientQueueView';
import { DoctorEMRView, type DoctorDateFilterMode } from './DoctorEMRView';
import { DoctorDiagnosisContainerView } from './DoctorDiagnosisContainerView';
import { useAuth } from '../../context/AuthContext';
import { doctorService } from '../../services/doctor/doctor.service';
import { doctorScheduleService } from '../../services/doctor/doctor-schedule.service';

function getMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatIsoToDdMmYyyy(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || 'dd/mm/yyyy';
}

export const DoctorWorkspaceView: React.FC = () => {
  const { user } = useAuth();

  // Tải trước thông tin bác sĩ & lịch trực tuần hiện tại ngay khi vào bàn làm việc
  useEffect(() => {
    async function prefetchSchedule() {
      try {
        let docId = user?.doctorId;
        if (!docId) {
          const cachedDocStr = localStorage.getItem('4am_cached_doctor');
          if (cachedDocStr) {
            const cachedDoc = JSON.parse(cachedDocStr);
            docId = cachedDoc?.doctorId;
          }
        }
        if (!docId && user?.id) {
          const doc = await doctorService.getDoctorByUserId(user.id);
          if (doc) {
            docId = doc.doctorId;
            localStorage.setItem('4am_cached_doctor', JSON.stringify(doc));
          }
        }

        if (docId) {
          const monday = getMonday(new Date());
          const fromDate = toDateStr(monday);
          const sunday = new Date(monday);
          sunday.setDate(sunday.getDate() + 6);
          const toDate = toDateStr(sunday);
          const cacheKey = `4am_cached_schedules_${docId}_${fromDate}`;

          if (!sessionStorage.getItem(cacheKey)) {
            const res = await doctorScheduleService.getSchedules({
              doctorId: docId,
              from: fromDate,
              to: toDate,
            });
            if (res) {
              sessionStorage.setItem(cacheKey, JSON.stringify(res));
              sessionStorage.setItem(`4am_cached_schedules_${fromDate}`, JSON.stringify(res));
            }
          }
        }
      } catch {
        // bỏ qua
      }
    }

    prefetchSchedule();
  }, [user]);

  // Quản lý bộ lọc mốc ngày khám (hiển thị nhỏ ở cạnh nút Làm mới)
  const [dateFilterMode, setDateFilterMode] = useState<DoctorDateFilterMode>('today');
  const [customDate, setCustomDate] = useState<string>(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const dateParams = useMemo(() => {
    let params: { date?: string; from?: string; to?: string } = {};
    const d = new Date();
    const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (dateFilterMode === 'today') {
      params = { date: todayStr };
    } else if (dateFilterMode === 'yesterday') {
      const y = new Date();
      y.setDate(y.getDate() - 1);
      const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
      params = { date: yesterdayStr };
    } else if (dateFilterMode === '7days') {
      const s = new Date();
      s.setDate(s.getDate() - 6);
      const sevenDaysAgoStr = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
      params = { from: sevenDaysAgoStr, to: todayStr };
    } else if (dateFilterMode === 'custom' && customDate) {
      params = { date: customDate };
    }
    return params;
  }, [dateFilterMode, customDate]);

  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    () => localStorage.getItem('doctor_selected_patient_id') || ''
  );
  const [isZaloQrModalOpen, setIsZaloQrModalOpen] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();

  // Tương thích link cũ ?tab=prescription -> chuyển vào subtab prescription của tab Chẩn đoán bệnh
  useEffect(() => {
    if (searchParams.get('tab') === 'prescription') {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'icd10-diagnosis');
        next.set('subtab', 'prescription');
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleNavigateTab = useCallback((tabId: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tabId === 'patient-queue') {
        next.delete('tab');
        next.delete('subtab');
      } else if (tabId === 'prescription') {
        next.set('tab', 'icd10-diagnosis');
        next.set('subtab', 'prescription');
      } else if (tabId === 'icd10-diagnosis') {
        next.set('tab', 'icd10-diagnosis');
        next.set('subtab', 'diagnosis');
      } else {
        next.set('tab', tabId);
        next.delete('subtab');
      }
      return next;
    });
  }, [setSearchParams]);

  const handleSelectPatient = useCallback(
    (encounterId: string, targetTab: 'emr-ai' | 'icd10-diagnosis' = 'emr-ai') => {
      setSelectedPatientId(encounterId);
      localStorage.setItem('doctor_selected_patient_id', encounterId);
      window.dispatchEvent(new CustomEvent('doctor-patient-selected', { detail: { encounterId } }));
      window.dispatchEvent(new CustomEvent('set-sidebar-open', { detail: { open: false, locked: true } }));
      handleNavigateTab(targetTab);
    },
    [handleNavigateTab]
  );

  // Mở ca từ khung "đang khám / tạm dừng": đưa bộ lọc về đúng ngày của ca đó,
  // nếu không màn khám không tìm thấy ca và hiển thị bệnh nhân đầu danh sách.
  const handleOpenSession = useCallback(
    (encounter: EncounterItem) => {
      const arrivedDate = encounter.arrivedAt.slice(0, 10);
      if (arrivedDate === toDateStr(new Date())) {
        setDateFilterMode('today');
      } else {
        setCustomDate(arrivedDate);
        setDateFilterMode('custom');
      }
      handleSelectPatient(encounter.encounterId);
    },
    [handleSelectPatient]
  );

  const activeTabParam = searchParams.get('tab');
  const isExamWorkspaceActive =
    activeTabParam === 'emr-ai' ||
    activeTabParam === 'icd10-diagnosis' ||
    activeTabParam === 'ecg-review';

  // Ẩn hoàn toàn sidebar điều hướng khi đang ở workspace khám bệnh; mở khóa lại khi quay về danh sách bệnh nhân
  useEffect(() => {
    if (isExamWorkspaceActive) {
      window.dispatchEvent(new CustomEvent('set-sidebar-open', { detail: { open: false, locked: true } }));
    } else {
      window.dispatchEvent(new CustomEvent('set-sidebar-open', { detail: { locked: false } }));
    }
    return () => {
      window.dispatchEvent(new CustomEvent('set-sidebar-open', { detail: { locked: false } }));
    };
  }, [isExamWorkspaceActive]);

  const tabs: WorkspaceTab[] = useMemo(() => [
    {
      id: 'emr-ai',
      label: 'Hồ sơ & Khám bệnh',
      icon: Stethoscope,
      component: (
        <DoctorEMRView
          selectedEncounterId={selectedPatientId}
          onNavigateTab={handleNavigateTab}
          dateFilterMode={dateFilterMode}
          customDate={customDate}
        />
      )
    },
    {
      id: 'icd10-diagnosis',
      label: 'Chẩn đoán bệnh',
      icon: FileText,
      component: (
        <DoctorDiagnosisContainerView
          selectedEncounterId={selectedPatientId}
          onNavigateTab={handleNavigateTab}
          dateFilterMode={dateFilterMode}
          customDate={customDate}
        />
      )
    }
  ], [selectedPatientId, handleNavigateTab, dateFilterMode, customDate]);

  // Cụm lọc ngày nhỏ gọn đặt ngay cạnh nút "Làm mới"
  const dateFilterAction = (
    <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs text-xs">
      <div className="flex items-center gap-1 px-1.5 text-slate-500 font-semibold text-[11px] shrink-0">
        <Calendar className="w-3.5 h-3.5 text-blue-600" />
      </div>
      {[
        { key: 'today', label: 'Hôm nay' },
        { key: 'yesterday', label: 'Hôm qua' },
        { key: '7days', label: '7 ngày' },
        { key: 'all', label: 'Tất cả' },
        { key: 'custom', label: 'Chọn ngày' },
      ].map((m) => {
        const isSelected = dateFilterMode === m.key;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => setDateFilterMode(m.key as DoctorDateFilterMode)}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer text-xs shrink-0 ${isSelected
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
          >
            {m.label}
          </button>
        );
      })}
      {dateFilterMode === 'custom' && (
        <label className="relative ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-slate-300 bg-white hover:border-blue-500 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 text-slate-800 font-mono font-bold cursor-pointer transition-all">
          <span>{formatIsoToDdMmYyyy(customDate)}</span>
          <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="date"
            value={customDate}
            onChange={(e) => setCustomDate(e.target.value)}
            onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
      )}
    </div>
  );

  const zaloFloatingWidget = (
    <>
      <button
        type="button"
        onClick={() => setIsZaloQrModalOpen(true)}
        title="Mở mã QR Zalo Bot"
        aria-label="Mở mã QR Zalo Bot"
        className="fixed bottom-6 right-6 z-40 w-13 h-13 rounded-full bg-[#0068FF] hover:bg-[#0057D9] text-white shadow-xl shadow-blue-600/30 hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer border-2 border-white"
      >
        <span className="font-black text-sm tracking-tight leading-none">Zalo</span>
      </button>

      <Modal
        isOpen={isZaloQrModalOpen}
        onClose={() => setIsZaloQrModalOpen(false)}
        maxWidth="4xl"
        title="Mã QR Zalo Bot — Nhận Phiếu Khám Tự Động"
        subtitle="Hướng dẫn bệnh nhân quét mã QR để liên kết SĐT & CCCD/CMND và nhận phiếu khám PDF qua Zalo"
      >
        <ZaloBotQrPanel />
      </Modal>
    </>
  );

  if (!isExamWorkspaceActive) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dateFilterAction}
        </div>
        <ActiveExamBanner onOpen={handleOpenSession} />
        <DoctorPatientQueueView
          dateFilterMode={dateFilterMode}
          customDate={customDate}
          selectedPatientId={selectedPatientId}
          onSelectPatient={handleSelectPatient}
        />
        {zaloFloatingWidget}
      </div>
    );
  }

  return (
    <>
      <WorkspaceContainer
        title="Bàn Làm Việc Bác Sĩ (Clinical Workspace)"
        subtitle="Quản lý danh sách hàng chờ, tóm tắt AI hồ sơ EMR, chẩn đoán ICD-10 và kê đơn ký số đồng bộ trên 1 giao diện"
        icon={Stethoscope}
        tabs={tabs}
        defaultTabId="emr-ai"
        leftActions={
          <button
            type="button"
            onClick={() => handleNavigateTab('patient-queue')}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200/90 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Danh sách bệnh nhân</span>
          </button>
        }
      />
      {zaloFloatingWidget}
    </>
  );
};
