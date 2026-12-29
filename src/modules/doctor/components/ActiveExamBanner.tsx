import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, PauseCircle, PlayCircle, Stethoscope } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useWorkspaceRefresh } from '../../../components/common/WorkspaceContainer';
import { doctorService } from '../../../services/doctor/doctor.service';
import { clinicalExamService } from '../../../services/doctor/clinical-exam.service';
import { encounterService, isExamPaused, type EncounterItem } from '../../../services/encounter/encounter.service';

interface ActiveExamBannerProps {
  onOpen: (encounter: EncounterItem) => void;
}

/**
 * Các ca bác sĩ đang khám / tạm dừng. Không phụ thuộc bộ lọc ngày của danh sách,
 * để bác sĩ thoát ra vào lại vẫn thấy ca còn dang dở (kể cả ca của hôm trước).
 */
export const ActiveExamBanner: React.FC<ActiveExamBannerProps> = ({ onOpen }) => {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<EncounterItem[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    try {
      const doctorId =
        user?.doctorId || (user?.id ? (await doctorService.getDoctorByUserId(user.id))?.doctorId : undefined);
      if (!doctorId) return;
      const list = await encounterService.getEncounters({ doctorId, status: 'in_progress' });
      setSessions(list);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [user?.doctorId, user?.id]);

  useEffect(() => {
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const interval = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [load]);

  useWorkspaceRefresh(() => void load());

  const run = async (encounter: EncounterItem, action: 'pause' | 'resume') => {
    setBusyId(encounter.encounterId);
    setActionError('');
    try {
      if (action === 'pause') {
        await clinicalExamService.pauseExamination(encounter.encounterId);
        window.dispatchEvent(new CustomEvent('workspace-refresh'));
      } else {
        await clinicalExamService.startExamination(encounter.encounterId);
        onOpen(encounter);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể cập nhật ca khám.');
      void load();
    } finally {
      setBusyId('');
    }
  };

  if (loadFailed && sessions.length === 0) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        Không tải được ca đang khám và tạm dừng.{' '}
        <button type="button" onClick={() => void load()} className="font-bold underline cursor-pointer">
          Thử lại
        </button>
      </div>
    );
  }
  if (sessions.length === 0) return null;

  const active = sessions.filter((e) => !isExamPaused(e));
  const hasActive = active.length > 0;

  return (
    <section
      aria-label="Ca đang khám và tạm dừng"
      className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100 overflow-hidden"
    >
      {[...active, ...sessions.filter(isExamPaused)].map((enc) => {
        const paused = isExamPaused(enc);
        const isBusy = busyId === enc.encounterId;
        return (
          <div
            key={enc.encounterId}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 ${paused ? 'bg-amber-50/60' : 'bg-blue-50/70'}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {paused ? (
                <PauseCircle className="w-6 h-6 text-amber-600 shrink-0" />
              ) : (
                <Stethoscope className="w-6 h-6 text-blue-700 shrink-0" />
              )}
              <div className="min-w-0">
                <p className={`text-xs font-bold ${paused ? 'text-amber-800' : 'text-blue-800'}`}>
                  {paused ? 'Đang tạm dừng' : 'Đang khám'}
                </p>
                <p className="text-sm font-extrabold text-slate-900 truncate">{enc.patient?.fullName || 'Bệnh nhân'}</p>
                <p className="text-[11px] text-slate-500">
                  {enc.encounterCode}, tiếp nhận ngày {new Date(enc.arrivedAt).toLocaleDateString('vi-VN')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpen(enc)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Mở hồ sơ
              </button>
              <button
                type="button"
                onClick={() => void run(enc, paused ? 'resume' : 'pause')}
                disabled={Boolean(busyId) || (paused && hasActive)}
                title={paused && hasActive ? 'Hãy tạm dừng ca đang khám trước' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${paused ? 'bg-blue-600 hover:bg-blue-700' : 'bg-amber-600 hover:bg-amber-700'}`}
              >
                {isBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : paused ? (
                  <PlayCircle className="w-3.5 h-3.5" />
                ) : (
                  <PauseCircle className="w-3.5 h-3.5" />
                )}
                {paused ? 'Tiếp tục khám' : 'Tạm dừng khám'}
              </button>
            </div>
          </div>
        );
      })}
      {actionError && (
        <p role="alert" className="px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50">
          {actionError}
        </p>
      )}
    </section>
  );
};
