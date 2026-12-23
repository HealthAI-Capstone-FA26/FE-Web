import React from 'react';
import { useLocation } from 'react-router-dom';
import { Users, Stethoscope, HeartPulse, CalendarDays, Building2, Sparkles } from 'lucide-react';
import { WorkspaceContainer, type WorkspaceTab } from '../../components/common/WorkspaceContainer';
import { AdminDoctorsView } from './AdminDoctorsView';
import { AdminDoctorSchedulesView } from './AdminDoctorSchedulesView';
import { AdminExtraSlotsView } from './AdminExtraSlotsView';
import { AdminUsersView } from './AdminUsersView';
import { ReceptionPatientsView } from '../reception/ReceptionPatientsView';
import { LabRoomsView } from '../lab/LabRoomsView';

export const AdminRealtimeWorkspaceView: React.FC = () => {
  const location = useLocation();

  const tabs: WorkspaceTab[] = [
    {
      id: 'user-management',
      label: 'Quản Lý Tài Khoản',
      icon: Users,
      component: <AdminUsersView />
    },
    {
      id: 'lab-rooms',
      label: 'Phòng lab',
      icon: Building2,
      component: <LabRoomsView />
    },
    {
      id: 'doctor-management',
      label: 'Quản Lý Bác Sĩ',
      icon: Stethoscope,
      component: <AdminDoctorsView />
    },
    {
      id: 'doctor-schedules',
      label: 'Lịch Làm Của Bác Sĩ',
      icon: CalendarDays,
      component: <AdminDoctorSchedulesView />
    },
    {
      id: 'extra-slots',
      label: 'Điều phối Extra Slot',
      icon: Sparkles,
      component: <AdminExtraSlotsView />
    },
    {
      id: 'patient-management',
      label: 'Quản Lý Bệnh Nhân',
      icon: HeartPulse,
      component: <ReceptionPatientsView />
    }
  ];

  const defaultTab = location.pathname.includes('/quan-tri/phong-lab') ? 'lab-rooms' : 'user-management';

  return (
    <WorkspaceContainer
      title="Quản Trị Hệ Thống (Admin Workspace)"
      subtitle="Quản lý toàn bộ tài khoản người dùng, phân công phòng Lab & KTV, bác sĩ, lịch làm việc và hồ sơ bệnh nhân"
      icon={Users}
      tabs={tabs}
      defaultTabId={defaultTab}
    />
  );
};


