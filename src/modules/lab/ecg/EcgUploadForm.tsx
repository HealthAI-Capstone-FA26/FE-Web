import React, { useState } from 'react';
import { FileCheck2, Upload, X } from 'lucide-react';
import type {
  EcgRecording,
  EcgSignal,
  EcgSignalFormat,
  EcgUploadPayload,
} from '../../../types/ecg';
import { ecgErrorMessage, ecgService } from '../../../services/lab/ecg.service';
import { parseSignalInWorker } from './chart/data/parserClient';
import { parseNpyBuffer } from './chart/data/parseNpy';
import { EcgCanvas } from './chart/EcgCanvas';

interface EcgUploadFormProps {
  open: boolean;
  onClose: () => void;
  taskId: string;
  onUploaded: (recording: EcgRecording) => void;
}

const MAX_BYTES = 50 * 1024 * 1024; // 50MB

function inferFormat(fileName: string): EcgSignalFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.npy')) return 'npy';
  if (lower.endsWith('.edf')) return 'edf';
  if (lower.endsWith('.zip') || lower.endsWith('.hea') || lower.endsWith('.dat')) return 'wfdb';
  if (lower.endsWith('.dcm')) return 'dicom_ecg';
  if (lower.endsWith('.scp')) return 'scp_ecg';
  return 'csv';
}

