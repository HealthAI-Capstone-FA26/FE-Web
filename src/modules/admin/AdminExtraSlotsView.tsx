import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Loader2,
  Lock,
  Unlock,
  Save,
  CheckCircle2,
  AlertCircle,
  Info,
  Users,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Layers,
} from 'lucide-react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  securityConfigService,
  type SecurityConfig,
} from '../../services/security-config/security-config.service';
import {
  queueTicketService,
  type DailySlotSummary,
  type SlotWindowSummary,
} from '../../services/queue/queue-ticket.service';

const getTodayLocalDate = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const isSlotWindowPast = (dateStr: string, endTimeStr: string): boolean => {
  const parts = dateStr.split('-').map(Number);
  const timeParts = endTimeStr.split(':').map(Number);
  if (parts.length !== 3 || timeParts.length < 2) return false;
  const [y, m, d] = parts;
  const [hh, mm] = timeParts;
  if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return false;
  const slotEnd = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Date.now() >= slotEnd.getTime();
};

const SESSION_LABELS: Record<string, { label: string; cls: string }> = {
  morning: { label: 'Ca Sáng', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  afternoon: { label: 'Ca Chiều', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  evening: { label: 'Ca Tối', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
};

export const AdminExtraSlotsView: React.FC = () => {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayLocalDate);
  const [summary, setSummary] = useState<DailySlotSummary | null>(null);
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig | null>(null);

  // Tầng 1: cấu hình tổng
  const [capacityDraft, setCapacityDraft] = useState<number>(0);
  const [blockDraft, setBlockDraft] = useState<boolean>(false);
  const [isSavingGlobal, setIsSavingGlobal] = useState<boolean>(false);

  // Tầng 2: phân bổ & khóa theo khung
  const [windowDrafts, setWindowDrafts] = useState<Record<string, string>>({});
  const [savingWindow, setSavingWindow] = useState<string | null>(null);
  const [lockingTarget, setLockingTarget] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({ type, message });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    },
    [],
  );

  const fetchAll = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoading(true);
      }
      try {
        const [slotData, cfgData] = await Promise.all([
          queueTicketService.getSlotSummary(selectedDate),
          securityConfigService.getConfig(),
        ]);
        setSummary(slotData);
        setSecurityConfig(cfgData);
        setCapacityDraft(cfgData.extraSlotCapacity ?? 0);
        setBlockDraft(Boolean(cfgData.extraSlotBlock));

        const nextDrafts: Record<string, string> = {};
        for (const s of slotData.slots || []) {
          nextDrafts[s.startTime] = String(s.extraAllocated ?? 0);
        }
        setWindowDrafts(nextDrafts);
      } catch (err: any) {
        console.error('Lỗi tải dữ liệu Extra Slot:', err);
        showToast(
          err?.message || 'Không thể tải dữ liệu điều phối Extra Slot từ máy chủ.',
          'error',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [selectedDate, showToast],
  );

  useEffect(() => {
    void fetchAll(false);
  }, [fetchAll]);

  useWorkspaceRefresh(() => {
    void fetchAll(true);
  });

  const hasGlobalChanges = Boolean(
    securityConfig &&
      (capacityDraft !== (securityConfig.extraSlotCapacity ?? 0) ||
        blockDraft !== Boolean(securityConfig.extraSlotBlock)),
  );

  const handleSaveGlobalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedCap = Math.max(0, Math.floor(Number(capacityDraft) || 0));
    setIsSavingGlobal(true);
    try {
      const updated = await securityConfigService.updateConfig({
        extraSlotCapacity: normalizedCap,
        extraSlotBlock: blockDraft,
      });
      setSecurityConfig(updated);
      setCapacityDraft(updated.extraSlotCapacity ?? normalizedCap);
      setBlockDraft(Boolean(updated.extraSlotBlock));
      showToast(
        blockDraft
          ? `Đã lưu cấu hình: Khóa tổng Extra Slot (hạn mức ${normalizedCap} suất/ngày).`
          : `Đã lưu cấu hình: Mở tổng Extra Slot với hạn mức ${normalizedCap} suất/ngày.`,
        'success',
      );
      await fetchAll(true);
    } catch (err: any) {
      showToast(err?.message || 'Không thể lưu cấu hình tổng Extra Slot.', 'error');
    } finally {
      setIsSavingGlobal(false);
    }
  };

  const handleAllocateWindow = async (slot: SlotWindowSummary) => {
    if (isSlotWindowPast(selectedDate, slot.endTime)) {
      showToast(`Khung ${slot.startTime} - ${slot.endTime} đã qua giờ, không thể phân bổ Extra Slot.`, 'error');
      return;
    }
    const raw = windowDrafts[slot.startTime];
    const parsed = Number(raw);
    if (raw === '' || Number.isNaN(parsed) || !Number.isInteger(parsed) || parsed < 0) {
      showToast('Số suất Extra phải là số nguyên không âm (>= 0).', 'error');
      return;
    }
    if (parsed < slot.extraCount) {
      showToast(
        `Khung ${slot.startTime} đã cấp ${slot.extraCount} vé Extra, không thể giảm phân bổ thấp hơn ${slot.extraCount}.`,
        'error',
      );
      return;
    }

    setSavingWindow(slot.startTime);
    try {
      const res = await queueTicketService.allocateExtraSlot({
        date: selectedDate,
        startTime: slot.startTime,
        allocatedCount: parsed,
      });
      showToast(
        `Đã cập nhật khung ${slot.startTime}: phân bổ ${parsed} suất Extra (còn ${res.unallocated} suất chưa phân bổ).`,
        'success',
      );
      await fetchAll(true);
    } catch (err: any) {
      showToast(
        err?.data?.message || err?.message || `Không thể phân bổ Extra Slot cho khung ${slot.startTime}.`,
        'error',
      );
    } finally {
      setSavingWindow(null);
    }
  };

  const handleToggleLockWindow = async (slot: SlotWindowSummary) => {
    const nextLocked = !slot.extraLocked;
    setLockingTarget(slot.startTime);
    try {
      await queueTicketService.lockExtraSlot({
        date: selectedDate,
        startTime: slot.startTime,
        isLocked: nextLocked,
      });
      showToast(
        nextLocked
          ? `Đã khóa Extra Slot khung ${slot.startTime} - ${slot.endTime}.`
          : `Đã mở khóa Extra Slot khung ${slot.startTime} - ${slot.endTime}.`,
        'success',
      );
      await fetchAll(true);
    } catch (err: any) {
      showToast(
        err?.data?.message || err?.message || 'Không thể thay đổi trạng thái khóa khung giờ.',
        'error',
      );
    } finally {
      setLockingTarget(null);
    }
  };

  const handleLockAllDay = async (isLocked: boolean) => {
    setLockingTarget('ALL');
    try {
      await queueTicketService.lockExtraSlot({
        date: selectedDate,
        isLocked,
      });
      showToast(
        isLocked
          ? `Đã khóa tất cả các khung Extra đã phân bổ trong ngày ${selectedDate}.`
          : `Đã mở khóa tất cả các khung Extra đã phân bổ trong ngày ${selectedDate}.`,
        'success',
      );
      await fetchAll(true);
    } catch (err: any) {
      showToast(
        err?.data?.message || err?.message || 'Không thể khóa/mở khóa tất cả khung trong ngày.',
        'error',
      );
    } finally {
      setLockingTarget(null);
    }
  };

  if (isLoading && !summary) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[380px] bg-white rounded-3xl border border-slate-200 p-8">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
        <p className="text-sm font-bold text-slate-700">Đang tải dữ liệu điều phối Extra Slot...</p>
      </div>
    );
  }

  const extra = summary?.extra;
  const totals = summary?.totals;
  const slots = summary?.slots || [];
  const hasAnyActiveOrUpcomingWindow = slots.some((s) => !isSlotWindowPast(selectedDate, s.endTime));

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold shadow-xs animate-in fade-in duration-150 ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : toast.type === 'error'
              ? 'bg-rose-50 text-rose-900 border-rose-200'
              : 'bg-blue-50 text-blue-900 border-blue-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-600 text-xs px-2 py-0.5 bg-transparent border-none cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Khối 1: Thanh điều khiển ngày & Tầng 1 (Cấu hình tổng trong ngày) */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Điều Phối &amp; Phân Bổ Suất Phụ Walk-in (Extra Slot)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tầng 1 kiểm soát hạn mức &amp; công tắc tổng toàn phòng khám; Tầng 2 phân bổ và khóa/mở riêng từng khung giờ.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || getTodayLocalDate())}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Form Tầng 1 */}
        <form
          onSubmit={handleSaveGlobalConfig}
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-slate-50/80 border border-slate-200/70 rounded-2xl p-4"
        >
          {/* Công tắc tổng */}
          <div className="lg:col-span-4 flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-200/80 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                {blockDraft ? (
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                )}
                <span>Công tắc tổng Extra Slot</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {blockDraft
                  ? 'Đang KHÓA tổng — Kiosk không cấp thêm suất phụ'
                  : 'Đang MỞ tổng — cho phép cấp suất phụ theo khung'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!blockDraft}
              onClick={() => setBlockDraft((prev) => !prev)}
              className={`w-12 h-7 flex items-center rounded-full p-1 cursor-pointer transition-colors border shrink-0 ${
                !blockDraft
                  ? 'bg-emerald-600 border-emerald-600'
                  : 'bg-rose-500 border-rose-500'
              }`}
              title={blockDraft ? 'Bấm để MỞ tổng Extra Slot' : 'Bấm để KHÓA tổng Extra Slot'}
            >
              <div
                className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform text-[10px] font-bold flex items-center justify-center ${
                  !blockDraft ? 'translate-x-5 text-emerald-600' : 'translate-x-0 text-rose-600'
                }`}
              >
                {!blockDraft ? '✓' : '✕'}
              </div>
            </button>
          </div>

          {/* Hạn mức tối đa / ngày */}
          <div className="lg:col-span-4 flex items-center justify-between gap-3 bg-white rounded-xl border border-slate-200/80 px-3.5 py-2.5">
            <div>
              <label htmlFor="extra-capacity-input" className="text-xs font-extrabold text-slate-800 block">
                Hạn mức tối đa / ngày
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tổng suất Extra toàn phòng khám
              </p>
            </div>
            <input
              id="extra-capacity-input"
              type="number"
              min={0}
              step={1}
              value={capacityDraft}
              onChange={(e) => setCapacityDraft(Math.max(0, Number(e.target.value) || 0))}
              className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 text-center text-sm font-black text-blue-900 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none tabular-nums"
            />
          </div>

          {/* Nút lưu & thao tác nhanh cả ngày */}
          <div className="lg:col-span-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="submit"
              disabled={isSavingGlobal || !hasGlobalChanges}
              className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border-none transition-all cursor-pointer ${
                hasGlobalChanges && !isSavingGlobal
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {isSavingGlobal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Lưu cấu hình tổng</span>
            </button>

            <button
              type="button"
              disabled={lockingTarget !== null || !extra || extra.allocated === 0 || !hasAnyActiveOrUpcomingWindow}
              onClick={() => handleLockAllDay(true)}
              className="px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="Khóa tất cả khung đã phân bổ trong ngày"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Khóa cả ngày</span>
            </button>

            <button
              type="button"
              disabled={lockingTarget !== null || !extra || extra.allocated === 0 || !hasAnyActiveOrUpcomingWindow}
              onClick={() => handleLockAllDay(false)}
              className="px-3 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="Mở khóa tất cả khung đã phân bổ trong ngày"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Mở cả ngày</span>
            </button>
          </div>
        </form>
      </div>

      {/* Khối 2: 4 thẻ KPI tổng quan trong ngày */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Hạn mức Extra / ngày
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                extra?.blocked
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {extra?.blocked ? 'Đang khóa tổng' : 'Đang mở'}
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2 tabular-nums">
            {extra?.capacity ?? 0} <span className="text-xs font-semibold text-slate-400">suất</span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Đã phân bổ / Chưa phân bổ
            </span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-blue-700 mt-2 tabular-nums">
            {extra?.allocated ?? 0}{' '}
            <span className="text-sm font-bold text-slate-400">/ còn {extra?.unallocated ?? 0}</span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Vé Extra đã phát / Còn lại
            </span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 mt-2 tabular-nums">
            {extra?.used ?? 0}{' '}
            <span className="text-sm font-bold text-slate-400">/ còn {extra?.remaining ?? 0}</span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tải thường trong ngày
            </span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2 tabular-nums">
            {(totals?.onlineCount ?? 0) + (totals?.followUpCount ?? 0) + (totals?.walkInCount ?? 0)}{' '}
            <span className="text-sm font-bold text-slate-400">/ {totals?.totalCapacity ?? 0} chỗ</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Online: <strong>{totals?.onlineCount ?? 0}</strong> · Tái khám:{' '}
            <strong>{totals?.followUpCount ?? 0}</strong> · Walk-in:{' '}
            <strong>{totals?.walkInCount ?? 0}</strong>
          </p>
        </div>
      </div>

      {/* Khối 3: Bảng theo dõi & phân bổ 6 khung giờ */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Lưu Lượng &amp; Phân Bổ Extra Slot Theo Khung Giờ ({selectedDate})</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Giảm phân bổ của khung chưa dùng hết sẽ trả suất dư về quỹ <strong>Chưa phân bổ</strong> để cấp cho khung khác.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-extrabold uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4">Khung giờ &amp; Ca</th>
                <th className="py-3.5 px-4">Tải thường (Online / Tái khám / Walk-in)</th>
                <th className="py-3.5 px-4 text-center">Chỗ thường còn</th>
                <th className="py-3.5 px-4 text-center">Phân bổ Extra</th>
                <th className="py-3.5 px-4 text-center">Extra đã dùng / còn</th>
                <th className="py-3.5 px-4 text-center">Trạng thái &amp; Khóa khung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slots.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 font-medium">
                    Không có dữ liệu khung giờ cho ngày {selectedDate}.
                  </td>
                </tr>
              ) : (
                slots.map((slot) => {
                  const sessionMeta = SESSION_LABELS[slot.session] || {
                    label: slot.session,
                    cls: 'bg-slate-100 text-slate-600 border-slate-200',
                  };
                  const draftVal = windowDrafts[slot.startTime] ?? String(slot.extraAllocated);
                  const isWindowChanged = Number(draftVal) !== slot.extraAllocated;
                  const maxForWindow = slot.extraAllocated + (extra?.unallocated ?? 0);
                  const isFullNormal = slot.totalCapacity > 0 && slot.remainingSeats === 0;
                  const isNoSchedule = slot.totalCapacity === 0;
                  const isPastWindow = isSlotWindowPast(selectedDate, slot.endTime);

                  return (
                    <tr
                      key={slot.startTime}
                      className={`transition-colors ${isPastWindow ? 'bg-slate-50/70 opacity-75' : 'hover:bg-slate-50/70'}`}
                    >
                      {/* Khung giờ & Ca */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-slate-900">
                            {slot.startTime} - {slot.endTime}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sessionMeta.cls}`}
                          >
                            {sessionMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Bác sĩ trực: <strong className="text-slate-700">{slot.activeDoctorCount}</strong>
                        </p>
                      </td>

                      {/* Tải thường */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold border border-blue-100">
                            Online: {slot.onlineCount}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 font-semibold border border-purple-100">
                            Tái khám: {slot.followUpCount}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 font-semibold border border-teal-100">
                            Walk-in: {slot.walkInCount}
                            {slot.walkInHoldingCount > 0 ? ` (+${slot.walkInHoldingCount} giữ chỗ)` : ''}
                          </span>
                        </div>
                      </td>

                      {/* Chỗ thường còn */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap tabular-nums">
                        {isNoSchedule ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                            Chưa có lịch BS
                          </span>
                        ) : isFullNormal ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200">
                              Đã đầy
                            </span>
                            <span className="text-[10px] text-slate-400">
                              0 / {slot.totalCapacity} chỗ
                            </span>
                          </div>
                        ) : (
                          <span className="font-extrabold text-emerald-700">
                            {slot.remainingSeats}{' '}
                            <span className="font-normal text-slate-400">/ {slot.totalCapacity}</span>
                          </span>
                        )}
                      </td>

                      {/* Phân bổ Extra */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min={slot.extraCount}
                              max={Math.max(slot.extraCount, maxForWindow)}
                              step={1}
                              disabled={isPastWindow}
                              title={isPastWindow ? 'Khung giờ đã qua — ngưng cấp Extra Slot' : undefined}
                              value={draftVal}
                              onChange={(e) =>
                                setWindowDrafts((prev) => ({
                                  ...prev,
                                  [slot.startTime]: e.target.value,
                                }))
                              }
                              className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 text-center text-xs font-extrabold text-slate-900 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none tabular-nums disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                            />
                            <button
                              type="button"
                              disabled={isPastWindow || savingWindow === slot.startTime || !isWindowChanged}
                              onClick={() => handleAllocateWindow(slot)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border-none transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                !isPastWindow && isWindowChanged && savingWindow !== slot.startTime
                                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              {savingWindow === slot.startTime ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Save className="w-3 h-3" />
                              )}
                              <span>Lưu</span>
                            </button>
                          </div>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {isPastWindow ? 'Đã qua giờ' : `Tối đa: ${maxForWindow}`}
                          </span>
                        </div>
                      </td>

                      {/* Extra đã dùng / còn lại */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap tabular-nums">
                        {slot.extraAllocated === 0 ? (
                          <span className="text-slate-400">0 / 0</span>
                        ) : (
                          <div className="inline-flex flex-col items-center">
                            <span className="font-extrabold text-slate-900">
                              {slot.extraCount}{' '}
                              <span className="font-normal text-slate-400">/ {slot.extraAllocated}</span>
                            </span>
                            <span className="text-[10px] font-semibold text-amber-700">
                              Còn {slot.extraRemaining} suất
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Trạng thái & Khóa khung */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {isPastWindow ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-200/80 text-slate-600 border border-slate-300">
                              Đã qua giờ
                            </span>
                          ) : slot.extraAllocated === 0 ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                              Chưa phân bổ
                            </span>
                          ) : slot.extraLocked || extra?.blocked ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              {extra?.blocked && !slot.extraLocked ? 'Khóa do tổng' : 'Đang khóa'}
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Đang mở
                            </span>
                          )}

                          <button
                            type="button"
                            disabled={
                              isPastWindow ||
                              slot.extraAllocated === 0 ||
                              lockingTarget === slot.startTime ||
                              lockingTarget === 'ALL'
                            }
                            onClick={() => handleToggleLockWindow(slot)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              slot.extraLocked
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            }`}
                          >
                            {lockingTarget === slot.startTime ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : slot.extraLocked ? (
                              <Unlock className="w-3 h-3" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                            <span>{slot.extraLocked ? 'Mở' : 'Khóa'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
