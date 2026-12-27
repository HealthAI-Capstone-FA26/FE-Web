import { appointmentService } from '../../services/appointment/appointment.service';
import {
  encounterService,
  type CompleteRegistrationResponse,
} from '../../services/encounter/encounter.service';
import { chiefComplaintService } from '../../services/reception/chief-complaint.service';
import { consentService } from '../../services/consent/consent.service';
import { patientService } from '../../services/patient/patient.service';
import type { IntakeData } from './components/ReceptionIntakeModal';

const draftStorageKey = (appointmentId: string) => `pending_intake_${appointmentId}`;

/**
 * Lưu nháp dữ liệu tiếp đón lên BE (để máy Thu ngân khác vẫn đọc được)
 * và lưu kèm bản dự phòng ở localStorage.
 */
export async function savePendingIntakeDraft(
  appointmentId: string,
  intakeData: IntakeData,
): Promise<void> {
  try {
    localStorage.setItem(draftStorageKey(appointmentId), JSON.stringify(intakeData));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
  try {
    await appointmentService.saveIntakeDraft(appointmentId, intakeData as unknown as Record<string, any>);
  } catch (err) {
    console.warn('Không thể đồng bộ nháp tiếp đón lên BE:', err);
  }
}

/**
 * Đọc nháp tiếp đón ưu tiên từ BE (đồng bộ đa máy/đa quầy), fallback localStorage.
 */
export async function loadPendingIntakeDraft(appointmentId: string): Promise<IntakeData | null> {
  try {
    const appt = await appointmentService.getAppointmentById(appointmentId);
    if (appt?.pendingIntakeData && typeof appt.pendingIntakeData === 'object') {
      return appt.pendingIntakeData as IntakeData;
    }
  } catch (err) {
    console.warn('Không thể tải nháp tiếp đón từ BE, dùng fallback localStorage:', err);
  }

  try {
    const stored = localStorage.getItem(draftStorageKey(appointmentId));
    if (stored) {
      return JSON.parse(stored) as IntakeData;
    }
  } catch {
    // Bỏ qua lỗi đọc localStorage
  }

  return null;
}

/**
 * Xóa nháp tiếp đón trên cả BE và localStorage sau khi đã ghi vào Encounter.
 */
export async function clearPendingIntakeDraft(appointmentId: string): Promise<void> {
  try {
    localStorage.removeItem(draftStorageKey(appointmentId));
  } catch {
    // Bỏ qua
  }
  try {
    await appointmentService.saveIntakeDraft(appointmentId, null);
  } catch {
    // Không chặn luồng chính nếu dọn nháp lỗi
  }
}

export async function applyIntakeAndCompleteRegistration(params: {
  encounterId: string;
  patientId?: string;
  encounterStatus?: string;
  intakeData?: IntakeData | null;
  fallbackReasonForVisit?: string;
  fallbackPatient?: { identityNumber?: string; insuranceNumber?: string } | null;
}): Promise<CompleteRegistrationResponse | null> {
  const {
    encounterId,
    encounterStatus,
    intakeData,
    fallbackReasonForVisit,
    fallbackPatient,
  } = params;

  let patientId = params.patientId || intakeData?.patientId;
  if (!patientId) {
    try {
      const detail = await encounterService.getEncounterById(encounterId);
      patientId = detail?.patientId;
    } catch (e) {
      console.warn('Không thể tra cứu patientId từ encounter:', e);
    }
  }

  const reasonForVisit =
    intakeData?.chiefComplaint?.reasonForVisit || fallbackReasonForVisit;
  if (reasonForVisit) {
    try {
      await chiefComplaintService.upsert(encounterId, {
        reasonForVisit,
        symptoms: intakeData?.chiefComplaint?.symptoms,
        inputChannel: intakeData?.chiefComplaint?.inputChannel || 'receptionist_assisted',
      });
    } catch (ccErr) {
      console.warn('Lỗi ghi nhận lý do khám:', ccErr);
    }
  }

  if (intakeData?.identityVerification || fallbackPatient) {
    try {
      let idNum =
        intakeData?.identityVerification?.identityNumber || fallbackPatient?.identityNumber;
      let insNum =
        intakeData?.identityVerification?.insuranceNumber || fallbackPatient?.insuranceNumber;
      if ((!idNum || !insNum) && patientId) {
        try {
          const p = await patientService.getPatientById(patientId);
          if (!idNum) idNum = p?.identityNumber || undefined;
          if (!insNum) insNum = p?.insuranceNumber || undefined;
        } catch {
          // Bỏ qua lỗi tải hồ sơ
        }
      }
      await encounterService.recordIdentityVerification(encounterId, {
        verificationMethod: intakeData?.identityVerification?.verificationMethod || 'national_id_card',
        verificationStatus: intakeData?.identityVerification?.verificationStatus || 'verified',
        mismatchNotes: intakeData?.identityVerification?.mismatchNotes,
        identityNumber: idNum || undefined,
        insuranceNumber: insNum || undefined,
      });
    } catch (idErr) {
      console.warn('Lỗi ghi nhận xác minh danh tính:', idErr);
    }
  }

  if (patientId && intakeData) {
    try {
      await consentService.ensureSelectedAiConsents(patientId, encounterId, intakeData.consents);
    } catch (csErr) {
      console.warn('Lỗi lưu cam kết bệnh nhân:', csErr);
    }
  }

  if (encounterStatus && encounterStatus !== 'arrived') {
    return null;
  }

  try {
    return await encounterService.completeRegistration(encounterId);
  } catch (regErr) {
    console.warn('Lỗi completeRegistration:', regErr);
    return null;
  }
}

/**
 * Luồng hậu thanh toán dùng chung cho Quầy Gọi Số, Lịch Hẹn và Thu Phí:
 * Tạo Encounter từ lịch hẹn đã thanh toán -> đọc nháp tiếp đón từ BE -> ghi ChiefComplaint,
 * IdentityVerification, Consent -> hoàn tất đăng ký sang hàng đợi Điều dưỡng -> xóa nháp.
 */
export async function completePaidConsultationIntake(params: {
  appointmentId: string;
  intakeDataOverride?: IntakeData | null;
  fallbackReasonForVisit?: string;
  fallbackPatient?: { identityNumber?: string; insuranceNumber?: string } | null;
}): Promise<{
  encounter: { encounterId: string; patientId?: string; status?: string };
  registrationResult: CompleteRegistrationResponse | null;
}> {
  const { appointmentId, intakeDataOverride, fallbackReasonForVisit, fallbackPatient } = params;
  const createdEnc = await encounterService.createFromPaidAppointment(appointmentId);
  const intakeData = intakeDataOverride ?? (await loadPendingIntakeDraft(appointmentId));

  const registrationResult = await applyIntakeAndCompleteRegistration({
    encounterId: createdEnc.encounterId,
    patientId: createdEnc.patientId,
    encounterStatus: createdEnc.status,
    intakeData,
    fallbackReasonForVisit,
    fallbackPatient,
  });

  await clearPendingIntakeDraft(appointmentId);
  return { encounter: createdEnc, registrationResult };
}