export const EcgUploadForm: React.FC<EcgUploadFormProps> = ({ open, onClose, taskId, onUploaded }) => {
  const [file, setFile] = useState<File | null>(null);
  const [signalFormat, setSignalFormat] = useState<EcgSignalFormat>('json');
  const [sampleRateHz] = useState<number>(1);
  const [numLeads, setNumLeads] = useState<number>(2);
  const [leadNames, setLeadNames] = useState<string>('I,II');

  const [previewSignal, setPreviewSignal] = useState<EcgSignal | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const parsePreviewFile = async (
    targetFile: File,
    fmt: EcgSignalFormat,
    hz: number,
    leads: string,
  ) => {
    setPreviewError(null);
    if (fmt === 'csv' || fmt === 'json') {
      try {
        const text = await targetFile.text();
        const sig = await parseSignalInWorker({
          format: fmt,
          text,
          sampleRateHz: hz,
          leadNames: leads.split(',').map((s) => s.trim()).filter(Boolean),
          overviewPoints: 800,
        });
        setPreviewSignal(sig);
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : 'Không đọc trước được tệp tín hiệu.');
      }
    } else if (fmt === 'npy') {
      try {
        const buf = await targetFile.arrayBuffer();
        const sig = parseNpyBuffer(
          buf,
          hz,
          leads.split(',').map((s) => s.trim()).filter(Boolean),
          1600,
        );
        setNumLeads(2);
        setLeadNames('I,II');
        setPreviewSignal(sig);
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : 'Không đọc trước được tệp .npy.');
      }
    }
  };

  const handleSelectFile = async (selected: File | null) => {
    setError(null);
    setPreviewError(null);
    setPreviewSignal(null);
    if (!selected) {
      setFile(null);
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('Tệp vượt quá giới hạn 50MB. Chọn tệp nhỏ hơn.');
      return;
    }
    setFile(selected);
    const fmt = inferFormat(selected.name);
    setSignalFormat(fmt);
    await parsePreviewFile(selected, fmt, sampleRateHz, leadNames);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Chọn tệp bản ghi ECG trước khi tải lên.');
      return;
    }
    setError(null);
    setProgress(0);
    const payload: EcgUploadPayload = {
      file,
      recordingType: 'resting_12_lead',
      signalFormat,
      sampleRateHz,
      numLeads,
      leadNames,
      durationMs: previewSignal ? Math.round(previewSignal.durationMs) : undefined,
      autoAnalyze: true,
    };

    try {
      const created = await ecgService.uploadRecording(taskId, payload, setProgress);
      onUploaded(created);
      onClose();
    } catch (err) {
      setError(ecgErrorMessage(err, 'upload'));
    } finally {
      setProgress(null);
    }
  };

  const previewLead = previewSignal?.leadNames.includes('II')
    ? 'II'
    : previewSignal?.leadNames[0] ?? 'II';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="glass-card !bg-white !rounded-[22px] w-full max-w-2xl p-5 space-y-4 shadow-xl my-auto max-h-[92vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Tải lên bản ghi Điện tâm đồ (ECG)</h3>
            <p className="text-xs text-slate-500">
              Hỗ trợ <code className="font-mono">.csv, .json, .npy, .edf, .zip (WFDB), .dcm, .scp</code> · tối đa 50MB
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Dropzone lớn */}
          <div className="space-y-2">
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0] ?? null;
                void handleSelectFile(dropped);
              }}
              className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-blue-300 hover:border-blue-500 bg-blue-50/40 hover:bg-blue-50/70 transition cursor-pointer text-center"
            >
              <input
                type="file"
                accept=".csv,.json,.npy,.edf,.zip,.dcm,.scp"
                onChange={(e) => void handleSelectFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              {file ? (
                <>
                  <FileCheck2 className="w-7 h-7 text-emerald-600" />
                  <div className="font-semibold text-slate-900">{file.name}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {(file.size / 1024).toFixed(1)} KB · Bấm để chọn tệp khác
                  </div>
                </>
              ) : (
                <>
                  <Upload className="w-7 h-7 text-blue-600" />
                  <div className="font-semibold text-slate-800">
                    Kéo thả tệp tín hiệu ECG vào đây hoặc bấm để chọn tệp
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Tự động nhận diện định dạng và hiển thị bản xem trước 10 giây đầu
                  </div>
                </>
              )}
            </label>
          </div>

          {/* Preview tín hiệu trước khi upload */}
          {previewSignal && (() => {
            const previewEndMs =
              previewSignal.sampleRateHz >= 50
                ? Math.min(10000, previewSignal.durationMs)
                : previewSignal.durationMs;
            const previewSec = Math.max(1, Math.round(previewEndMs / 1000));
            return (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span className="font-semibold text-slate-800">
                  Xem trước tín hiệu ({previewSec} giây đầu · Đạo trình {previewLead})
                </span>
                <span className="tabular-nums">
                  {previewSignal.sampleRateHz} Hz · {previewSignal.leadNames.length} đạo trình
                </span>
              </div>
              <EcgCanvas
                signal={previewSignal}
                styleMode="static"
                gridMode="paper"
                gainMmPerMv={10}
                leadNames={[previewLead]}
                showCalibrationPulse
                viewStartMs={0}
                viewEndMs={previewEndMs}
                durationMs={previewSignal.durationMs}
                anomalies={[]}
                heightPx={135}
                showYAxis={false}
                showXAxis
                ariaLabel={`Xem trước ${previewSec} giây đầu bản ghi ECG`}
              />
            </div>
            );
          })()}

          {previewError && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
              {previewError}
            </div>
          )}

          {/* Thông số cố định */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-slate-700 block">Định dạng tín hiệu</label>
              <input
                value={file ? inferFormat(file.name) : 'Chưa chọn tệp'}
                disabled
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-slate-700 block">Tần số lấy mẫu (Hz)</label>
              <input
                value="1 Hz"
                disabled
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="font-medium text-slate-700">Danh sách đạo trình ({numLeads})</label>
                <button
                  type="button"
                  disabled
                  className="text-[11px] font-semibold text-slate-400 cursor-not-allowed"
                >
                  Cố định I, II
                </button>
              </div>
              <input
                type="text"
                value={leadNames}
                disabled
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
              />
            </div>
          </div>

          {/* Thanh tiến trình upload */}
          {progress !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-blue-700 tabular-nums">
                <span>Đang tải bản ghi lên máy chủ...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={!file || progress !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-2xs cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Tải bản ghi lên</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

