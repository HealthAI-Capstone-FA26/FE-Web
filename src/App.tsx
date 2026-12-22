import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DashboardOverview } from './pages/DashboardOverview';
import { ROLE_DEFAULT_PATHS } from './types/dashboard';

// Public Patient-Facing Pages
import Home from './pages/Home';
import { AboutPage } from './pages/AboutPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { SpecialtyPage } from './pages/SpecialtyPage';
import { GuidePage } from './pages/GuidePage';
import { NewsPage } from './pages/NewsPage';
import NewsDetailPage from './pages/NewsDetailPage';
import { CustomerPage } from './pages/CustomerPage';
import { ExpertsPage } from './pages/ExpertsPage';
import { KioskQueueTicketPage } from './pages/KioskQueueTicketPage';
import { LoginPage } from './pages/LoginPage';

// Consolidated Workspaces
import { DoctorWorkspaceView } from './modules/doctor/DoctorWorkspaceView';
import { DoctorScheduleWorkspaceView } from './modules/doctor/DoctorScheduleWorkspaceView';
import { ReceptionIntakeWorkspaceView } from './modules/reception/ReceptionIntakeWorkspaceView';
import { ReceptionPatientManageWorkspaceView } from './modules/reception/ReceptionPatientManageWorkspaceView';
import { ReceptionQueueCallingWorkspaceView } from './modules/reception/ReceptionQueueCallingWorkspaceView';
import { ReceptionBillingWorkspaceView } from './modules/reception/ReceptionBillingWorkspaceView';
import { NurseWorkspaceView } from './modules/nurse/NurseWorkspaceView';
import { LabWorkspaceView } from './modules/lab/LabWorkspaceView';
import { AdminRealtimeWorkspaceView } from './modules/admin/AdminRealtimeWorkspaceView';
import { AdminFeeWorkspaceView } from './modules/admin/AdminFeeWorkspaceView';
import { AdminStatisticsWorkspaceView } from './modules/admin/AdminStatisticsWorkspaceView';
import { AdminSecurityWorkspaceView } from './modules/admin/AdminSecurityWorkspaceView';
import { PatientIntakeWorkspaceView } from './modules/patient/PatientIntakeWorkspaceView';
import { PatientMedicalWorkspaceView } from './modules/patient/PatientMedicalWorkspaceView';
import { PatientIntakeSubmissionWorkspaceView } from './modules/patient/PatientIntakeSubmissionWorkspaceView';
import { PatientRecordsWorkspaceView } from './modules/patient/PatientRecordsWorkspaceView';

import { ProtectedRoute } from './components/common/ProtectedRoute';

const DashboardRedirect = () => {
  const { isLoggedIn, currentRole } = useAuth();
  if (!isLoggedIn) {
    return <Navigate to="/" replace />;
  }
  const defaultPath = ROLE_DEFAULT_PATHS[currentRole] || '/bac-si/danh-sach-kham';
  return <Navigate to={defaultPath} replace />;
};

