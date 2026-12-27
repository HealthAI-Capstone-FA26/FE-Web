import React from 'react';
import {
  Activity,
  Clock,
  User,
  Phone,
  Stethoscope,
  Loader2,
  Eye,
} from 'lucide-react';
import { DataTable, type Column } from '../../../components/common/DataTable';
import type { NursePatientRow } from '../../../services/encounter/encounter.service';

interface NurseQueueTableProps {
  data: NursePatientRow[];
  isLoading: boolean;
  onOpenMeasure: (row: NursePatientRow) => void;
  onOpenHistory?: (row: NursePatientRow) => void;
  onOpenDetail: (row: NursePatientRow) => void;
  onOpenAllergy?: (row: NursePatientRow) => void;
  onOpenMedicalHistory?: (row: NursePatientRow) => void;
  onStartProcessing?: (row: NursePatientRow) => void;
}

export const NurseQueueTable: React.FC<NurseQueueTableProps> = ({
  data,
  isLoading,
  onOpenMeasure,
  onOpenDetail,
  onStartProcessing,
}) => {
  const isSameDayAsToday = (dateStr?: string) => {
    if (!dateStr) return true;
    try {
      const d = new Date(dateStr);
      const now = new Date();
      return (
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear()
      );
    } catch {
      return true;
    }
  };

  const formatTimeWithDate = (dateStr?: string) => {
    if (!dateStr) return '---';
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const isToday =
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear();

      const timeStr = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      if (isToday) return timeStr;

      const dateStrFormatted = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
      return `${timeStr} (${dateStrFormatted})`;
    } catch {
      return dateStr;
    }
  };

  const getTriageStatusBadge = (row: NursePatientRow) => {
    if (row.isVitalLocked || row.status === 'Measured') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          ✓ Đã xác nhận
        </span>
      );
    }

    if (row.vitalSessionId) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-2.5 h-2.5" />
          Chờ xác nhận
        </span>
      );
    }

    switch (row.triageStatus) {
      case 'waiting':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-2.5 h-2.5" />
            Đang chờ
          </span>
        );
      case 'called':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 animate-pulse">
            <Activity className="w-2.5 h-2.5" />
            Đang gọi vào
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
            <Activity className="w-2.5 h-2.5 animate-pulse" />
            Đang đo
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
            Chờ xử lý
          </span>
        );
    }
  };

  const columns: Column<NursePatientRow>[] = [
    {
      header: 'STT (Triage)',
      cell: (row) => {
        const isToday = isSameDayAsToday(row.arrivedAt);
        return (
          <div className="flex flex-col items-start gap-1">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-slate-900 font-mono text-sm">
                {row.queueOrder !== undefined ? `#${String(row.queueOrder).padStart(2, '0')}` : '---'}
              </span>
              {!isToday && (
                <span
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200"
                  title="Ca từ ngày hôm trước chưa hoàn tất"
                >
                  Tồn đọng
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: 'Mã Lượt Khám',
      accessorKey: 'encounterCode',
      cell: (row) => (
        <div>
          <span className="font-extrabold text-blue-950 font-mono block text-xs">{row.encounterCode}</span>
          <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
            <Clock className="w-3 h-3" />
            Tiếp nhận: {formatTimeWithDate(row.arrivedAt)}
          </span>
          <div className="mt-1">
            {getTriageStatusBadge(row)}
          </div>
        </div>
      ),
    },
    {
      header: 'Thông Tin Bệnh Nhân',
      cell: (row) => (
        <div className="whitespace-nowrap">
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="font-extrabold text-slate-900 text-xs">{row.name}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
            <span>{row.age !== '---' ? `${row.age} tuổi` : 'Chưa có năm sinh'}</span>
            <span>•</span>
            <span>{row.gender}</span>
            <span>•</span>
            <span className="flex items-center gap-0.5 font-mono text-slate-600">
              <Phone className="w-3 h-3 text-slate-400" />
              {row.phone}
            </span>
          </div>
        </div>
      ),
    },
    {
      header: 'Bác Sĩ Phụ Trách',
      cell: (row) => (
        <div className="text-xs">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <Stethoscope className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>{row.doctorName || 'BS. Trực chuyên khoa'}</span>
          </div>
        </div>
      ),
    },
    {
      header: 'Thao Tác',
      className: 'text-center',
      cell: (row) => (
        <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
          {/* Nút Xem chi tiết ca khám, Tiền sử dị ứng & Tiền sử bệnh */}
          <button
            type="button"
            onClick={() => onOpenDetail(row)}
            title="Xem chi tiết ca khám, Tiền sử dị ứng & Tiền sử bệnh"
            className="p-1.5 rounded-xl text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          {row.triageStatus === 'called' && onStartProcessing && (
            <button
              type="button"
              onClick={() => onStartProcessing(row)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 shadow-2xs"
              title="Bệnh nhân đã vào bàn, bấm để bắt đầu đo"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Bắt đầu đo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenMeasure(row)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 shadow-2xs ${
              row.status === 'Measured' || row.triageStatus === 'done'
                ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                : row.triageStatus === 'in_progress'
                ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600 ring-2 ring-blue-300/60'
                : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'
            }`}
          >
            <Activity className={`w-3.5 h-3.5 ${row.triageStatus === 'in_progress' ? 'animate-pulse' : ''}`} />
            <span>
              {row.isVitalLocked ||
              (row.encounterStatus &&
                [
                  'waiting_for_doctor',
                  'in_progress',
                  'awaiting_diagnostics',
                  'diagnostics_in_progress',
                  'awaiting_review',
                  'finished',
                  'cancelled',
                ].includes(row.encounterStatus))
                ? 'Xem sinh hiệu'
                : row.status === 'Measured' || row.vitalSessionId
                  ? 'Chỉnh sửa'
                  : row.triageStatus === 'in_progress'
                    ? 'Tiếp tục đo'
                    : 'Đo sinh hiệu'}
            </span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      {isLoading && data.length === 0 ? (
        <div className="py-16 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <span>Đang tải danh sách ca khám từ Lễ tân...</span>
        </div>
      ) : data.length === 0 ? (
        <div className="py-16 text-center text-slate-400 text-xs">
          <Activity className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <span>Hiện chưa có ca khám nào đang chờ đo sinh hiệu.</span>
        </div>
      ) : (
        <DataTable columns={columns} data={data} searchPlaceholder="Tìm theo tên bệnh nhân, mã lượt khám, SĐT..." />
      )}
    </div>
  );
};
