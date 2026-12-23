import React from 'react';
import { Eye, History, RefreshCw, RotateCcw } from 'lucide-react';
import type { EcgAnalysis, EcgAnalysisStatus } from '../../../types/ecg';
import { OVERALL_RESULT_META } from './ecgMeta';

interface EcgEventDetailPanelProps {
  analysis: EcgAnalysis | null;
  analyses: EcgAnalysis[];
  defaultAnalysisId: string | null;
  onSelectAnalysis: (analysisId: string | null) => void;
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
  analysis,
  analyses,
  defaultAnalysisId,
  onSelectAnalysis,
  canReanalyze,
  onOpenReanalyze,
}) => {
  const isViewingHistory = Boolean(analysis && defaultAnalysisId && analysis.id !== defaultAnalysisId);

  return (
    <section className="glass-card !rounded-[20px] p-4 space-y-3.5 flex flex-col">
      {/* Header: Lịch sử chạy + Nút Chạy lại AI */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-800">
          <History className="w-3.5 h-3.5 text-blue-600" />
          <span>Lịch sử chạy ({analyses.length})</span>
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
                    {(a.status === 'failed' || a.errorCode) && (
                      <div className="text-[11px] text-red-600 font-medium">
                        Phân tích AI không hoạt động, quy trình khám vẫn tiếp tục.
                      </div>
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
    </section>
  );
};

