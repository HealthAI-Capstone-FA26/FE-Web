import React from 'react';
import { AlertTriangle, Filter } from 'lucide-react';
import type {
  EcgAnomalyEvent,
  EcgAnomalyFilter,
  EcgSeverity,
} from '../../../types/ecg';
import { formatTimeMs, SEVERITY_LABEL_VI } from './ecgMeta';

interface EcgEventsTableProps {
  events: EcgAnomalyEvent[];
  sampleRateHz: number;
  filter: EcgAnomalyFilter;
  onChangeFilter: (next: EcgAnomalyFilter) => void;
  selectedEventId: string | null;
  onSelectEvent: (event: EcgAnomalyEvent) => void;
  pointAdjusted: boolean;
}

const SEVERITY_BADGE: Record<EcgSeverity, string> = {
  low: 'bg-yellow-50 text-yellow-800 border-yellow-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  high: 'bg-orange-50 text-orange-800 border-orange-200',
  critical: 'bg-red-50 text-red-700 border-red-200 font-semibold',
};

function getSegmentRange(ev: EcgAnomalyEvent, sampleRateHz: number): [number, number] {
  const startIdx =
    typeof ev.details?.startStep === 'number'
      ? ev.details.startStep
      : typeof ev.details?.startIndex === 'number'
        ? ev.details.startIndex
      : Math.round((ev.startOffsetMs / 1000) * sampleRateHz);
  const endIdx =
    typeof ev.details?.endStep === 'number'
      ? ev.details.endStep
      : typeof ev.details?.endIndex === 'number'
        ? ev.details.endIndex
        : Math.max(startIdx, Math.ceil((ev.endOffsetMs / 1000) * sampleRateHz) - 1);
  return [startIdx, Math.max(startIdx, endIdx)];
}

export const EcgEventsTable: React.FC<EcgEventsTableProps> = ({
  events,
  sampleRateHz,
  filter,
  onChangeFilter,
  selectedEventId,
  onSelectEvent,
  pointAdjusted,
}) => {
  return (
    <section className="glass-card !rounded-[20px] p-4 space-y-3 flex flex-col">
      {/* Header + Filter chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-semibold text-slate-900">
            Danh sách sự kiện bất thường ({events.length})
          </h3>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
              pointAdjusted
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
            title={
              pointAdjusted
                ? 'Các step AI dự đoán trong đoạn ground truth được mở rộng theo Point Adjustment.'
                : 'API chưa cung cấp groundTruth; đang hiển thị các đoạn inference gốc.'
            }
          >
            {pointAdjusted ? 'Point Adjustment' : 'Chưa có ground truth'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-0.5" />

          {/* Filter Mức độ */}
          <select
            value={filter.severity ?? ''}
            onChange={(e) =>
              onChangeFilter({
                ...filter,
                severity: (e.target.value || undefined) as EcgSeverity | undefined,
              })
            }
            className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <option value="">Mọi mức độ</option>
            <option value="critical">Nguy cấp</option>
            <option value="high">Cao</option>
            <option value="medium">Trung bình</option>
            <option value="low">Thấp</option>
          </select>

            {
              filter.severity && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({})}
                  className="px-2 py-1 rounded-full text-[11px] font-medium text-blue-600 hover:bg-blue-50 cursor-pointer"
                >
                  Xoá lọc
                </button>
              )
            }
        </div>
      </div>

      {/* Banner tóm tắt các segments bất thường */}
      {events.length > 0 && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-50/80 border border-red-200/80 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="min-w-0 leading-relaxed">
            <span className="font-semibold"> Cảnh Báo:</span> ECG recording có anomalies ở các segments:{' '}
            <span className="inline-flex flex-wrap items-center gap-1 align-middle">
              {events.map((ev) => {
                const [s, e] = getSegmentRange(ev, sampleRateHz);
                const isSelected = ev.id === selectedEventId;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] border transition cursor-pointer tabular-nums ${isSelected
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-100'
                      }`}
                  >
                    [{s}, {e}]
                  </button>
                );
              })}
            </span>
          </div>
        </div>
      )}

      {/* Bảng dữ liệu có thể điều hướng bằng bàn phím */}
      <div className="overflow-x-auto custom-scrollbar -mx-1 px-1">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200/80 text-[11px] font-medium text-slate-500">
              <th className="py-2 px-2.5">Segment (Điểm)</th>
              <th className="py-2 px-2.5">Thời gian</th>
              <th className="py-2 px-2.5">Mức độ</th>
              <th className="py-2 px-2.5">Điểm AI</th>
              <th className="py-2 px-2.5">Đạo trình</th>
              <th className="py-2 px-2.5">HR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60">
            {events.length === 0 ? (
              <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Không có sự kiện bất thường nào khớp bộ lọc.
                  </td>
              </tr>
            ) : (
              events.map((ev) => {
                const isSelected = ev.id === selectedEventId;
                const [segStart, segEnd] = getSegmentRange(ev, sampleRateHz);

                return (
                  <tr
                    key={ev.id}
                    tabIndex={0}
                    onClick={() => onSelectEvent(ev)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectEvent(ev);
                      }
                    }}
                    className={`transition cursor-pointer ${isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <td className="py-2.5 px-2.5 font-mono font-semibold text-red-700 tabular-nums whitespace-nowrap">
                      [{segStart}, {segEnd}]
                    </td>

                    <td className="py-2.5 px-2.5 font-medium text-slate-800 tabular-nums whitespace-nowrap">
                      {formatTimeMs(ev.startOffsetMs)} – {formatTimeMs(ev.endOffsetMs)}
                    </td>

                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span
                        className={`inline - flex px - 2 py - 0.5 rounded - full text - [11px] border ${ SEVERITY_BADGE[ev.severity]}`}
                      >
                        {SEVERITY_LABEL_VI[ev.severity]}
                      </span>
                    </td>

                    <td className="py-2.5 px-2.5 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-800 w-7">{ev.score.toFixed(2)}</span>
                        <div className="w-12 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-teal-600 rounded-full"
                            style={{ width: `${ Math.min(100, Math.round(ev.score * 100)) } % ` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 text-slate-600 font-medium">
                      {ev.affectedLeads.join(', ') || 'II'}
                    </td>

                    <td className="py-2.5 px-2.5 text-slate-700 tabular-nums whitespace-nowrap">
                      {ev.heartRateBpm != null ? `${ ev.heartRateBpm } bpm` : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

