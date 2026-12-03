import React, { useMemo, useState } from 'react';
import { Eye, History, RefreshCw, RotateCcw } from 'lucide-react';
import type { EcgAnalysis, EcgAnalysisStatus, EcgAnomalyEvent, EcgSignal } from '../../../types/ecg';
import { EcgCanvas } from './chart/EcgCanvas';
import { formatTimeMs, getAnomalyLabel, OVERALL_RESULT_META, SEVERITY_LABEL_VI } from './ecgMeta';

interface EcgEventDetailPanelProps {
  event: EcgAnomalyEvent | null;
  analysis: EcgAnalysis | null;
  analyses: EcgAnalysis[];
  defaultAnalysisId: string | null;
  onSelectAnalysis: (analysisId: string | null) => void;
  signal: EcgSignal | null;
  canReanalyze: boolean;
  onOpenReanalyze: () => void;
}

const ANALYSIS_STATUS_META: Record<EcgAnalysisStatus, { label: string; cls: string }> = {
  completed: { label: 'Hoàn tất', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  running: { label: 'Đang chạy', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  queued: { label: 'Đang chờ', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  failed: { label: 'Lỗi', cls: 'bg-red-50 text-red-700 border-red-200' },
  skipped: { label: 'Bỏ qua', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

export const EcgEventDetailPanel: React.FC<EcgEventDetailPanelProps> = ({
  event,
  analysis,
  analyses,
  defaultAnalysisId,
  onSelectAnalysis,
  signal,
  canReanalyze,
  onOpenReanalyze,
}) => {
  const [activeTab, setActiveTab] = useState<'detail' | 'history'>('detail');

  const rPeaksMs = useMemo(() => {
    const raw = event?.details?.rPeaks;
    return Array.isArray(raw) ? raw.map(Number).filter(Number.isFinite) : [];
  }, [event]);

  const saliency = useMemo(() => {
    const raw = event?.details?.saliency;
    if (!Array.isArray(raw)) return undefined;
    return raw
      .map((item) => {
        if (typeof item === 'object' && item !== null) {
          const rec = item as Record<string, unknown>;
          return { tMs: Number(rec.tMs ?? 0), w: Number(rec.w ?? 0) };
        }
        return null;
      })
      .filter((x): x is { tMs: number; w: number } => x !== null);
  }, [event]);

  const durationMs = signal?.durationMs ?? 30000;
  const miniStartMs = event ? Math.max(0, event.startOffsetMs - 2000) : 0;
  const miniEndMs = event ? Math.min(durationMs, event.endOffsetMs + 2000) : 4000;
  const miniLead = event?.affectedLeads[0] ?? 'II';

  const isViewingHistory = Boolean(analysis && defaultAnalysisId && analysis.id !== defaultAnalysisId);

  return (
    <section className="glass-card !rounded-[20px] p-4 space-y-3.5 flex flex-col">
      {/* Header + Tab Chi tiết / Lịch sử chạy + Nút Chạy lại AI */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('detail')}
            className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
              activeTab === 'detail' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Chi tiết sự kiện
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
              activeTab === 'history' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Lịch sử chạy ({analyses.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isViewingHistory && (
            <button
              type="button"
              onClick={() => onSelectAnalysis(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
              title="Quay lại kết quả hiện hành"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Bản hiện hành</span>
            </button>
          )}
          {canReanalyze && (
            <button
              type="button"
              onClick={onOpenReanalyze}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Chạy lại AI</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'history' ? (
        <div className="space-y-2.5 text-xs max-h-[420px] overflow-y-auto custom-scrollbar pr-0.5">
          {analyses.length === 0 ? (
            <div className="py-10 text-center text-slate-400">
              Chưa có lượt chạy phân tích AI nào cho bản ghi này.
            </div>
          ) : (
            analyses.map((a, idx) => {
              const isDefault = a.id === defaultAnalysisId;
              const isViewing = a.id === analysis?.id;
              const stMeta = ANALYSIS_STATUS_META[a.status];
              const ovMeta = a.overallResult ? OVERALL_RESULT_META[a.overallResult] : null;
              const runNumber = analyses.length - idx;
              const timeText = a.createdAt
                ? new Date(a.createdAt).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                  })
                : null;

              return (
                <div
                  key={a.id}
                  className={`p-3 rounded-xl border transition flex items-start justify-between gap-2.5 ${
                    isViewing
                      ? 'bg-blue-50/80 border-blue-300 shadow-2xs'
                      : 'bg-white border-slate-200/80 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">
                        Lần #{runNumber} · {a.modelName ?? 'ECG-AnomalyNet'} v{a.modelVersion ?? '1.0'}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${stMeta.cls}`}>
                        {stMeta.label}
                      </span>
                      {ovMeta && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${ovMeta.bg} ${ovMeta.text} ${ovMeta.border}`}>
                          {ovMeta.label}
                        </span>
                      )}
                      {isDefault && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                          Hiện hành
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Ngưỡng: {(a.thresholdUsed ?? 0.5).toFixed(2)} · {a.anomalies.length} sự kiện · Điểm max:{' '}
                      {a.maxAnomalyScore != null ? a.maxAnomalyScore.toFixed(2) : '—'}
                      {a.inferenceLatencyMs != null ? ` · ${a.inferenceLatencyMs}ms` : ''}
                    </div>

                    {timeText && <div className="text-[10px] text-slate-400 tabular-nums">{timeText}</div>}
                    {a.errorCode && (
                      <div className="text-[11px] text-red-600 font-medium">Mã lỗi: {a.errorCode}</div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isViewing}
                    onClick={() => onSelectAnalysis(isDefault ? null : a.id)}
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      isViewing
                        ? 'bg-blue-600 text-white border-blue-600 cursor-default'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>{isViewing ? 'Đang xem' : 'Xem lần này'}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : !event ? (
        <div className="py-10 text-center text-xs text-slate-400">
          Chọn một dải màu trên biểu đồ hoặc một dòng trong bảng sự kiện để xem phóng to (±2 giây).
        </div>
      ) : (
        <>
          {/* Mini chart phóng to đoạn bất thường (±2s), đánh dấu R-peak và saliency heatmap dưới sóng */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Đoạn phóng to (±2s) · Đạo trình <strong className="text-slate-800">{miniLead}</strong>
              </span>
              <span className="tabular-nums">
                {formatTimeMs(event.startOffsetMs)} – {formatTimeMs(event.endOffsetMs)}
              </span>
            </div>

            <EcgCanvas
              signal={signal}
              styleMode="static"
              gridMode="paper"
              gainMmPerMv={10}
              leadNames={[miniLead]}
              showCalibrationPulse={false}
              viewStartMs={miniStartMs}
              viewEndMs={miniEndMs}
              durationMs={durationMs}
              anomalies={[event]}
              selectedEventId={event.id}
              rPeaksMs={rPeaksMs}
              saliency={saliency}
              heightPx={132}
              showYAxis={false}
              showXAxis
              ariaLabel={`Đoạn phóng to sự kiện ${getAnomalyLabel(event.anomalyType)}`}
            />
            {saliency && (
              <div className="text-[10px] text-slate-400 flex items-center justify-between">
                <span>▲ Đỉnh R ({rPeaksMs.length} nhịp)</span>
                <span>Dải đỏ dưới đáy: vùng Saliency AI chú ý</span>
              </div>
            )}
          </div>

          {/* Thông tin chi tiết sự kiện */}
          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block">Loại bất thường</span>
              <span className="font-semibold text-slate-900">{getAnomalyLabel(event.anomalyType)}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Điểm / Ngưỡng</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {event.score.toFixed(2)} / {(analysis?.thresholdUsed ?? 0.5).toFixed(2)} ({SEVERITY_LABEL_VI[event.severity]})
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Đạo trình · Nhịp tim</span>
              <span className="font-medium text-slate-800 tabular-nums">
                {event.affectedLeads.join(', ') || 'II'} · {event.heartRateBpm != null ? `${event.heartRateBpm} bpm` : '—'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Mô hình AI</span>
              <span className="font-medium text-slate-800">
                {analysis?.modelName ?? 'ECG-AnomalyNet'} v{analysis?.modelVersion ?? '1.0'}
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
};

