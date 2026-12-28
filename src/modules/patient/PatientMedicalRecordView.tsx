import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  AlertCircle,
  Plus,
  Save,
  CheckCircle2,
  Pencil,
  X,
  Loader2,
  History,
  Calendar,
} from 'lucide-react';
import { ApiError } from '../../services/api';
import { patientService, type PatientProfile } from '../../services/patient/patient.service';
import {
  patientAllergyService,
  parseAllergyItem,
  type AllergyType,
  type PatientAllergyItem,
} from '../../services/patient/patient-allergy.service';
import {
  patientMedicalHistoryService,
  type MedicalHistoryStatus,
  type MedicalHistoryType,
  type PatientMedicalHistoryItem,
} from '../../services/patient/patient-medical-history.service';

const ALLERGY_TYPE_OPTIONS: Array<{ value: AllergyType; label: string }> = [
  { value: 'drug', label: 'Thuốc' },
  { value: 'food', label: 'Thực phẩm' },
  { value: 'environmental', label: 'Môi trường' },
  { value: 'other', label: 'Khác' },
];

const HISTORY_TYPE_OPTIONS: Array<{ value: MedicalHistoryType; label: string }> = [
  { value: 'chronic_disease', label: 'Bệnh lý mạn tính' },
  { value: 'cardiac_procedure', label: 'Can thiệp tim mạch' },
  { value: 'surgery', label: 'Phẫu thuật' },
  { value: 'family_history', label: 'Tiền sử gia đình' },
  { value: 'risk_factor', label: 'Yếu tố nguy cơ' },
];

const HISTORY_STATUS_OPTIONS: Array<{ value: MedicalHistoryStatus; label: string }> = [
  { value: 'active', label: 'Đang điều trị' },
  { value: 'resolved', label: 'Đã khỏi' },
  { value: 'inactive', label: 'Ngưng theo dõi' },
];

function getHistoryTypeLabel(type: MedicalHistoryType): string {
  return HISTORY_TYPE_OPTIONS.find((opt) => opt.value === type)?.label || 'Khác';
}