// Chỉ cho phép truy cập các trang public/auth khi CHƯA đăng nhập.
// Khi đã đăng nhập, mọi truy cập ra ngoài workspace (/, /login, /register, /kiosk, /lay-so, ...) đều redirect về workspace của đúng role.
const PublicOnlyRoute = () => {
  const { isLoggedIn, currentRole } = useAuth();
  if (isLoggedIn) {
    const defaultPath = ROLE_DEFAULT_PATHS[currentRole] || '/bac-si/danh-sach-kham';
    return <Navigate to={defaultPath} replace />;
  }
  return <Outlet />;
};

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* Public & Auth Routes (chỉ cho truy cập khi chưa đăng nhập) */}
          <Route element={<PublicOnlyRoute />}>
            <Route path="/" element={<Home />} />
            <Route path="/gioi-thieu" element={<AboutPage />} />
            <Route path="/chuyen-khoa" element={<SpecialtyPage />} />
            <Route path="/khach-hang" element={<CustomerPage />} />
            <Route path="/chuyen-gia" element={<ExpertsPage />} />
            <Route path="/huong-dan" element={<GuidePage />} />
            <Route path="/tien-nghi" element={<Navigate to="/huong-dan" replace />} />
            <Route path="/tin-tuc" element={<NewsPage />} />
            <Route path="/tin-tuc/:id" element={<NewsDetailPage />} />
            <Route path="/kiosk" element={<KioskQueueTicketPage />} />
            <Route path="/lay-so" element={<KioskQueueTicketPage />} />
            <Route path="/dang-nhap" element={<LoginPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dang-ky" element={<LoginPage initialMode="register" />} />
            <Route path="/register" element={<LoginPage initialMode="register" />} />
          </Route>

          {/* Consolidated Internal Workspaces (Nested under DashboardOverview Layout) */}
          <Route element={<DashboardOverview />}>
            {/* BỆNH NHÂN WORKSPACES */}
            <Route element={<ProtectedRoute requiredRole="PATIENT" />}>
              <Route path="/benh-nhan/ho-so" element={<PatientIntakeWorkspaceView />} />
              <Route path="/benh-nhan/ho-so-y-te" element={<PatientMedicalWorkspaceView />} />
              <Route path="/benh-nhan/dong-y" element={<PatientMedicalWorkspaceView />} />
              <Route path="/benh-nhan/trieu-chung" element={<PatientIntakeSubmissionWorkspaceView />} />
              <Route path="/benh-nhan/bao-hiem" element={<PatientMedicalWorkspaceView />} />
              <Route path="/benh-nhan/nhap-ho-so" element={<PatientIntakeSubmissionWorkspaceView />} />
              
              <Route path="/benh-nhan/lich-hen" element={<PatientRecordsWorkspaceView />} />
              <Route path="/benh-nhan/ho-so-don-thuoc" element={<PatientRecordsWorkspaceView />} />
            </Route>

            {/* TIẾP NHẬN WORKSPACES */}
            <Route element={<ProtectedRoute requiredRole="RECEPTIONIST" />}>
              <Route path="/tiep-nhan/danh-sach-cho" element={<ReceptionIntakeWorkspaceView />} />
              <Route path="/tiep-nhan/dang-ky-tai-quay" element={<ReceptionIntakeWorkspaceView />} />
              <Route path="/tiep-nhan/ho-so-benh-nhan" element={<ReceptionIntakeWorkspaceView />} />

              <Route path="/tiep-nhan/benh-nhan" element={<ReceptionPatientManageWorkspaceView />} />
              <Route path="/tiep-nhan/trieu-chung-benh-nhan" element={<ReceptionPatientManageWorkspaceView />} />
              <Route path="/tiep-nhan/hang-cho-phong-kham" element={<ReceptionIntakeWorkspaceView />} />
              
              <Route path="/tiep-nhan/goi-so" element={<ReceptionQueueCallingWorkspaceView />} />

              <Route path="/tiep-nhan/thu-phi" element={<ReceptionBillingWorkspaceView />} />
              <Route path="/tiep-nhan/ho-don" element={<ReceptionBillingWorkspaceView />} />
            </Route>

            {/* ĐIỀU DƯỠNG WORKSPACE */}
            <Route element={<ProtectedRoute requiredRole="NURSE" />}>
              <Route path="/dieu-duong/hang-cho-sinh-hieu" element={<NurseWorkspaceView />} />
              <Route path="/dieu-duong/nhap-sinh-hieu" element={<NurseWorkspaceView />} />
              <Route path="/dieu-duong/canh-bao" element={<NurseWorkspaceView />} />
            </Route>

            {/* BÁC SĨ WORKSPACE */}
            <Route element={<ProtectedRoute requiredRole="DOCTOR" />}>
              <Route path="/bac-si/danh-sach-kham" element={<DoctorWorkspaceView />} />
              <Route path="/bac-si/hang-cho-kham" element={<DoctorWorkspaceView />} />
              <Route path="/bac-si/kham-benh" element={<DoctorWorkspaceView />} />
              <Route path="/bac-si/ke-don" element={<DoctorWorkspaceView />} />
              <Route path="/bac-si/lich-truc" element={<DoctorScheduleWorkspaceView />} />
            </Route>

            {/* XÉT NGHIỆM WORKSPACE */}
            <Route element={<ProtectedRoute requiredRole="LAB" />}>
              <Route path="/xet-nghiem/hang-cho-xet-nghiem" element={<LabWorkspaceView />} />
              <Route path="/xet-nghiem/upload-dicom" element={<LabWorkspaceView />} />
              <Route path="/xet-nghiem/canh-bao" element={<LabWorkspaceView />} />
            </Route>

            {/* QUẢN TRỊ WORKSPACES */}
            <Route element={<ProtectedRoute requiredRole="ADMIN" />}>
              <Route path="/quan-tri/tong-quan" element={<AdminRealtimeWorkspaceView />} />
              <Route path="/quan-tri/bang-gia" element={<AdminFeeWorkspaceView />} />
              <Route path="/quan-tri/phong-lab" element={<AdminRealtimeWorkspaceView />} />
              <Route path="/quan-tri/bac-si" element={<AdminRealtimeWorkspaceView />} />
              <Route path="/quan-tri/bao-cao" element={<AdminStatisticsWorkspaceView />} />
              <Route path="/quan-tri/nhat-ky-he-thong" element={<AdminSecurityWorkspaceView />} />
              <Route path="/quan-tri/fhir-log" element={<AdminSecurityWorkspaceView />} />
            </Route>
          </Route>

          {/* Catch-all Dashboard Redirects */}
          <Route path="/dashboard" element={<DashboardRedirect />} />
          <Route path="/dashboard/*" element={<DashboardRedirect />} />
          <Route path="*" element={<DashboardRedirect />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
