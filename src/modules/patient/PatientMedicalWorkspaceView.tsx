import React from 'react';
import { FileText } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { PatientMedicalRecordView } from './PatientMedicalRecordView';

export const PatientMedicalWorkspaceView: React.FC = () => {
  const tabs: WorkspaceTab[] = [
    {
      id: 'medical-record',
      label: 'Dị ứng & Tiền sử bệnh',
      icon: FileText,
      component: <PatientMedicalRecordView />,
    },
  ];

  return (
    <WorkspaceContainer
      title="Dị Ứng & Tiền Sử Bệnh Lý"
      subtitle="Khai báo và cập nhật thông tin dị ứng, tiền sử bệnh lý để hỗ trợ điều dưỡng và bác sĩ trong quá trình thăm khám"
      tabs={tabs}
      defaultTabId="medical-record"
    />
  );
};
