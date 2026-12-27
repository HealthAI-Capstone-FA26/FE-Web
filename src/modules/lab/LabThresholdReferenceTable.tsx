import React from 'react';
import {
  RISK_LEVEL_META,
  evaluateNumericAgainstBands,
  formatBandRange,
  isMissingAgeForThreshold,
  resolveApplicableThresholdBands,
} from './labThreshold.utils';

export interface LabThresholdReferenceRow {
  parameterId: string;
  parameterCode: string;
  parameterName: string;
  unit?: string | null;
  dataType?: string;
  thresholds?: any[] | null;
  numericValue?: number;
  currentDisplayValue?: React.ReactNode;
  isCurrentValueAbnormal?: boolean;
}

interface LabThresholdReferenceTableProps {
  rows: LabThresholdReferenceRow[];
  patient?: { dateOfBirth?: string | null; gender?: string | null } | null;
  atDate?: Date | string | null;
  showCurrentValueColumn?: boolean;
  description?: string;
}

export const LabThresholdReferenceTable: React.FC<LabThresholdReferenceTableProps> = ({
  rows,
  patient,
  atDate,
  showCurrentValueColumn = false,
  description,
}) => {
  return (
    <div className="space-y-3">
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
        {description ||
          'Bảng tra cứu toàn bộ các dải ngưỡng theo từng mức độ nguy cơ (Thấp / Bình thường / Trung bình / Cao / Nguy kịch) áp dụng riêng cho độ tuổi và giới tính của bệnh nhân này.'}
      </div>
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
            <tr>
              <th className={showCurrentValueColumn ? 'p-2.5 w-60' : 'p-2.5 w-64'}>Chỉ số xét nghiệm</th>
              {showCurrentValueColumn && <th className="p-2.5 w-24">Giá trị hiện tại</th>}
              <th className="p-2.5 w-20">Đơn vị</th>
              <th className={showCurrentValueColumn ? 'p-2.5 w-28' : 'p-2.5 w-32'}>Khoảng chuẩn</th>
              <th className="p-2.5">Phân độ các ngưỡng theo mức độ nguy cơ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium">
            {rows.map((row) => {
              const bands = resolveApplicableThresholdBands(row.thresholds, patient, atDate);
              const needsDob = bands.length === 0 && isMissingAgeForThreshold(row.thresholds, patient);
              const numVal = row.numericValue;
              const evalRes = evaluateNumericAgainstBands(numVal, bands);
              const riskBands = bands.filter((b) => b.riskLevel !== 'normal');
              const dataType = row.dataType || 'numeric';
              const isPositiveNegative = dataType === 'positive_negative';
              const isBoolean = dataType === 'boolean';
              const isQualitative = dataType === 'enum' || dataType === 'text';

              return (
                <tr key={row.parameterId}>
                  <td className="p-2.5">
                    <div className="font-bold text-slate-900">{row.parameterName || row.parameterCode}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{row.parameterCode}</div>
                  </td>
                  {showCurrentValueColumn && (
                    <td className="p-2.5 font-mono font-bold">
                      <span
                        className={
                          evalRes.isAbnormal || row.isCurrentValueAbnormal
                            ? 'text-rose-700 font-extrabold'
                            : 'text-blue-900'
                        }
                      >
                        {row.currentDisplayValue ?? '-'}
                      </span>
                    </td>
                  )}
                  <td className="p-2.5 text-slate-500 font-mono text-[11px]">{row.unit || '-'}</td>
                  <td className="p-2.5 text-slate-700 font-mono font-semibold text-[11px]">
                    {isPositiveNegative ? (
                      'Âm tính (-)'
                    ) : isBoolean ? (
                      'Không'
                    ) : isQualitative ? (
                      <span className="text-slate-400 italic font-sans font-normal">Định tính</span>
                    ) : needsDob ? (
                      <span className="text-amber-700 italic font-sans font-semibold">Cần ngày sinh</span>
                    ) : (
                      formatBandRange(evalRes.normalBand)
                    )}
                  </td>
                  <td className="p-2.5">
                    {isPositiveNegative ? (
                      <span className="text-[11px] text-rose-700 font-semibold">Dương tính (+): Bất thường</span>
                    ) : isBoolean ? (
                      <span className="text-[11px] text-rose-700 font-semibold">Có: Bất thường</span>
                    ) : isQualitative ? (
                      <span className="text-slate-400 italic text-[11px]">Không áp dụng ngưỡng số</span>
                    ) : needsDob ? (
                      <span className="text-amber-700 italic text-[11px] font-medium">
                        Cần ngày sinh để xác định ngưỡng theo tuổi
                      </span>
                    ) : riskBands.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {riskBands.map((b, idx) => {
                          const meta = RISK_LEVEL_META[b.riskLevel] || RISK_LEVEL_META.normal;
                          const isMatched =
                            numVal !== undefined &&
                            evalRes.matchedBand &&
                            evalRes.matchedBand.riskLevel === b.riskLevel &&
                            evalRes.matchedBand.rangeMin === b.rangeMin &&
                            evalRes.matchedBand.rangeMax === b.rangeMax;
                          return (
                            <span
                              key={`${b.riskLevel}-${idx}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono ${
                                meta.pillCls
                              } ${isMatched ? 'ring-2 ring-slate-900/70 font-extrabold' : ''}`}
                            >
                              <span className="font-sans font-bold">{meta.shortLabel}:</span>
                              <span>{formatBandRange(b)}</span>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-slate-400 italic text-[11px]">Chưa có thông tin</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
