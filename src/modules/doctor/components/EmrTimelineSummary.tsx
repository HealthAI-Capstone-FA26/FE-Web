import React from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  HeartPulse,
  Star,
  Stethoscope,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  extractLatestVitals,
  extractParaclinicalSummary,
  type IndexedTimelineEvent,
} from '../emrTimeline.utils';

interface EmrTimelineSummaryProps {
  items: IndexedTimelineEvent[];
  onJumpToEvent: (eventKey: string) => void;
}

export const EmrTimelineSummary: React.FC<EmrTimelineSummaryProps> = ({ items, onJumpToEvent }) => {
  const counts = {
    intake: items.filter((i) => i.group === 'intake_vitals').length,
    clinical: items.filter((i) => i.group === 'clinical').length,
    paraclinical: items.filter((i) => i.group === 'paraclinical').length,
    diagnosis: items.filter((i) => i.group === 'diagnosis_treatment').length,
  };

  const latestVitals = extractLatestVitals(items);
  const paraclinicalList = extractParaclinicalSummary(items);

  const latestDiagnosis = [...items]
    .filter((i) => i.event.type === 'diagnosis')
    .sort((a, b) => {
      const typeWeight = (t?: string) => (t === 'final' ? 2 : t === 'initial' ? 1 : 0);
      const tDiff = typeWeight(b.data.diagnosisType) - typeWeight(a.data.diagnosisType);
      if (tDiff !== 0) return tDiff;

      const pDiff = Number(Boolean(b.data.isPrimary)) - Number(Boolean(a.data.isPrimary));
      if (pDiff !== 0) return pDiff;

      return new Date(b.event.occurredAt).getTime() - new Date(a.event.occurredAt).getTime();
    })[0];

  return (
    <div className="space-y-3.5">
      {/* Thống kê nhanh theo nhóm */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Tổng quan sự kiện ({items.length})
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center justify-between">
            <span className="text-slate-600 font-medium">Tiếp nhận / SH</span>
            <span className="font-extrabold text-blue-700 tabular-nums">{counts.intake}</span>
          </div>
          <div className="p-2 rounded-xl bg-purple-50/70 border border-purple-100 flex items-center justify-between">
            <span className="text-slate-600 font-medium">Lâm sàng</span>
            <span className="font-extrabold text-purple-700 tabular-nums">{counts.clinical}</span>
          </div>
          <div className="p-2 rounded-xl bg-teal-50/70 border border-teal-100 flex items-center justify-between">
            <span className="text-slate-600 font-medium">Cận lâm sàng</span>
            <span className="font-extrabold text-teal-700 tabular-nums">{counts.paraclinical}</span>
          </div>
          <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-100 flex items-center justify-between">
            <span className="text-slate-600 font-medium">CĐ & Điều trị</span>
            <span className="font-extrabold text-amber-800 tabular-nums">{counts.diagnosis}</span>
          </div>
        </div>
      </div>

      {/* Sinh hiệu mới nhất */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Sinh hiệu mới nhất
          </span>
          {latestVitals?.eventKey && (
            <button
              type="button"
              onClick={() => onJumpToEvent(latestVitals.eventKey!)}
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              Đi tới →
            </button>
          )}
        </div>

        {!latestVitals ? (
          <div className="text-xs text-slate-400 py-2">Chưa có dữ liệu đo sinh hiệu.</div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div
              className={`p-2.5 rounded-xl border ${
                latestVitals.hr?.abnormal
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-slate-50/80 border-slate-200/70 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                <HeartPulse className="w-3 h-3 text-rose-500" />
                <span>Nhịp tim</span>
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                {latestVitals.hr ? `${latestVitals.hr.value} ${latestVitals.hr.unit}` : '—'}
              </div>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                latestVitals.bp?.abnormal
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-slate-50/80 border-slate-200/70 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                <Activity className="w-3 h-3 text-blue-500" />
                <span>Huyết áp</span>
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                {latestVitals.bp ? `${latestVitals.bp.value} ${latestVitals.bp.unit}` : '—'}
              </div>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                latestVitals.spo2?.abnormal
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-slate-50/80 border-slate-200/70 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                <Wind className="w-3 h-3 text-teal-500" />
                <span>SpO₂</span>
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                {latestVitals.spo2 ? `${latestVitals.spo2.value}${latestVitals.spo2.unit}` : '—'}
              </div>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                latestVitals.temp?.abnormal
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-slate-50/80 border-slate-200/70 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                <Thermometer className="w-3 h-3 text-amber-500" />
                <span>Nhiệt độ</span>
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                {latestVitals.temp ? `${latestVitals.temp.value} ${latestVitals.temp.unit}` : '—'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cận lâm sàng & Trạng thái */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <FlaskConical className="w-3.5 h-3.5 text-indigo-500" />
          <span>Cận lâm sàng ({paraclinicalList.length})</span>
        </div>

        {paraclinicalList.length === 0 ? (
          <div className="text-xs text-slate-400 py-1">Chưa có chỉ định cận lâm sàng.</div>
        ) : (
          <div className="space-y-1.5 max-h-[180px] overflow-y-auto custom-scrollbar pr-0.5">
            {paraclinicalList.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => onJumpToEvent(p.eventKey)}
                className="w-full text-left px-2.5 py-2 rounded-xl bg-slate-50/80 hover:bg-blue-50/70 border border-slate-200/70 flex items-center justify-between gap-2 transition cursor-pointer"
              >
                <span className="text-xs font-semibold text-slate-800 truncate">{p.name}</span>
                {p.done ? (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      p.abnormalCount > 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{p.abnormalCount > 0 ? 'Bất thường' : 'Có KQ'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 shrink-0">
                    <Clock className="w-3 h-3" />
                    <span>Chờ</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Chẩn đoán gần nhất */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-xs space-y-2">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <Stethoscope className="w-3.5 h-3.5 text-amber-600" />
          <span>Chẩn đoán gần nhất</span>
        </div>

        {!latestDiagnosis ? (
          <div className="text-xs text-slate-400 py-1">Chưa có chẩn đoán được ghi nhận.</div>
        ) : (
          <button
            type="button"
            onClick={() => onJumpToEvent(latestDiagnosis.key)}
            className="w-full text-left p-2.5 rounded-xl bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200/80 transition cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold uppercase text-amber-800">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-3 h-3" />
                <span>{latestDiagnosis.data.diagnosisType === 'final' ? 'Chính thức' : 'Sơ bộ'}</span>
              </span>
              {latestDiagnosis.data.isPrimary && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-extrabold normal-case">
                  <Star className="w-2.5 h-2.5 fill-current" />
                  <span>Chính</span>
                </span>
              )}
            </div>
            <div className="text-xs font-extrabold text-slate-900 leading-snug">
              {latestDiagnosis.data.diagnosisName || latestDiagnosis.event.summary}
              {latestDiagnosis.data.icd10Code ? ` (${latestDiagnosis.data.icd10Code})` : ''}
            </div>
          </button>
        )}
      </div>
    </div>
  );
};
