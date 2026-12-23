import React, { useEffect, useState } from 'react';
import type { EcgAnalysis, EcgRecording } from '../../../types/ecg';

interface EcgKpiCardsProps {
  recording: EcgRecording | null;
  analysis: EcgAnalysis | null;
  liveHeartRateBpm: number | null;
}

/** Count-up nhẹ 400ms khi số liệu thay đổi (mục 3.3). */
function useAnimatedNumber(target: number | null, durationMs = 400): number | null {
  const [val, setVal] = useState<number | null>(target);
  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      setVal(null);
      return;
    }
    const startVal = val ?? target;
    if (Math.abs(target - startVal) < 0.001) {
      setVal(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(startVal + (target - startVal) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);
  return val;
}

export const EcgKpiCards: React.FC<EcgKpiCardsProps> = ({ recording, analysis }) => {
  const anomalies = React.useMemo(() => analysis?.anomalies ?? [], [analysis?.anomalies]);

  const durationMs = recording?.durationMs ?? 18410;
  const sampleRateHz = recording?.sampleRateHz ?? 100;
  const totalSamples =
    analysis?.summaryMetrics?.shape?.[0] ??
    Math.max(1, Math.round((durationMs / 1000) * sampleRateHz));
  const numChannels = analysis?.summaryMetrics?.shape?.[1] ?? recording?.numLeads ?? 2;

  const abnormalMs =
    analysis?.summaryMetrics?.abnormalDurationMs ??
    anomalies
      .filter((a) => a.reviewVerdict !== 'false_positive')
      .reduce((sum, a) => sum + Math.max(0, a.endOffsetMs - a.startOffsetMs), 0);

  const anomalyCount =
    analysis?.summaryMetrics?.anomalyCount ??
    Math.round((abnormalMs / 1000) * sampleRateHz);

  const abnormalPct =
    analysis?.summaryMetrics?.anomalyRatio != null
      ? analysis.summaryMetrics.anomalyRatio * 100
      : durationMs > 0 && analysis
        ? (abnormalMs / durationMs) * 100
        : null;

  const animatedChannels = useAnimatedNumber(numChannels);
  const animatedAbnormalPct = useAnimatedNumber(abnormalPct);
  const isHighAbnormalPct = (abnormalPct ?? 0) > 10;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Thông số ECG
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* 1. SHAPE */}
        <div className="glass-card !rounded-[14px] p-3.5 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            SHAPE
          </span>
          <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums whitespace-nowrap">
            [{totalSamples}, {numChannels}]
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums truncate">
            [numSamples, numLeads]
          </div>
        </div>

        {/* 2. CHANNELS / LEADS */}
        <div className="glass-card !rounded-[14px] p-3.5 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            CHANNELS
          </span>
          <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums whitespace-nowrap">
            {animatedChannels != null ? Math.round(animatedChannels) : numChannels}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 truncate">
            {recording?.leadNames?.length
              ? recording.leadNames.map((l) => `Lead ${l}`).join(', ')
              : 'Lead I, Lead II'}
          </div>
        </div>

        {/* 3. ANOMALY RATIO */}
        <div className="glass-card !rounded-[14px] p-3.5 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            ANOMALY RATIO
          </span>
          <div
            className={`mt-1 text-lg font-semibold tabular-nums whitespace-nowrap ${
              isHighAbnormalPct ? 'text-[#DC2626]' : 'text-slate-900'
            }`}
          >
            {animatedAbnormalPct != null ? `${animatedAbnormalPct.toFixed(2)}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums truncate">
            {anomalyCount} / {totalSamples} mẫu bất thường
          </div>
        </div>
      </div>
    </div>
  );
};
