import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, UserPlus, Users, CalendarCheck, CreditCard } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { ReceptionAppointmentsView } from './ReceptionAppointmentsView';
import { ReceptionPatientsView } from './ReceptionPatientsView';
import { ReceptionPatientProfileFormView } from './ReceptionPatientProfileFormView';
import { ReceptionStuckPaymentsView } from './ReceptionStuckPaymentsView';
import { doctorService } from '../../services/doctor/doctor.service';
import { patientService } from '../../services/patient/patient.service';

export const ReceptionIntakeWorkspaceView: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    patientService.getAllPatients().catch(() => {});
  }, []);

  const tabs: WorkspaceTab[] = [
    {
      id: 'appointments-checkin',
      label: 'Danh sách Lịch hẹn & Check-in',
      icon: CalendarCheck,
      component: <ReceptionAppointmentsView />,
    },
    {
      id: 'stuck-payments',
      label: 'Thanh toán kẹt',
      icon: CreditCard,
      component: <ReceptionStuckPaymentsView />,
    },
    {
      id: 'patients-list',
      label: 'Danh sách bệnh nhân',
      icon: Users,
      component: <ReceptionPatientsView />,
    },
    {
      id: 'create-profile',
      label: 'Tạo hồ sơ bệnh nhân',
      icon: UserPlus,
      component: <ReceptionPatientProfileFormView />,
    },
  ];

  return (
    <WorkspaceContainer
      title="Tiếp Nhận & Check-in Lịch Hẹn"
      subtitle="Xác nhận lịch hẹn đặt trước, thực hiện check-in và quản lý hồ sơ bệnh nhân"
      icon={UserCheck}
      tabs={tabs}
      defaultTabId="appointments-checkin"
    />
  );
};

