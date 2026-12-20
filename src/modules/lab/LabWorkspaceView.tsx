import React, { useMemo, useState } from 'react';
import { FlaskConical, Calendar } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { LabOrdersView, type LabDateFilterMode } from './LabOrdersView';

export const LabWorkspaceView: React.FC = () => {
  const [dateFilterMode, setDateFilterMode] = useState<LabDateFilterMode>('today');
  const [customDate, setCustomDate] = useState<string>(() => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });

  const tabs: WorkspaceTab[] = useMemo(() => [
    {
      id: 'lab-orders',
      label: 'Yêu cầu xét nghiệm',
      icon: FlaskConical,
      component: (
        <LabOrdersView
          dateFilterMode={dateFilterMode}
          customDate={customDate}
          onChangeDateFilterMode={setDateFilterMode}
        />
      )
    }
  ], [dateFilterMode, customDate]);

  // Cụm lọc ngày giống định dạng của DoctorWorkspaceView, đặt cạnh nút "Làm mới"
  const dateFilterAction = (
    <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs text-xs">
      <div className="flex items-center gap-1 px-1.5 text-slate-500 font-semibold text-[11px] shrink-0">
        <Calendar className="w-3.5 h-3.5 text-blue-600" />
      </div>
      {[
        { key: 'today', label: 'Hôm nay' },
        { key: 'yesterday', label: 'Hôm qua' },
        { key: '7days', label: '7 ngày' },
        { key: 'all', label: 'Tất cả' },
        { key: 'custom', label: 'Chọn ngày' },
      ].map((m) => {
        const isSelected = dateFilterMode === m.key;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => setDateFilterMode(m.key as LabDateFilterMode)}
            className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer border-none text-[11px] whitespace-nowrap ${
              isSelected
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-transparent text-slate-600 hover:bg-slate-100'
            }`}
          >
            {m.label}
          </button>
        );
      })}
      {dateFilterMode === 'custom' && (
        <input
          type="date"
          value={customDate}
          onChange={(e) => setCustomDate(e.target.value)}
          className="ml-1 px-2 py-0.5 text-[11px] font-bold text-slate-800 bg-slate-50 border border-blue-300 rounded-lg outline-none focus:border-blue-600"
        />
      )}
    </div>
  );

  const workspaceTitle = (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-700 flex items-center justify-center shrink-0">
        <FlaskConical className="w-5 h-5" />
      </div>
      <div>
        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
          Bàn Làm Việc Kỹ Thuật Viên Xét Nghiệm (Lab Worklist)
        </h2>
        <p className="text-[11px] text-slate-500">
          Thực hiện chỉ định đã thanh toán, xác thực ảnh cận lâm sàng và trả kết quả EMR
        </p>
      </div>
    </div>
  );

  return (
    <WorkspaceContainer
      title="Phòng Xét Nghiệm & Chẩn Đoán Hình Ảnh (Lab Workspace)"
      subtitle="Tiếp nhận chỉ định, xác thực ảnh cận lâm sàng và trả kết quả EMR"
      icon={FlaskConical}
      tabs={tabs}
      defaultTabId="lab-orders"
      leftActions={workspaceTitle}
      actions={dateFilterAction}
    />
  );
};
