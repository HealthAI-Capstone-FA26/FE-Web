import React, { useState, useEffect } from 'react';
import { useWorkspaceRefresh } from '../../components/common/WorkspaceContainer';
import {
  Pill, FileText, Clock,
  Stethoscope, AlertCircle,
  Award, ShieldCheck, ChevronRight, User
} from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Mascot } from 'page-mascot';
import { prescriptionService, type PrescriptionDetail } from '../../services/prescription/prescription.service';
import { patientService } from '../../services/patient/patient.service';

export const PatientPrescriptionsView: React.FC = () => {
  const [prescriptions, setPrescriptions] = useState<PrescriptionDetail[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const myPatients = await patientService.getMyPatients();
      const patientId = myPatients[0]?.patientId;

      const list = await prescriptionService.findMany(patientId ? { patientId } : undefined);
      if (Array.isArray(list)) {
        // Chỉ hiển thị đơn thuốc đã ký (ẩn đơn nháp hoặc đơn đã huỷ)
        setPrescriptions(list.filter((p) => p.status === 'signed'));
      } else {
        setPrescriptions([]);
      }
    } catch (err: any) {
      setErrorMsg('Không thể tải danh sách đơn thuốc. Vui lòng thử lại sau.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useWorkspaceRefresh(() => fetchData());

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 sm:pb-6">
      {/* HEADER BANNER */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-3">
          <Mascot
            directions="/mascots/mydoctor-directions.png"
            reactions="/mascots/mydoctor-reactions.png"
            size={72}
            className="shrink-0"
          />
          <div>
            <h2 className="text-base sm:text-xl font-bold text-slate-900">
              Đơn Thuốc Điện Tử
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
              Theo dõi đơn thuốc đã được bác sĩ ký số pháp lý và phác đồ hướng dẫn dùng thuốc.
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-bold text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* CONTENT: PRESCRIPTIONS */}
      <div className="space-y-5">
          {isLoading ? (
            <div className="bg-white p-12 rounded-3xl border border-slate-200/90 text-center text-xs text-slate-400">
              Đang tải danh sách đơn thuốc...
            </div>
          ) : prescriptions.length === 0 ? (
            <div className="bg-white p-12 rounded-3xl border border-dashed border-slate-200 text-center space-y-3">
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
                <Pill className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-slate-700">Chưa có đơn thuốc nào</div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Khi bác sĩ hoàn tất lượt khám và ký số đơn thuốc điện tử, đơn thuốc sẽ xuất hiện tại đây.
              </p>
            </div>
          ) : (
            prescriptions.map((p) => {
              const isSigned = p.status === 'signed';
              return (
                <div
                  key={p.prescriptionId}
                  className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="p-5 bg-gradient-to-r from-slate-50 to-blue-50/40 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-black text-blue-900 bg-blue-100/80 px-2.5 py-0.5 rounded-lg">
                          {p.prescriptionCode}
                        </span>
                        {isSigned ? (
                          <Badge variant="success" size="sm">
                            Đã ký số CA
                          </Badge>
                        ) : (
                          <Badge variant="warning" size="sm">
                            Đơn nháp
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-medium">
                        Ngày tạo: {new Date(p.createdAt).toLocaleDateString('vi-VN')} {p.signedAt ? `• Ký lúc: ${new Date(p.signedAt).toLocaleDateString('vi-VN')} ${new Date(p.signedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Body Info */}
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50/70 p-3.5 rounded-2xl border border-slate-100 font-semibold">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Bác sĩ kê đơn:</span>
                        <span className="font-extrabold text-slate-800 text-xs">
                          {p.doctor ? `${p.doctor.title ? `${p.doctor.title}. ` : ''}${p.doctor.fullName}` : 'Bác sĩ phụ trách'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Chẩn đoán xác định (ICD-10):</span>
                        <span className="font-extrabold text-blue-900 text-xs">
                          {p.diagnosis?.icd10Code ? `[${p.diagnosis.icd10Code}] ` : ''}{p.diagnosis?.diagnosisName || 'Chẩn đoán lâm sàng'}
                        </span>
                      </div>
                    </div>

                    {/* Drugs list: Mobile Cards + Desktop Table */}
                    <div className="md:hidden space-y-2.5">
                      {p.items && p.items.length > 0 ? (
                        p.items.map((item, idx) => (
                          <div
                            key={item.prescriptionItemId}
                            className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="min-w-0">
                                <span className="font-extrabold text-slate-900 text-xs block leading-snug">
                                  {idx + 1}. {item.drug.drugName}
                                </span>
                                <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                                  {item.drug.genericName} • {item.drug.strength}
                                </span>
                              </div>
                              <span className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-100 text-blue-900 font-black text-xs whitespace-nowrap">
                                {Number(item.quantity)} {item.drug.unit}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                                Đường dùng: {item.routeDisplay || item.drug.route}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                                Thời gian: {item.durationDays ? `${item.durationDays} ngày` : '--'}
                              </span>
                            </div>

                            <div className="pt-1 border-t border-slate-200/70 space-y-1">
                              <div className="text-xs font-bold text-slate-800">{item.dosage}</div>
                              {item.instruction && (
                                <div className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-100/80 rounded-lg px-2.5 py-1.5 italic leading-relaxed">
                                  Dặn dò: {item.instruction}
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="py-4 text-center text-xs text-slate-400">
                          Không có chi tiết dòng thuốc
                        </div>
                      )}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-500 font-black border-b border-slate-200">
                            <th className="py-2 px-3">Tên thuốc & Hàm lượng</th>
                            <th className="py-2 px-3 whitespace-nowrap">Đường dùng</th>
                            <th className="py-2 px-3">Liều dùng</th>
                            <th className="py-2 px-3 text-center whitespace-nowrap">Số lượng</th>
                            <th className="py-2 px-3 whitespace-nowrap">Thời gian</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                          {p.items && p.items.length > 0 ? (
                            p.items.map((item) => (
                              <tr key={item.prescriptionItemId} className="hover:bg-slate-50/50">
                                <td className="py-2.5 px-3">
                                  <span className="font-extrabold text-slate-900 block">{item.drug.drugName}</span>
                                  <span className="text-[10px] text-slate-400 font-semibold">{item.drug.genericName} • {item.drug.strength}</span>
                                </td>
                                <td className="py-2.5 px-3 font-semibold whitespace-nowrap">{item.routeDisplay || item.drug.route}</td>
                                <td className="py-2.5 px-3">
                                  <span className="font-bold text-slate-800 block">{item.dosage}</span>
                                  {item.instruction && (
                                    <span className="text-[10px] text-blue-700 block italic leading-tight mt-0.5">
                                      Dặn dò: {item.instruction}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center font-black text-blue-900 whitespace-nowrap">
                                  {Number(item.quantity)} {item.drug.unit}
                                </td>
                                <td className="py-2.5 px-3 font-bold text-slate-600 whitespace-nowrap">
                                  {item.durationDays ? `${item.durationDays} ngày` : '--'}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="py-4 text-center text-slate-400">
                                Không có chi tiết dòng thuốc
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* CA Digital Stamp Footer */}
                    {isSigned && p.certificateSerial && (
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900 font-semibold">
                        <div className="flex items-center gap-2 min-w-0">
                          <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="break-all">Chứng thực ký số hợp lệ: <strong className="font-mono text-emerald-950">{p.certificateSerial}</strong></span>
                        </div>
                        <span className="bg-emerald-200/60 text-emerald-900 text-[10px] font-black px-2 py-0.5 rounded shrink-0">
                          Digital Verified
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
      </div>
    </div>
  );
};