function getHistoryStatusBadge(status: MedicalHistoryStatus): { label: string; className: string } {
  switch (status) {
    case 'active':
      return {
        label: 'Đang điều trị',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'resolved':
      return {
        label: 'Đã khỏi',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'inactive':
    default:
      return {
        label: 'Ngưng theo dõi',
        className: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

function mapFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 400) return 'Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại và thử lại.';
    if (err.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (err.status === 403) return 'Bạn chưa được cấp quyền thực hiện thao tác này trên hồ sơ.';
    if (err.status === 404) return 'Không tìm thấy bản ghi cần cập nhật. Vui lòng tải lại trang.';
  }
  return fallback;
}

export const PatientMedicalRecordView: React.FC = () => {
  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Allergy state
  const [allergies, setAllergies] = useState<PatientAllergyItem[]>([]);
  const [editingAllergyId, setEditingAllergyId] = useState<string | null>(null);
  const [allergyType, setAllergyType] = useState<AllergyType | ''>('');
  const [allergenName, setAllergenName] = useState<string>('');
  const [reactionDescription, setReactionDescription] = useState<string>('');
  const [isSavingAllergy, setIsSavingAllergy] = useState<boolean>(false);
  const [allergyFeedback, setAllergyFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Medical history state
  const [histories, setHistories] = useState<PatientMedicalHistoryItem[]>([]);
  const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
  const [historyType, setHistoryType] = useState<MedicalHistoryType | ''>('');
  const [conditionName, setConditionName] = useState<string>('');
  const [onsetDate, setOnsetDate] = useState<string>('');
  const [historyNotes, setHistoryNotes] = useState<string>('');
  const [historyStatus, setHistoryStatus] = useState<MedicalHistoryStatus>('active');
  const [isSavingHistory, setIsSavingHistory] = useState<boolean>(false);
  const [historyFeedback, setHistoryFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchRecords = useCallback(async (patientId: string) => {
    const [allergyList, historyList] = await Promise.all([
      patientAllergyService.getAllergies(patientId),
      patientMedicalHistoryService.getMedicalHistories(patientId),
    ]);
    setAllergies(Array.isArray(allergyList) ? allergyList : []);
    setHistories(Array.isArray(historyList) ? historyList : []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const myPatients = await patientService.getMyPatients(true);
        const linked = Array.isArray(myPatients) ? myPatients[0] ?? null : null;
        if (cancelled) return;
        setPatient(linked);
        if (linked?.patientId) {
          await fetchRecords(linked.patientId);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            mapFriendlyError(err, 'Không thể tải thông tin dị ứng và tiền sử bệnh. Vui lòng thử lại sau.'),
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    init();
    return () => {
      cancelled = true;
    };
  }, [fetchRecords]);

  // --- Allergy handlers ---
  const resetAllergyForm = () => {
    setEditingAllergyId(null);
    setAllergyType('');
    setAllergenName('');
    setReactionDescription('');
  };

  const handleStartEditAllergy = (item: PatientAllergyItem) => {
    const parsed = parseAllergyItem(item.allergyText || '');
    setEditingAllergyId(item.allergyId);
    setAllergyType(parsed.type);
    setAllergenName(parsed.name);
    setReactionDescription(parsed.reaction || '');
    setAllergyFeedback(null);
  };

  const handleSubmitAllergy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient?.patientId) return;
    if (!allergyType) {
      setAllergyFeedback({ type: 'error', text: 'Vui lòng chọn loại dị ứng.' });
      return;
    }
    if (!allergenName.trim()) {
      setAllergyFeedback({ type: 'error', text: 'Vui lòng nhập tên chất hoặc thuốc gây dị ứng.' });
      return;
    }

    setIsSavingAllergy(true);
    setAllergyFeedback(null);
    try {
      if (editingAllergyId) {
        await patientAllergyService.updateAllergy(patient.patientId, editingAllergyId, {
          allergyType,
          allergenName: allergenName.trim(),
          reactionDescription: reactionDescription.trim() || undefined,
        });
        setAllergyFeedback({ type: 'success', text: 'Đã cập nhật thông tin dị ứng thành công!' });
      } else {
        await patientAllergyService.createAllergy(patient.patientId, {
          allergyType,
          allergenName: allergenName.trim(),
          reactionDescription: reactionDescription.trim() || undefined,
        });
        setAllergyFeedback({ type: 'success', text: 'Đã thêm mới thông tin dị ứng thành công!' });
      }
      resetAllergyForm();
      await fetchRecords(patient.patientId);
    } catch (err) {
      setAllergyFeedback({
        type: 'error',
        text: mapFriendlyError(err, 'Không thể lưu thông tin dị ứng. Vui lòng thử lại.'),
      });
    } finally {
      setIsSavingAllergy(false);
    }
  };

  // --- Medical History handlers ---
  const resetHistoryForm = () => {
    setEditingHistoryId(null);
    setHistoryType('');
    setConditionName('');
    setOnsetDate('');
    setHistoryNotes('');
    setHistoryStatus('active');
  };

  const handleStartEditHistory = (item: PatientMedicalHistoryItem) => {
    setEditingHistoryId(item.historyId);
    setHistoryType(item.historyType);
    setConditionName(item.conditionName || '');
    setOnsetDate(item.onsetDate ? String(item.onsetDate).slice(0, 10) : '');
    setHistoryNotes(item.notes || '');
    setHistoryStatus(item.status || 'active');
    setHistoryFeedback(null);
  };

  const handleSubmitHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient?.patientId) return;
    if (!historyType) {
      setHistoryFeedback({ type: 'error', text: 'Vui lòng chọn loại tiền sử bệnh.' });
      return;
    }
    if (!conditionName.trim()) {
      setHistoryFeedback({ type: 'error', text: 'Vui lòng nhập tên bệnh lý hoặc thủ thuật.' });
      return;
    }

    setIsSavingHistory(true);
    setHistoryFeedback(null);
    try {
      if (editingHistoryId) {
        await patientMedicalHistoryService.updateMedicalHistory(patient.patientId, editingHistoryId, {
          historyType,
          conditionName: conditionName.trim(),
          onsetDate: onsetDate ? onsetDate : null,
          notes: historyNotes.trim() ? historyNotes.trim() : null,
          status: historyStatus,
        });
        setHistoryFeedback({ type: 'success', text: 'Đã cập nhật tiền sử bệnh lý thành công!' });
      } else {
        await patientMedicalHistoryService.createMedicalHistory(patient.patientId, {
          historyType,
          conditionName: conditionName.trim(),
          onsetDate: onsetDate || undefined,
          notes: historyNotes.trim() || undefined,
        });
        setHistoryFeedback({ type: 'success', text: 'Đã thêm mới tiền sử bệnh lý thành công!' });
      }
      resetHistoryForm();
      await fetchRecords(patient.patientId);
    } catch (err) {
      setHistoryFeedback({
        type: 'error',
        text: mapFriendlyError(err, 'Không thể lưu tiền sử bệnh lý. Vui lòng thử lại.'),
      });
    } finally {
      setIsSavingHistory(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto bg-white p-8 rounded-2xl border border-slate-200/90 shadow-xs flex items-center justify-center gap-2.5 text-sm font-semibold text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span>Đang tải thông tin dị ứng và tiền sử bệnh...</span>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="max-w-4xl mx-auto bg-white p-8 rounded-2xl border border-slate-200/90 shadow-xs text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">Tài khoản chưa liên kết hồ sơ bệnh nhân</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Vui lòng liên kết hồ sơ bệnh nhân tại mục <strong>Hồ sơ khách hàng</strong> trước khi khai báo và cập nhật dị ứng hoặc tiền sử bệnh lý.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 max-w-4xl mx-auto pb-24 sm:pb-6">
      {/* Header Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-700 shrink-0" />
          <span>Dị Ứng & Tiền Sử Bệnh Lý</span>
        </h2>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          Thông tin bạn cập nhật sẽ được đồng bộ trực tiếp vào hồ sơ bệnh án để điều dưỡng và bác sĩ theo dõi trong các lần khám.
        </p>
      </div>

      {/* Patient Identifier Banner */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white p-4 sm:p-5 rounded-2xl shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="space-y-1 w-full">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-blue-300">
            Hồ sơ Bệnh nhân Đã Liên Kết
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
            <span className="text-base sm:text-lg font-black tracking-tight break-words">{patient.fullName}</span>
            <span className="hidden sm:inline w-1.5 h-1.5 bg-blue-400 rounded-full" />
            <span className="text-xs sm:text-sm font-bold text-blue-100">
              Mã BN: <strong className="text-amber-400 font-mono">{patient.patientCode || '---'}</strong>
            </span>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-rose-700 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Khối 1: Dị Ứng */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/90 shadow-xs space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h3 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>1. Danh Sách Dị Ứng ({allergies.length})</span>
          </h3>
          {editingAllergyId && (
            <button
              type="button"
              onClick={resetAllergyForm}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold cursor-pointer border-none"
            >
              <X className="w-3.5 h-3.5" />
              <span>Hủy chỉnh sửa</span>
            </button>
          )}
        </div>

        {allergyFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              allergyFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {allergyFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{allergyFeedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmitAllergy} className="p-3.5 sm:p-4 rounded-xl bg-rose-50/40 border border-rose-100 space-y-3">
          <div className="text-xs font-bold text-rose-900">
            {editingAllergyId ? 'Chỉnh sửa bản ghi dị ứng' : 'Khai báo dị ứng mới'}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Loại dị ứng *</label>
              <select
                required
                value={allergyType}
                onChange={(e) => setAllergyType(e.target.value as AllergyType | '')}
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500 font-semibold text-slate-800"
              >
                <option value="">-- Chọn loại dị ứng --</option>
                {ALLERGY_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên tác nhân / thuốc dị ứng *</label>
              <input
                type="text"
                required
                value={allergenName}
                onChange={(e) => setAllergenName(e.target.value)}
                placeholder="VD: Penicillin, tôm, phấn hoa..."
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Phản ứng (không bắt buộc)</label>
              <input
                type="text"
                value={reactionDescription}
                onChange={(e) => setReactionDescription(e.target.value)}
                placeholder="VD: Nổi mề đay, khó thở..."
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSavingAllergy}
              className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-60"
            >
              {isSavingAllergy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : editingAllergyId ? (
                <Save className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{editingAllergyId ? 'Lưu thay đổi dị ứng' : 'Thêm dị ứng'}</span>
            </button>
          </div>
        </form>

        {allergies.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Chưa có thông tin dị ứng nào được ghi nhận trong hồ sơ.
          </div>
        ) : (
          <div className="space-y-2.5">
            {allergies.map((item) => {
              const parsed = parseAllergyItem(item.allergyText || '');
              const isEditingThis = editingAllergyId === item.allergyId;
              return (
                <div
                  key={item.allergyId}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                    isEditingThis
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-slate-50/60 border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-bold">
                        {parsed.typeLabel}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">{parsed.name}</span>
                    </div>
                    {parsed.reaction && (
                      <div className="text-[11px] text-slate-600">
                        Phản ứng: <strong className="text-slate-800">{parsed.reaction}</strong>
                      </div>
                    )}
                    {item.recordedAt && (
                      <div className="text-[10px] text-slate-400">
                        Cập nhật: {new Date(item.recordedAt).toLocaleString('vi-VN')}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartEditAllergy(item)}
                    className="w-full sm:w-auto justify-center px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Chỉnh sửa</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Khối 2: Tiền Sử Bệnh Lý */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/90 shadow-xs space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h3 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600 shrink-0" />
            <span>2. Tiền Sử Bệnh Lý ({histories.length})</span>
          </h3>
          {editingHistoryId && (
            <button
              type="button"
              onClick={resetHistoryForm}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold cursor-pointer border-none"
            >
              <X className="w-3.5 h-3.5" />
              <span>Hủy chỉnh sửa</span>
            </button>
          )}
        </div>

        {historyFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              historyFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {historyFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{historyFeedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmitHistory} className="p-3.5 sm:p-4 rounded-xl bg-indigo-50/40 border border-indigo-100 space-y-3">
          <div className="text-xs font-bold text-indigo-900">
            {editingHistoryId ? 'Chỉnh sửa tiền sử bệnh lý' : 'Khai báo tiền sử bệnh lý mới'}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Loại tiền sử *</label>
              <select
                required
                value={historyType}
                onChange={(e) => setHistoryType(e.target.value as MedicalHistoryType | '')}
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
              >
                <option value="">-- Chọn loại tiền sử --</option>
                {HISTORY_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Ngày phát hiện / khởi phát</label>
              <input
                type="date"
                value={onsetDate}
                onChange={(e) => setOnsetDate(e.target.value)}
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className={editingHistoryId ? '' : 'md:col-span-2'}>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên bệnh lý / thủ thuật *</label>
              <input
                type="text"
                required
                maxLength={255}
                value={conditionName}
                onChange={(e) => setConditionName(e.target.value)}
                placeholder="VD: Tăng huyết áp độ 2, Đặt stent LAD năm 2022..."
                className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {editingHistoryId && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Trạng thái</label>
                <select
                  value={historyStatus}
                  onChange={(e) => setHistoryStatus(e.target.value as MedicalHistoryStatus)}
                  className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
                >
                  {HISTORY_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Ghi chú điều trị / diễn tiến (không bắt buộc)</label>
            <textarea
              rows={2}
              value={historyNotes}
              onChange={(e) => setHistoryNotes(e.target.value)}
              placeholder="VD: Đang uống Amlodipine 5mg hằng ngày, huyết áp mục tiêu < 130/80..."
              className="w-full px-3 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSavingHistory}
              className="w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-60"
            >
              {isSavingHistory ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : editingHistoryId ? (
                <Save className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{editingHistoryId ? 'Lưu thay đổi tiền sử' : 'Thêm tiền sử bệnh'}</span>
            </button>
          </div>
        </form>

        {histories.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Chưa có thông tin tiền sử bệnh lý nào được ghi nhận trong hồ sơ.
          </div>
        ) : (
          <div className="space-y-2.5">
            {histories.map((item) => {
              const statusBadge = getHistoryStatusBadge(item.status);
              const isEditingThis = editingHistoryId === item.historyId;
              return (
                <div
                  key={item.historyId}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                    isEditingThis
                      ? 'bg-indigo-50/70 border-indigo-300'
                      : 'bg-slate-50/60 border-slate-200/80 hover:bg-slate-50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                        {getHistoryTypeLabel(item.historyType)}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">{item.conditionName}</span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusBadge.className}`}>
                        {statusBadge.label}
                      </span>
                    </div>
                    {item.onsetDate && (
                      <div className="text-[11px] text-slate-600 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>Ngày phát hiện: {new Date(item.onsetDate).toLocaleDateString('vi-VN')}</span>
                      </div>
                    )}
                    {item.notes && (
                      <div className="text-[11px] text-slate-600">
                        Ghi chú: <span className="text-slate-800">{item.notes}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartEditHistory(item)}
                    className="w-full sm:w-auto justify-center px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Chỉnh sửa</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
