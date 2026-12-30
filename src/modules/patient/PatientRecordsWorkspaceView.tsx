import React from 'react';
import { useLocation } from 'react-router-dom';
import { Calendar, Pill, Receipt } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { PatientPortalAppointmentsView } from './PatientPortalAppointmentsView';
import { PatientPrescriptionsView } from './PatientPrescriptionsView';
import { PatientInvoicesView } from './PatientInvoicesView';

export const PatientRecordsWorkspaceView: React.FC = () => {
  const location = useLocation();
  const isPrescriptionsPath = location.pathname.includes('ho-so-don-thuoc');

  const tabs: WorkspaceTab[] = [
    {
      id: 'appointments',
      label: 'Quản lý lịch hẹn',
      icon: Calendar,
      component: <PatientPortalAppointmentsView />
    },
    {
      id: 'prescriptions',
      label: 'Đơn thuốc',
      icon: Pill,
      component: <PatientPrescriptionsView />
    },
    {
      id: 'invoices',
      label: 'Hóa đơn',
      icon: Receipt,
      component: <PatientInvoicesView />
    }
  ];

  return (
    <WorkspaceContainer
      title={isPrescriptionsPath ? "Đơn Thuốc Điện Tử" : "Quản Lý Lịch Hẹn"}
      subtitle={isPrescriptionsPath ? "Tra cứu đơn thuốc điện tử đã được bác sĩ ký số và hướng dẫn dùng thuốc" : "Đăng ký lịch khám trực tuyến, theo dõi trạng thái lịch hẹn và xuất trình mã QR check-in"}
      icon={isPrescriptionsPath ? Pill : Calendar}
      tabs={tabs}
      defaultTabId={isPrescriptionsPath ? 'prescriptions' : 'appointments'}
    />
  );
};
