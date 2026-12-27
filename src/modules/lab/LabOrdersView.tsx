import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useWorkspaceRefresh } from "../../components/common/WorkspaceContainer";
import {
  FlaskConical,
  CheckCircle2,
  Upload,
  Lock,
  FileText,
  Loader2,
  Building2,
  RefreshCw,
  Search,
  AlertCircle,
  Eye,
  ChevronDown,
  MapPin,
  Pencil,
  AlertTriangle,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  Check,
  ShieldCheck,
  X,
  Calendar,
  Clock,
  CalendarDays,
  Image as ImageIcon,
  ExternalLink,
  Download,
  PauseCircle,
  Trash2,
  ScanLine,
  Activity,
} from "lucide-react";
import { DataTable, type Column } from "../../components/common/DataTable";
import { Modal } from "../../components/common/Modal";
import {
  labRoomService,
  type LabRoomItem,
  type LabStaffRoomAssignment,
} from "../../services/lab/lab-room.service";
import {
  labTaskService,
  type LabTaskItem,
  type LabParameterItem,
} from "../../services/lab/lab-task.service";
import {
  labResultService,
  resolveAttachmentUrl,
  type LabResultDetail,
  type LabResultAttachmentItem,
  type LabOcrScanResult,
  type LabOcrScanIssue,
  type LabXrayScanResult,
  type LabImageClassificationResult,
} from "../../services/lab/lab-result.service";
import { useCan } from "../../hooks/useCan";
import {
  LabTaskStatusBadge,
  ReportExceptionModal,
  ExceptionTimelineDrawer,
} from "../../components/lab-exception";
import {
  RISK_LEVEL_META,
  calculatePatientAge,
  evaluateNumericAgainstBands,
  formatBandRange,
  normalizePatientGender,
  resolveApplicableThresholdBands,
  type RiskLevelKey,
} from "./labThreshold.utils";
import { LabThresholdReferenceTable } from "./LabThresholdReferenceTable";
import { EcgUploadForm } from "./ecg/EcgUploadForm";
import { EcgWorkspacePage } from "./ecg/EcgWorkspacePage";

export type LabDateFilterMode =
  | "today"
  | "yesterday"
  | "7days"
  | "all"
  | "custom";

export interface ThresholdAlertSummaryItem {
  parameterId: string;
  parameterCode: string;
  parameterName: string;
  measuredValue: string | number;
  unit: string;
  rangeMin?: number;
  rangeMax?: number;
  isAbnormal: boolean;
  deviationText: string;
  riskLevel?: "normal" | "low" | "medium" | "high" | "critical";
}

export interface ThresholdAlertSummary {
  task: LabTaskItem;
  labResultId: string;
  totalParameters: number;
  abnormalCount: number;
  items: ThresholdAlertSummaryItem[];
  attachments?: LabResultAttachmentItem[];
}

function isEcgTask(task: LabTaskItem): boolean {
  const testType = task.orderItem?.testType;
  const text = [
    testType?.testName,
    testType?.testCode,
    testType?.category,
    testType?.modality,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return /điện tâm đồ|electrocardiogram|ecg|ecg monitoring|\becg\b/.test(text);
}

const UNKNOWN_THRESHOLD_TOOLTIP =
  "Không có dải ngưỡng áp dụng hoặc giá trị không khớp dải nào; hệ thống chưa thể kết luận bình thường hay bất thường.";
const MIN_OCR_AUTOFILL_CONFIDENCE = 70;

function isAutoFillableBloodOcrField(
  field: LabOcrScanResult["fields"][number],
): boolean {
  return (
    field.valueNumeric !== null &&
    field.valueNumeric !== undefined &&
    field.status !== "rejected" &&
    field.confidence >= MIN_OCR_AUTOFILL_CONFIDENCE &&
    !field.issues.some((issue) => issue.code === "VALUE_NOT_CONFIRMED_LOCALLY")
  );
}

function renderUnknownThresholdBadge() {
  return (
    <span
      title={UNKNOWN_THRESHOLD_TOOLTIP}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-slate-100 text-slate-700 border-slate-300"
    >
      <Info className="w-3 h-3 shrink-0 text-amber-600" />
      <span>Không xác định</span>
    </span>
  );
}

export interface LabOrdersViewProps {
  dateFilterMode?: LabDateFilterMode;
  customDate?: string;
  onChangeDateFilterMode?: (mode: LabDateFilterMode) => void;
}

export const LabOrdersView: React.FC<LabOrdersViewProps> = ({
  dateFilterMode: externalDateFilterMode,
  customDate: externalCustomDate,
  onChangeDateFilterMode,
}) => {
  const { hasRole } = useCan();
  const isLabStaff = hasRole("LAB") || hasRole("ADMIN");

  // Exception Modal & Drawer State
  const [exceptionModalTask, setExceptionModalTask] =
    useState<LabTaskItem | null>(null);
  const [timelineDrawerTask, setTimelineDrawerTask] =
    useState<LabTaskItem | null>(null);

  // Lab Rooms State
  const [labRooms, setLabRooms] = useState<LabRoomItem[]>([]);
  const [myAssignments, setMyAssignments] = useState<LabStaffRoomAssignment[]>(
    [],
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");
  const [isLoadingRooms, setIsLoadingRooms] = useState<boolean>(true);

  // Tasks List State (Tải 1 lần tất cả ca để chuyển phòng tức thì 0ms không phải load lại)
  const [allTasks, setAllTasks] = useState<LabTaskItem[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState<boolean>(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Date Filtering State
  const [localDateFilterMode, setLocalDateFilterMode] =
    useState<LabDateFilterMode>("today");
  const [localCustomDate] = useState<string>(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  });
  const dateFilterMode = externalDateFilterMode ?? localDateFilterMode;
  const customDate = externalCustomDate ?? localCustomDate;
  const setDateFilterMode = onChangeDateFilterMode ?? setLocalDateFilterMode;

  // Action Loading States
  const [startingTaskId, setStartingTaskId] = useState<string | null>(null);

  // Modal 1: Nhập kết quả lần đầu (in_progress)
  const MAX_LAB_ATTACHMENTS = 3;

  const [selectedTask, setSelectedTask] = useState<LabTaskItem | null>(null);
  const [isInputModalOpen, setIsInputModalOpen] = useState<boolean>(false);
  const [ecgUploadTask, setEcgUploadTask] = useState<LabTaskItem | null>(null);
  const [ecgViewTaskId, setEcgViewTaskId] = useState<string | null>(null);
  const [isEcgResultModalOpen, setIsEcgResultModalOpen] = useState(false);
  const [ecgViewResult, setEcgViewResult] = useState<LabResultDetail | null>(
    null,
  );
  const [ecgConclusionDraft, setEcgConclusionDraft] = useState("");
  const [isSavingEcgConclusion, setIsSavingEcgConclusion] = useState(false);

  // Tự động tải thông tin kết quả (trạng thái, thời gian cập nhật, kết luận tổng quát) khi mở modal Xem sóng ECG
  useEffect(() => {
    if (!isEcgResultModalOpen || !ecgViewTaskId) {
      setEcgViewResult(null);
      setEcgConclusionDraft("");
      return;
    }
    let cancelled = false;
    labResultService
      .getLabResultByTaskId(ecgViewTaskId)
      .then((res) => {
        if (!cancelled) {
          setEcgViewResult(res);
          setEcgConclusionDraft(res?.overallConclusion || "");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEcgViewResult(null);
          setEcgConclusionDraft("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isEcgResultModalOpen, ecgViewTaskId]);

  const handleSaveEcgConclusion = async (
    taskId: string,
  ): Promise<LabResultDetail | null> => {
    const trimmed = ecgConclusionDraft.trim();
    if (!trimmed) {
      showToast("Vui lòng nhập kết luận tổng quát / ghi chú trước khi lưu.", "error");
      return null;
    }
    setIsSavingEcgConclusion(true);
    try {
      let saved: LabResultDetail;
      if (ecgViewResult?.labResultId) {
        saved = await labResultService.updateLabResult(
          ecgViewResult.labResultId,
          {
            overallConclusion: trimmed,
            resultStatus: "preliminary",
          },
        );
      } else {
        saved = await labResultService.submitLabResult(taskId, {
          values: [],
          overallConclusion: trimmed,
          resultStatus: "preliminary",
        });
      }
      setEcgViewResult(saved);
      setEcgConclusionDraft(saved.overallConclusion || trimmed);
      showToast("Đã lưu kết luận tổng quát cho ca ECG.", "success");
      window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
      await fetchTasks(true);
      return saved;
    } catch (err: any) {
      showToast(
        err?.message || "Không thể lưu kết luận tổng quát cho ca ECG.",
        "error",
      );
      return null;
    } finally {
      setIsSavingEcgConclusion(false);
    }
  };
  const [paramValues, setParamValues] = useState<
    Record<
      string,
      { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
    >
  >({});
  const [findingsText, setFindingsText] = useState<string>("");
  const [overallConclusion, setOverallConclusion] = useState<string>("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isSubmittingResult, setIsSubmittingResult] = useState<boolean>(false);

  // Blood test OCR & Chest X-ray scan state (Upload ảnh -> Quét/Xác thực -> Kết quả/Khung nhập -> Kết luận & Lưu)
  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [isScanningOcr, setIsScanningOcr] = useState<boolean>(false);
  const [ocrScanResult, setOcrScanResult] = useState<LabOcrScanResult | null>(
    null,
  );
  const [xrayScanResult, setXrayScanResult] =
    useState<LabXrayScanResult | null>(null);
  const [xrayClassifyResult, setXrayClassifyResult] =
    useState<LabImageClassificationResult | null>(null);
  const [echoClassifyResult, setEchoClassifyResult] =
    useState<LabImageClassificationResult | null>(null);
  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);
  const ocrRequestSeqRef = useRef<number>(0);
  const verifiedImageMetaRef = useRef<
    Map<string, { imageType: string; confidenceLabel: string }>
  >(new Map());
  const inputDraftsRef = useRef<
    Map<
      string,
      {
        ocrFile: File | null;
        ocrScanResult: LabOcrScanResult | null;
        xrayScanResult: LabXrayScanResult | null;
        xrayClassifyResult: LabImageClassificationResult | null;
        echoClassifyResult: LabImageClassificationResult | null;
        paramValues: Record<
          string,
          { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
        >;
        findingsText: string;
        overallConclusion: string;
        selectedFiles: File[];
        inputModalTab: "entry" | "thresholds";
      }
    >
  >(new Map());

  const cancelPendingOcr = useCallback(() => {
    ocrRequestSeqRef.current += 1;
    if (ocrAbortRef.current) {
      ocrAbortRef.current.abort();
      ocrAbortRef.current = null;
    }
    setIsScanningOcr(false);
  }, []);

  const isBloodTestTask = (task: LabTaskItem | null): boolean => {
    if (!task) return false;
    const tt = task.orderItem?.testType;
    return (tt?.modality || tt?.category || "").toLowerCase() === "blood_test";
  };

  const isXrayTask = (task: LabTaskItem | null): boolean => {
    if (!task) return false;
    const tt = task.orderItem?.testType;
    return (tt?.modality || tt?.category || "").toLowerCase() === "xray";
  };

  const isEchoTask = (task: LabTaskItem | null): boolean => {
    if (!task) return false;
    const tt = task.orderItem?.testType;
    return (tt?.modality || tt?.category || "").toLowerCase() === "echo";
  };

  useEffect(() => {
    return () => {
      if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
    };
  }, [ocrPreviewUrl]);

  useEffect(() => {
    if (!isInputModalOpen) {
      cancelPendingOcr();
    }
  }, [isInputModalOpen, cancelPendingOcr]);

  useEffect(() => {
    return () => {
      cancelPendingOcr();
    };
  }, [cancelPendingOcr]);

  // Modal 2: Xem & Bổ sung / Chỉnh sửa kết quả EMR (completed)
  const [viewingResult, setViewingResult] = useState<LabResultDetail | null>(
    null,
  );
  const [isViewResultModalOpen, setIsViewResultModalOpen] =
    useState<boolean>(false);
  const [isLoadingResultDetail, setIsLoadingResultDetail] =
    useState<boolean>(false);
  const [isEditingInViewModal, setIsEditingInViewModal] =
    useState<boolean>(false);
  const [editParamValues, setEditParamValues] = useState<
    Record<
      string,
      { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
    >
  >({});
  const [editConclusion, setEditConclusion] = useState<string>("");
  const [editSelectedFiles, setEditSelectedFiles] = useState<File[]>([]);
  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<
    string | null
  >(null);

  // Modal 3: Thông báo tổng kết đối soát ngưỡng ngay sau khi Lưu
  const [alertSummary, setAlertSummary] =
    useState<ThresholdAlertSummary | null>(null);
  const [isAlertSummaryModalOpen, setIsAlertSummaryModalOpen] =
    useState<boolean>(false);

  // Modal Ký số kết quả EMR (POST /lab-results/:id/sign sau khi Complete)
  const [pendingSign, setPendingSign] = useState<{
    labResultId: string;
    task: LabTaskItem;
    summary?: ThresholdAlertSummary | null;
  } | null>(null);
  const [preparingSignTaskId, setPreparingSignTaskId] = useState<string | null>(
    null,
  );
  const [signPassword, setSignPassword] = useState<string>("");
  const [signError, setSignError] = useState<string | null>(null);
  const [isSigningResult, setIsSigningResult] = useState<boolean>(false);

  // Modal Error states (Hiển thị trực tiếp bên trong Modal)
  const [modalError, setModalError] = useState<string | null>(null);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [inputModalTab, setInputModalTab] = useState<"entry" | "thresholds">(
    "entry",
  );
  const [viewModalTab, setViewModalTab] = useState<"result" | "thresholds">(
    "result",
  );

  // Toast notification
  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const showToast = (
    message: string,
    type: "success" | "error" | "info" = "success",
  ) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  // 1. Load danh sách phòng Lab và phòng của KTV hiện tại
  useEffect(() => {
    let isMounted = true;
    const fetchRooms = async () => {
      setIsLoadingRooms(true);
      try {
        const [allRooms, myAssigned] = await Promise.all([
          labRoomService.getLabRooms().catch(() => []),
          labRoomService.getMyAssignments().catch(() => []),
        ]);

        if (!isMounted) return;

        setLabRooms(Array.isArray(allRooms) ? allRooms : []);
        setMyAssignments(Array.isArray(myAssigned) ? myAssigned : []);

        // Mặc định chọn phòng được phân công đầu tiên của KTV, hoặc phòng đầu tiên trong danh mục
        if (myAssigned.length > 0) {
          setSelectedRoomId(myAssigned[0].labRoomId);
        } else if (allRooms.length > 0) {
          setSelectedRoomId(allRooms[0].labRoomId);
        }
      } catch (err: any) {
        console.error("Lỗi tải danh mục phòng Lab:", err);
        if (isMounted) showToast("Không thể tải danh mục phòng Lab", "error");
      } finally {
        if (isMounted) setIsLoadingRooms(false);
      }
    };

    fetchRooms();
    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Load toàn bộ Tasks (1 request duy nhất, lọc phòng/ngày/trạng thái trong RAM để KPI và số ca từng phòng luôn chính xác)
  const fetchTasks = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingTasks(true);
    setTaskError(null);
    try {
      const data = await labTaskService.getLabTasks({});
      const paidOnly = (Array.isArray(data) ? data : []).filter(
        (t) => Boolean(t.paymentVerified) && t.status !== "payment_pending",
      );
      setAllTasks(paidOnly);
    } catch (err: any) {
      console.error("Lỗi tải danh sách chỉ định xét nghiệm:", err);
      setTaskError(
        err?.message ||
          "Không thể kết nối máy chủ để tải danh sách xét nghiệm.",
      );
    } finally {
      if (!silent) setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useWorkspaceRefresh(() => fetchTasks());

  const formatLocalDate = (d: Date | string | undefined | null): string => {
    if (!d) return "";
    const date = new Date(d);
    if (isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const getTaskDateStr = (task: LabTaskItem): string => {
    return formatLocalDate(task.orderItem?.order?.orderedAt || task.createdAt);
  };

  const getTaskTimestamp = (task: LabTaskItem): number => {
    const raw = task.orderItem?.order?.orderedAt || task.createdAt;
    const time = new Date(raw).getTime();
    return isNaN(time) ? 0 : time;
  };

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  const sevenDaysAgoTime = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  // Lọc toàn bộ ca theo ngày đang chọn (dùng để đếm chính xác số ca theo ngày cho từng phòng trong dropdown)
  const allTasksForDate = useMemo(() => {
    if (dateFilterMode === "all") return allTasks;
    return allTasks.filter((t) => {
      const dStr = getTaskDateStr(t);
      const time = getTaskTimestamp(t);
      if (dateFilterMode === "today") return dStr === todayStr;
      if (dateFilterMode === "yesterday") return dStr === yesterdayStr;
      if (dateFilterMode === "7days") return time >= sevenDaysAgoTime;
      if (dateFilterMode === "custom") return dStr === customDate;
      return true;
    });
  }, [
    allTasks,
    dateFilterMode,
    customDate,
    todayStr,
    yesterdayStr,
    sevenDaysAgoTime,
  ]);

  // Lọc tức thì trong RAM theo phòng Lab đang chọn (0ms, không tốn request mạng)
  const tasksForRoom = useMemo(() => {
    if (!selectedRoomId || selectedRoomId === "ALL") {
      return allTasks;
    }
    return allTasks.filter((t) => t.labRoomId === selectedRoomId);
  }, [allTasks, selectedRoomId]);

  // Thống kê số lượng ca theo mốc ngày
  const dateStats = useMemo(() => {
    let todayCount = 0;
    let yesterdayCount = 0;
    let sevenDaysCount = 0;

    tasksForRoom.forEach((t) => {
      const dStr = getTaskDateStr(t);
      const time = getTaskTimestamp(t);
      if (dStr === todayStr) todayCount++;
      if (dStr === yesterdayStr) yesterdayCount++;
      if (time >= sevenDaysAgoTime) sevenDaysCount++;
    });

    return {
      today: todayCount,
      yesterday: yesterdayCount,
      sevenDays: sevenDaysCount,
      all: tasksForRoom.length,
    };
  }, [tasksForRoom, todayStr, yesterdayStr, sevenDaysAgoTime]);

  // Lọc danh sách theo ngày (đơn ngày giữ FIFO tới trước làm trước; nhiều ngày/tất cả sort giảm dần mới nhất lên đầu)
  const tasksForDate = useMemo(() => {
    if (dateFilterMode === "all") {
      return [...tasksForRoom].sort(
        (a, b) => getTaskTimestamp(b) - getTaskTimestamp(a),
      );
    }

    const filtered = tasksForRoom.filter((t) => {
      const dStr = getTaskDateStr(t);
      const time = getTaskTimestamp(t);

      if (dateFilterMode === "today") {
        return dStr === todayStr;
      }
      if (dateFilterMode === "yesterday") {
        return dStr === yesterdayStr;
      }
      if (dateFilterMode === "7days") {
        return time >= sevenDaysAgoTime;
      }
      if (dateFilterMode === "custom") {
        return dStr === customDate;
      }
      return true;
    });

    if (dateFilterMode === "7days") {
      return [...filtered].sort(
        (a, b) => getTaskTimestamp(b) - getTaskTimestamp(a),
      );
    }

    return filtered;
  }, [
    tasksForRoom,
    dateFilterMode,
    customDate,
    todayStr,
    yesterdayStr,
    sevenDaysAgoTime,
  ]);

  // Thống kê nhanh theo phạm vi ngày đang chọn
  const activeDateStats = useMemo(() => {
    const total = tasksForDate.length;
    const ready = tasksForDate.filter((t) => t.status === "ready").length;
    const inProgress = tasksForDate.filter(
      (t) => t.status === "in_progress",
    ).length;
    const completed = tasksForDate.filter(
      (t) => t.status === "completed",
    ).length;
    const paymentPending = tasksForDate.filter(
      (t) => !t.paymentVerified || t.status === "payment_pending",
    ).length;

    const onHold = tasksForDate.filter((t) => t.status === "on_hold").length;
    return { total, ready, inProgress, completed, paymentPending, onHold };
  }, [tasksForDate]);

  // Lọc theo trạng thái & search box trong RAM (giữ nguyên activeDateStats và số ca từng phòng)
  const filteredTasks = useMemo(() => {
    const byStatus =
      statusFilter === "ALL"
        ? tasksForDate
        : tasksForDate.filter((t) => t.status === statusFilter);
    if (!searchQuery.trim()) return byStatus;
    const term = searchQuery.toLowerCase().trim();
    return byStatus.filter((t) => {
      const patientName =
        t.orderItem?.order?.encounter?.patient?.fullName?.toLowerCase() || "";
      const patientCode =
        t.orderItem?.order?.encounter?.patient?.patientCode?.toLowerCase() ||
        "";
      const testName = t.orderItem?.testType?.testName?.toLowerCase() || "";
      const orderCode = t.orderItem?.order?.orderCode?.toLowerCase() || "";
      const doctorName =
        t.orderItem?.order?.orderedByUser?.profile?.fullName?.toLowerCase() ||
        "";
      return (
        patientName.includes(term) ||
        patientCode.includes(term) ||
        testName.includes(term) ||
        orderCode.includes(term) ||
        doctorName.includes(term)
      );
    });
  }, [tasksForDate, statusFilter, searchQuery]);

  const isTaskInAssignedRoom = (task?: LabTaskItem | null) => {
    if (!task) return false;
    return myAssignments.some((a) => a.labRoomId === task.labRoomId);
  };

  const hasEcgRecording = (task: LabTaskItem): boolean =>
    isEcgTask(task) &&
    Array.isArray(task.ecgRecordings) &&
    task.ecgRecordings.length > 0;

  // Thao tác: KTV mở form nhập kết quả (nếu ca đang 'ready' thì tự động gọi /receive trước)
  const handleStartOrOpenInput = async (task: LabTaskItem) => {
    if (isEcgTask(task)) {
      if (task.status !== "ready" && task.status !== "in_progress") return;
      if (hasEcgRecording(task)) {
        setEcgViewTaskId(task.labTaskId);
        setIsEcgResultModalOpen(true);
        return;
      }
      setStartingTaskId(task.labTaskId);
      try {
        let activeTask = task;
        if (task.status === "ready") {
          const received = await labTaskService.receiveLabTask(task.labTaskId);
          activeTask = {
            ...task,
            ...received,
            status: "in_progress",
            orderItem: task.orderItem,
            labResult: task.labResult,
          };
        }
        await fetchTasks(true);
        window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
        if (hasEcgRecording(activeTask)) {
          setEcgViewTaskId(activeTask.labTaskId);
          setIsEcgResultModalOpen(true);
        } else {
          setEcgUploadTask(activeTask);
        }
      } catch (err: any) {
        setTaskError(
          err?.response?.data?.message ||
            err?.message ||
            "Không thể tiếp nhận ca ECG.",
        );
      } finally {
        setStartingTaskId(null);
      }
      return;
    }

    if (task.status !== "ready") {
      handleOpenInputModal(task);
      return;
    }
    setStartingTaskId(task.labTaskId);
    try {
      const received = await labTaskService.receiveLabTask(task.labTaskId);
      const activeTask: LabTaskItem = {
        ...task,
        ...received,
        status: "in_progress",
        orderItem: task.orderItem,
        labResult: task.labResult,
      };
      fetchTasks(true);
      window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
      handleOpenInputModal(activeTask);
    } catch (err: any) {
      showToast(
        err?.message ||
          "Không thể bắt đầu xét nghiệm. Vui lòng kiểm tra phân công phòng.",
        "error",
      );
      fetchTasks(true);
    } finally {
      setStartingTaskId(null);
    }
  };

  const normalizeAllowedOptions = (
    allowedValues?: Array<string | { value: string; label: string }> | null,
  ): Array<{ value: string; label: string }> => {
    if (!Array.isArray(allowedValues)) return [];
    return allowedValues
      .map((item) =>
        typeof item === "string"
          ? { value: item, label: item }
          : item && typeof item === "object" && "value" in item
            ? {
                value: String(item.value),
                label: String(item.label ?? item.value),
              }
            : null,
      )
      .filter((x): x is { value: string; label: string } => x !== null);
  };

  const formatResultValueDisplay = (
    v: any,
    taskParam?: LabParameterItem,
  ): string | number => {
    if (v?.valueNumeric !== null && v?.valueNumeric !== undefined)
      return v.valueNumeric;
    if (typeof v?.valueBoolean === "boolean")
      return v.valueBoolean ? "Có" : "Không";
    if (v?.valueText) {
      const options = normalizeAllowedOptions(
        v?.parameter?.allowedValues ?? taskParam?.allowedValues,
      );
      const matched = options.find((o) => o.value === v.valueText);
      return matched ? matched.label : v.valueText;
    }
    return "-";
  };

  // Lưu nháp theo taskId khi đóng modal chưa bấm Lưu (click ra ngoài / nút Đóng)
  const handleCloseInputModal = () => {
    if (selectedTask) {
      inputDraftsRef.current.set(selectedTask.labTaskId, {
        ocrFile,
        ocrScanResult,
        xrayScanResult,
        xrayClassifyResult,
        echoClassifyResult,
        paramValues,
        findingsText,
        overallConclusion,
        selectedFiles,
        inputModalTab,
      });
    }
    setIsInputModalOpen(false);
  };

  // Mở modal nhập / chỉnh sửa kết quả (khi ca đang in_progress — hỗ trợ upload lại OCR / X-quang / Siêu âm tim)
  const handleOpenInputModal = (
    task: LabTaskItem,
    existingOverride?: LabResultDetail | null,
  ) => {
    cancelPendingOcr();
    setSelectedTask(task);
    setModalError(null);

    const existingResult = existingOverride ?? task.labResult;
    const existingId =
      existingResult?.labResultId || (existingResult as any)?.resultId || null;
    setEditingResultId(existingId);

    const draft = existingOverride
      ? undefined
      : inputDraftsRef.current.get(task.labTaskId);
    if (draft) {
      setOcrFile(draft.ocrFile);
      setOcrPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return draft.ocrFile ? URL.createObjectURL(draft.ocrFile) : null;
      });
      setOcrScanResult(draft.ocrScanResult);
      setXrayScanResult(draft.xrayScanResult);
      setXrayClassifyResult(draft.xrayClassifyResult);
      setEchoClassifyResult(draft.echoClassifyResult);
      setParamValues(draft.paramValues);
      setFindingsText(draft.findingsText);
      setOverallConclusion(draft.overallConclusion);
      setSelectedFiles(draft.selectedFiles);
      setInputModalTab(draft.inputModalTab);
      setIsInputModalOpen(true);
      return;
    }

    setOcrFile(null);
    setOcrPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setOcrScanResult(null);
    setXrayScanResult(null);
    setXrayClassifyResult(null);
    setEchoClassifyResult(null);

    const initialParams: Record<
      string,
      { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
    > = {};
    if (existingId || (!isBloodTestTask(task) && !isXrayTask(task))) {
      const parameters = task.orderItem?.testType?.labResultParameters || [];
      parameters.forEach((p) => {
        const isPositiveNegative = p.dataType === "positive_negative";
        initialParams[p.parameterId] = {
          valueNumeric: undefined,
          valueText: isPositiveNegative ? "Âm tính (-)" : "",
          valueBoolean: undefined,
        };
      });

      if (existingResult?.values && Array.isArray(existingResult.values)) {
        existingResult.values.forEach((v: any) => {
          if (v.parameterId) {
            initialParams[v.parameterId] = {
              valueNumeric:
                v.valueNumeric !== null && v.valueNumeric !== undefined
                  ? Number(v.valueNumeric)
                  : undefined,
              valueText:
                v.valueText ||
                (v.parameter?.dataType === "positive_negative"
                  ? "Âm tính (-)"
                  : ""),
              valueBoolean:
                typeof v.valueBoolean === "boolean"
                  ? v.valueBoolean
                  : undefined,
            };
          }
        });
      }
    }

    setParamValues(initialParams);
    setFindingsText(existingResult?.findings || "");
    setOverallConclusion(
      existingResult?.overallConclusion ||
        (!isXrayTask(task) ? existingResult?.findings || "" : ""),
    );
    setSelectedFiles([]);
    setInputModalTab("entry");
    setIsInputModalOpen(true);

    // Nếu mở chỉnh sửa từ bảng worklist mà task.labResult chưa kèm sẵn values, tải bổ sung để điền sẵn Bước 2
    if (
      existingId &&
      (!existingResult?.values || existingResult.values.length === 0)
    ) {
      labResultService
        .getLabResultByTaskId(task.labTaskId)
        .then((fullResult) => {
          if (!fullResult?.values?.length) return;
          setParamValues((prev) => {
            const next = { ...prev };
            fullResult.values.forEach((v: any) => {
              if (!v.parameterId) return;
              const cur = prev[v.parameterId];
              const hasCur =
                cur &&
                (cur.valueNumeric !== undefined ||
                  typeof cur.valueBoolean === "boolean" ||
                  (cur.valueText && cur.valueText.trim() !== ""));
              if (!hasCur) {
                next[v.parameterId] = {
                  valueNumeric:
                    v.valueNumeric !== null && v.valueNumeric !== undefined
                      ? Number(v.valueNumeric)
                      : undefined,
                  valueText:
                    v.valueText ||
                    (v.parameter?.dataType === "positive_negative"
                      ? "Âm tính (-)"
                      : ""),
                  valueBoolean:
                    typeof v.valueBoolean === "boolean"
                      ? v.valueBoolean
                      : undefined,
                };
              }
            });
            return next;
          });
          if (fullResult.overallConclusion) {
            setOverallConclusion((prev) => prev || fullResult.overallConclusion || "");
          }
        })
        .catch(() => {});
    }
  };

  const handleSelectOcrFile = (
    file: File | null,
    maxBytes = 10 * 1024 * 1024,
    resetParams = true,
  ) => {
    cancelPendingOcr();
    setModalError(null);
    setOcrScanResult(null);
    setXrayScanResult(null);
    setXrayClassifyResult(null);
    setEchoClassifyResult(null);
    const shouldPreserveXrayParams = Boolean(
      editingResultId && selectedTask && isXrayTask(selectedTask),
    );
    if (resetParams && !shouldPreserveXrayParams) setParamValues({});

    if (!file) {
      setOcrFile(null);
      setOcrPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      const msg = "Chỉ chấp nhận ảnh định dạng JPEG, PNG hoặc WebP.";
      showToast(msg, "error");
      return;
    }
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    if (file.size > maxBytes) {
      const msg = `Dung lượng ảnh vượt quá ${maxMb}MB. Vui lòng chọn ảnh nhẹ hơn.`;
      showToast(msg, "error");
      return;
    }

    setOcrFile(file);
    setOcrPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const formatOcrError = (
    err: any,
  ): { message: string; issues?: LabOcrScanIssue[] } => {
    const status: number | undefined = err?.status;
    const rawMsg = String(err?.message || "").trim();
    const data = err?.data || {};
    const code = typeof data.code === "string" ? data.code : undefined;
    const issues: LabOcrScanIssue[] | undefined = Array.isArray(data.issues)
      ? data.issues
      : undefined;

    if (
      status === 404 ||
      /^Cannot\s+(GET|POST|PUT|PATCH|DELETE)\s+\//i.test(rawMsg)
    ) {
      return {
        message:
          "Máy chủ hiện tại chưa bật tính năng quét OCR phiếu xét nghiệm. Vui lòng kiểm tra cấu hình hoặc phiên bản Backend.",
      };
    }
    if (status === 403) {
      return {
        message:
          "Bạn không có quyền quét OCR cho ca này hoặc bệnh nhân chưa hoàn tất thanh toán.",
      };
    }
    if (status === 413) {
      return {
        message:
          "Dung lượng ảnh quá lớn (tối đa 10MB). Vui lòng chọn ảnh nhẹ hơn.",
      };
    }
    if (status === 503) {
      return {
        message:
          "Hệ thống OCR đang bận hoặc xử lý quá lâu. Vui lòng thử lại sau ít giây.",
      };
    }
    if (status && status >= 500) {
      return {
        message:
          "Hệ thống gặp sự cố tạm thời khi quét ảnh phiếu. Vui lòng thử lại sau.",
      };
    }
    if (/failed to fetch|networkerror|load failed/i.test(rawMsg)) {
      return {
        message:
          "Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.",
      };
    }

    const codeFallback: Record<string, string> = {
      NOT_LAB_SHEET:
        "Ảnh tải lên không phải phiếu kết quả xét nghiệm máu hợp lệ. Vui lòng chụp rõ toàn bộ bảng kết quả.",
      LOW_OCR_QUALITY:
        "Ảnh bị mờ hoặc thiếu sáng nên không đọc được chữ. Vui lòng chụp lại rõ nét, thẳng góc.",
      PATIENT_MISMATCH:
        "Thông tin bệnh nhân trên ảnh không khớp với hồ sơ chỉ định hiện tại.",
      DUPLICATE_IMAGE: "Ảnh này đã được sử dụng cho một chỉ định khác.",
      FUTURE_SHEET:
        "Ngày xét nghiệm trên phiếu không hợp lệ (ở tương lai). Vui lòng kiểm tra lại phiếu.",
      NO_USABLE_FIELDS:
        "Không trích xuất được chỉ số hợp lệ nào từ ảnh phiếu. Vui lòng chụp lại rõ hơn.",
      NOT_GREYSCALE:
        "Ảnh là ảnh màu — phim X-quang phải là ảnh xám xuất từ máy/PACS.",
      DOCUMENT_LIKE:
        "Ảnh giống trang tài liệu/báo cáo, không phải phim X-quang ngực.",
      WRONG_BODY_PART:
        "Chữ trên phim cho thấy bộ phận khác, không phải X-quang ngực.",
      WRONG_MODALITY:
        "Ảnh không phải X-quang ngực thẳng (có thể là CT/MRI/siêu âm).",
      LATERAL_VIEW:
        "Phim ở tư thế nghiêng (LAT). Dịch vụ này yêu cầu phim X-quang ngực thẳng (PA/AP).",
      NOT_CHEST_STRUCTURE:
        "Chưa đủ dấu hiệu xác nhận đây là X-quang ngực thẳng PA/AP. Kiểm tra ảnh gốc, vùng ngực và tư thế chụp.",
      STALE_STUDY: "Ngày chụp trên phim trước thời điểm chỉ định (phim cũ).",
      FUTURE_STUDY: "Ngày chụp trên phim ở tương lai. Vui lòng kiểm tra lại.",
      CLASSIFIER_REJECTED:
        "Hệ thống phân loại xác định ảnh này không phải phim X-quang ngực thẳng.",
    };

    const isRawTechnical =
      !rawMsg ||
      /^Lỗi yêu cầu \(\d+\)$/.test(rawMsg) ||
      /^[A-Za-z0-9_/:.\s-]+$/.test(rawMsg);
    const message =
      (code && codeFallback[code]) ||
      (!isRawTechnical
        ? rawMsg
        : "Quét OCR thất bại. Vui lòng kiểm tra lại ảnh phiếu và thử lại.");

    return { message, issues };
  };

  const handleScanBloodOcr = async () => {
    if (!selectedTask || !ocrFile) return;
    cancelPendingOcr();
    const seq = ocrRequestSeqRef.current;
    const controller = new AbortController();
    ocrAbortRef.current = controller;
    const scanningTaskId = selectedTask.labTaskId;

    setIsScanningOcr(true);
    setModalError(null);
    try {
      const res = await labResultService.scanBloodSheetOcr(
        scanningTaskId,
        ocrFile,
        controller.signal,
      );
      // Bỏ qua nếu KTV đã đóng modal, đổi ca bệnh nhân khác hoặc chọn ảnh mới trong lúc OCR đang chạy
      if (ocrRequestSeqRef.current !== seq) return;

      const candidates = res.fields || [];
      const validFields = candidates.filter(isAutoFillableBloodOcrField);
      if (validFields.length === 0) {
        setOcrScanResult(null);
        setParamValues({});
        const hasCandidates = candidates.some(
          (field) =>
            field.valueNumeric !== null &&
            field.valueNumeric !== undefined &&
            field.status !== "rejected",
        );
        const msg = hasCandidates
          ? "Các giá trị OCR chưa đủ tin cậy để tự điền. Vui lòng kiểm tra ảnh và chụp lại rõ hơn."
          : "Không trích xuất được chỉ số hợp lệ nào từ ảnh phiếu. Vui lòng chụp lại rõ nét hơn.";
        showToast(msg, "error");
        return;
      }

      const nextParams: Record<
        string,
        { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
      > = {};
      for (const f of validFields) {
        nextParams[f.parameterId] = { valueNumeric: Number(f.valueNumeric) };
      }
      setOcrScanResult(res);
      setParamValues(nextParams);
      showToast(
        `Quét OCR thành công: trích xuất được ${validFields.length} chỉ số.`,
        "success",
      );
    } catch (err: any) {
      if (ocrRequestSeqRef.current !== seq || err?.name === "AbortError")
        return;
      setOcrScanResult(null);
      setParamValues({});
      const formatted = formatOcrError(err);
      showToast(formatted.message, "error");
    } finally {
      if (ocrRequestSeqRef.current === seq) {
        ocrAbortRef.current = null;
        setIsScanningOcr(false);
      }
    }
  };

  const handleScanXrayImage = async () => {
    if (!selectedTask || !ocrFile) return;
    cancelPendingOcr();
    const seq = ocrRequestSeqRef.current;
    const controller = new AbortController();
    ocrAbortRef.current = controller;
    const scanningTaskId = selectedTask.labTaskId;

    setIsScanningOcr(true);
    setModalError(null);
    setXrayClassifyResult(null);
    setXrayScanResult(null);
    try {
      // 1. Phân loại ảnh trước để luôn nhận diện rõ CHEST_XRAY | ECHOCARDIOGRAM | INVALID + confidence
      let classified: LabImageClassificationResult | null = null;
      try {
        const clsRes = await labResultService.classifyLabImage(
          ocrFile,
          controller.signal,
        );
        if (ocrRequestSeqRef.current !== seq) return;
        const pct = Math.round((Number(clsRes.confidence) || 0) * 100);
        const effectiveCategory: LabImageClassificationResult["category"] =
          (clsRes.category === "CHEST_XRAY" ||
            clsRes.category === "ECHOCARDIOGRAM") &&
          pct < 50
            ? "INVALID"
            : clsRes.category;
        classified = {
          category: effectiveCategory,
          confidence: clsRes.confidence,
        };
        setXrayClassifyResult(classified);

        if (effectiveCategory !== "CHEST_XRAY") {
          const msg = `Ảnh không phù hợp với X-quang ngực thẳng: hệ thống nhận diện là ${effectiveCategory} (${pct}%), cần ảnh CHEST_XRAY.`;
          setXrayScanResult(null);
          setParamValues({});
          setModalError(msg);
          showToast(msg, "error");
          return;
        }
      } catch (clsErr: any) {
        if (ocrRequestSeqRef.current !== seq || clsErr?.name === "AbortError")
          return;
        // Nếu classifier tạm thời 503 thì vẫn tiếp tục kiểm tra bằng /xray-scan
      }

      // 2. Xác thực & lưu phim X-quang lên S3/MinIO để lấy scanId + khung nhập chỉ số
      const res = await labResultService.scanXrayImage(
        scanningTaskId,
        ocrFile,
        controller.signal,
      );
      if (ocrRequestSeqRef.current !== seq) return;

      const modelType = res.validation.modelImageType;
      const effectivePct =
        classified !== null
          ? Math.round((Number(classified.confidence) || 0) * 100)
          : typeof res.validation.modelConfidence === "number"
            ? Math.round(res.validation.modelConfidence * 100)
            : (res.validation.score ?? 0);
      const effectiveType: LabImageClassificationResult["category"] =
        effectivePct < 50
          ? "INVALID"
          : modelType === "ECHOCARDIOGRAM" || modelType === "INVALID"
            ? modelType
            : "CHEST_XRAY";

      setXrayClassifyResult({
        category: effectiveType,
        confidence: effectivePct / 100,
      });

      if (effectiveType !== "CHEST_XRAY") {
        const msg = `Ảnh không phù hợp với X-quang ngực thẳng: hệ thống nhận diện là ${effectiveType} (${effectivePct}%), cần ảnh CHEST_XRAY.`;
        setXrayScanResult(null);
        if (!editingResultId) setParamValues({});
        setModalError(msg);
        showToast(msg, "error");
        return;
      }

      setXrayScanResult(res);
      setParamValues((prev) => {
        const nextParams: Record<
          string,
          { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
        > = { ...prev };
        for (const f of res.form?.fields || []) {
          const existing = prev[f.parameterId];
          const hasExistingValue =
            existing &&
            (existing.valueNumeric !== undefined ||
              typeof existing.valueBoolean === "boolean" ||
              (existing.valueText && existing.valueText.trim() !== ""));
          if (!hasExistingValue) {
            nextParams[f.parameterId] = {
              valueNumeric: undefined,
              valueText: f.dataType === "positive_negative" ? "Âm tính (-)" : "",
              valueBoolean: undefined,
            };
          }
        }
        return nextParams;
      });
      const xrayConfidenceText = `${effectivePct}%`;
      verifiedImageMetaRef.current.set(scanningTaskId, {
        imageType: "CHEST_XRAY",
        confidenceLabel: xrayConfidenceText,
      });
      showToast(
        `Xác thực ảnh X-quang đạt (CHEST_XRAY • ${xrayConfidenceText}).`,
        "success",
      );
    } catch (err: any) {
      if (ocrRequestSeqRef.current !== seq || err?.name === "AbortError")
        return;
      setXrayScanResult(null);
      if (!editingResultId) setParamValues({});
      const formatted = formatOcrError(err);
      setModalError(formatted.message);
      showToast(formatted.message, "error");
    } finally {
      if (ocrRequestSeqRef.current === seq) {
        ocrAbortRef.current = null;
        setIsScanningOcr(false);
      }
    }
  };

  const handleClassifyEchoImage = async () => {
    if (!selectedTask || !ocrFile) return;
    cancelPendingOcr();
    const seq = ocrRequestSeqRef.current;
    const controller = new AbortController();
    ocrAbortRef.current = controller;

    setIsScanningOcr(true);
    setModalError(null);
    try {
      const res = await labResultService.classifyLabImage(
        ocrFile,
        controller.signal,
      );
      if (ocrRequestSeqRef.current !== seq) return;

      const pct = Math.round((Number(res.confidence) || 0) * 100);
      const effectiveCategory: LabImageClassificationResult["category"] =
        (res.category === "CHEST_XRAY" || res.category === "ECHOCARDIOGRAM") &&
        pct < 50
          ? "INVALID"
          : res.category;
      const normalized: LabImageClassificationResult = {
        category: effectiveCategory,
        confidence: res.confidence,
      };
      setEchoClassifyResult(normalized);

      if (effectiveCategory === "ECHOCARDIOGRAM") {
        setModalError(null);
        verifiedImageMetaRef.current.set(selectedTask.labTaskId, {
          imageType: effectiveCategory,
          confidenceLabel: `${pct}%`,
        });
        showToast(
          `Xác thực ảnh siêu âm tim đạt (${effectiveCategory} • ${pct}%).`,
          "success",
        );
        setSelectedFiles((prev) => {
          const exists = prev.some(
            (f) => f.name === ocrFile.name && f.size === ocrFile.size,
          );
          if (exists || prev.length >= MAX_LAB_ATTACHMENTS) return prev;
          return [ocrFile, ...prev];
        });
      } else {
        const msg = `Ảnh không hợp lệ: hệ thống nhận diện là ${effectiveCategory} (${pct}%), vui lòng tải đúng ảnh siêu âm tim (ECHOCARDIOGRAM).`;
        setSelectedFiles((prev) =>
          prev.filter(
            (f) => !(f.name === ocrFile.name && f.size === ocrFile.size),
          ),
        );
        setModalError(msg);
        showToast(msg, "error");
      }
    } catch (err: any) {
      if (ocrRequestSeqRef.current !== seq || err?.name === "AbortError")
        return;
      setEchoClassifyResult(null);
      const formatted = formatOcrError(err);
      setModalError(formatted.message);
      showToast(formatted.message, "error");
    } finally {
      if (ocrRequestSeqRef.current === seq) {
        ocrAbortRef.current = null;
        setIsScanningOcr(false);
      }
    }
  };

  const appendFilesWithLimit = (
    currentFiles: File[],
    incomingList: FileList | File[] | null,
    existingCount = 0,
  ): File[] => {
    if (!incomingList || incomingList.length === 0) return currentFiles;
    const remainingSlots = Math.max(
      0,
      MAX_LAB_ATTACHMENTS - existingCount - currentFiles.length,
    );
    if (remainingSlots === 0) {
      showToast(
        `Tối đa chỉ được đính kèm ${MAX_LAB_ATTACHMENTS} ảnh/tệp cho mỗi kết quả.`,
        "error",
      );
      return currentFiles;
    }
    const incoming = Array.from(incomingList);
    if (incoming.length > remainingSlots) {
      showToast(
        `Chỉ có thể thêm tối đa ${remainingSlots} tệp nữa (tối đa ${MAX_LAB_ATTACHMENTS} tệp).`,
        "info",
      );
      return [...currentFiles, ...incoming.slice(0, remainingSlots)];
    }
    return [...currentFiles, ...incoming];
  };

  // Nạp dữ liệu vào form chỉnh sửa / bổ sung trong Modal Xem kết quả
  const populateEditData = (task: LabTaskItem, result: LabResultDetail) => {
    setEditModalError(null);
    const initialParams: Record<
      string,
      { valueNumeric?: number; valueText?: string; valueBoolean?: boolean }
    > = {};
    const parameters = task.orderItem?.testType?.labResultParameters || [];
    parameters.forEach((p) => {
      const isPositiveNegative = p.dataType === "positive_negative";
      initialParams[p.parameterId] = {
        valueNumeric: undefined,
        valueText: isPositiveNegative ? "Âm tính (-)" : "",
        valueBoolean: undefined,
      };
    });

    if (result.values && result.values.length > 0) {
      result.values.forEach((v: any) => {
        if (v.parameterId) {
          initialParams[v.parameterId] = {
            valueNumeric:
              v.valueNumeric !== null && v.valueNumeric !== undefined
                ? Number(v.valueNumeric)
                : undefined,
            valueText:
              v.valueText ||
              (v.parameter?.dataType === "positive_negative"
                ? "Âm tính (-)"
                : ""),
            valueBoolean:
              typeof v.valueBoolean === "boolean" ? v.valueBoolean : undefined,
          };
        }
      });
    }

    setEditParamValues(initialParams);
    setEditConclusion(result.overallConclusion || "");
  };

  // Mở modal xem kết quả (có thể mở ở chế độ xem hoặc chế độ bổ sung ngay)
  const handleViewResult = async (
    task: LabTaskItem,
    startInEditMode = false,
  ) => {
    setSelectedTask(task);
    setIsLoadingResultDetail(true);
    setIsEditingInViewModal(startInEditMode);
    setEditSelectedFiles([]);
    setViewModalTab("result");
    setIsViewResultModalOpen(true);
    try {
      const rawResult = await labResultService.getLabResultByTaskId(
        task.labTaskId,
      );
      const attachments = await labResultService.getAttachments(
        rawResult.labResultId,
      );
      const result = { ...rawResult, attachments };
      setViewingResult(result);
      populateEditData(task, result);
    } catch (err: any) {
      showToast(
        err?.message || "Không thể tải chi tiết kết quả xét nghiệm",
        "error",
      );
      setIsViewResultModalOpen(false);
    } finally {
      setIsLoadingResultDetail(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!viewingResult?.labResultId) return;
    setDeletingAttachmentId(attachmentId);
    setEditModalError(null);
    try {
      await labResultService.deleteAttachment(attachmentId);
      const refreshed = await labResultService
        .getLabResultById(viewingResult.labResultId)
        .catch(() => null);
      if (refreshed) {
        setViewingResult(refreshed);
        if (selectedTask) populateEditData(selectedTask, refreshed);
      } else {
        setViewingResult((prev) =>
          prev
            ? {
                ...prev,
                attachments: (prev.attachments || []).filter(
                  (a) => a.attachmentId !== attachmentId,
                ),
              }
            : prev,
        );
      }
      showToast("Đã xoá tệp đính kèm.", "success");
      await fetchTasks(true);
    } catch (err: any) {
      const msg = err?.message || "Không thể xoá tệp đính kèm.";
      setEditModalError(msg);
      showToast(msg, "error");
    } finally {
      setDeletingAttachmentId(null);
    }
  };

  // Upload danh sách tệp đính kèm và báo lỗi rõ ràng nếu có tệp thất bại (không nuốt lỗi)
  const uploadLabAttachments = async (
    labResultId: string,
    files: File[],
    isAdditional = false,
    customDescription?: string,
  ) => {
    const failedFiles: string[] = [];
    const uploadedList = await Promise.all(
      files.map(async (file) => {
        const isPdf =
          file.type === "application/pdf" ||
          file.name.toLowerCase().endsWith(".pdf");
        const description =
          customDescription && !isPdf
            ? customDescription
            : isAdditional
              ? isPdf
                ? "Phiếu kết quả PDF bổ sung"
                : "Phiếu in kết quả máy bổ sung"
              : isPdf
                ? "Phiếu kết quả PDF đính kèm"
                : "Hình ảnh xét nghiệm đính kèm";

        try {
          return await labResultService.uploadAttachment(
            labResultId,
            file,
            isPdf ? "pdf" : "image",
            description,
          );
        } catch (err: any) {
          failedFiles.push(`${file.name} (${err?.message || "lỗi tải lên"})`);
          return null;
        }
      }),
    );

    if (failedFiles.length > 0) {
      throw new Error(
        `Không thể tải lên tệp đính kèm: ${failedFiles.join(", ")}. Vui lòng thử lưu lại.`,
      );
    }

    return uploadedList.filter(Boolean);
  };

  // Lưu chỉnh sửa / bổ sung trực tiếp trong Modal Xem kết quả
  const handleSaveEditInViewModal = async () => {
    if (!selectedTask || !viewingResult) return;
    setEditModalError(null);

    const parameters =
      selectedTask.orderItem?.testType?.labResultParameters || [];
    const valuesPayload = parameters.map((p) => {
      const val = editParamValues[p.parameterId];
      const dataType = p.dataType ?? "numeric";
      const isNumeric = dataType === "numeric";
      const isBoolean = dataType === "boolean";
      let valueText = val?.valueText?.trim();
      if (
        !isNumeric &&
        !isBoolean &&
        !valueText &&
        dataType === "positive_negative"
      ) {
        valueText = "Âm tính (-)";
      }
      return {
        parameterId: p.parameterId,
        valueNumeric: isNumeric
          ? val?.valueNumeric !== undefined
            ? Number(val.valueNumeric)
            : undefined
          : undefined,
        valueBoolean: isBoolean
          ? typeof val?.valueBoolean === "boolean"
            ? val.valueBoolean
            : undefined
          : undefined,
        valueText:
          !isNumeric && !isBoolean ? valueText || undefined : undefined,
      };
    });

    if (
      parameters.length > 0 &&
      valuesPayload.every(
        (v) =>
          v.valueNumeric === undefined &&
          v.valueBoolean === undefined &&
          !v.valueText,
      )
    ) {
      const err = "Vui lòng nhập ít nhất một chỉ số đo đạc";
      setEditModalError(err);
      showToast(err, "error");
      return;
    }

    const filteredValues = valuesPayload.filter(
      (v) =>
        v.valueNumeric !== undefined ||
        v.valueBoolean !== undefined ||
        (v.valueText && v.valueText.trim() !== ""),
    );

    if (filteredValues.length === 0 && editSelectedFiles.length === 0) {
      const err =
        "Vui lòng nhập ít nhất một chỉ số hoặc chọn tệp đính kèm bổ sung";
      setEditModalError(err);
      showToast(err, "error");
      return;
    }

    if (!editConclusion.trim()) {
      const err =
        "Vui lòng nhập Kết luận tổng quát / Nhận xét của KTV trước khi lưu.";
      setEditModalError(err);
      showToast(err, "error");
      return;
    }

    setIsSavingEdit(true);
    try {
      const updated: LabResultDetail = await labResultService.updateLabResult(
        viewingResult.labResultId,
        {
          ...(filteredValues.length > 0 ? { values: filteredValues } : {}),
          overallConclusion: editConclusion.trim(),
          resultStatus: "preliminary",
        },
      );

      // Nếu có tệp đính kèm bổ sung được chọn, upload tất cả vào ca kết quả (tối đa 3 tệp)
      if (editSelectedFiles.length > 0 && viewingResult.labResultId) {
        await uploadLabAttachments(
          viewingResult.labResultId,
          editSelectedFiles,
          true,
        );
      }

      // Luôn đồng bộ lại chi tiết kết quả + danh sách attachments (kèm accessUrl) giống handleViewResult
      const [refreshed, freshAttachments] = await Promise.all([
        labResultService
          .getLabResultById(viewingResult.labResultId)
          .catch(() => null),
        labResultService
          .getAttachments(viewingResult.labResultId)
          .catch(() => null),
      ]);
      const baseResult = refreshed ?? updated;
      const mergedResult: LabResultDetail = {
        ...baseResult,
        attachments:
          freshAttachments ??
          baseResult.attachments ??
          viewingResult.attachments ??
          [],
      };
      setViewingResult(mergedResult);
      populateEditData(selectedTask, mergedResult);

      setEditSelectedFiles([]);
      setIsEditingInViewModal(false);
      showToast(
        "Đã cập nhật và bổ sung kết quả xét nghiệm EMR thành công!",
        "success",
      );
      fetchTasks(true);
    } catch (err: any) {
      const errMessage =
        err?.message ||
        "Không thể cập nhật kết quả xét nghiệm. Vui lòng thử lại.";
      setEditModalError(errMessage);
      showToast(errMessage, "error");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Lưu và xác nhận kết quả xét nghiệm lần đầu (khi ca đang in_progress)
  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    setModalError(null);

    const isBloodTest = isBloodTestTask(selectedTask);
    const isXray = isXrayTask(selectedTask);
    const parameters =
      selectedTask.orderItem?.testType?.labResultParameters || [];
    const existingResultId =
      editingResultId ||
      selectedTask.labResult?.labResultId ||
      selectedTask.labResult?.resultId;
    const mustRequireFreshScan = !existingResultId || Boolean(ocrFile);

    if (isBloodTest) {
      const scannedFields = (ocrScanResult?.fields || []).filter(
        (f) =>
          f.valueNumeric !== null &&
          f.valueNumeric !== undefined &&
          f.status !== "rejected",
      );
      if (
        mustRequireFreshScan &&
        (!ocrScanResult?.scanId || scannedFields.length === 0)
      ) {
        const err =
          "Vui lòng tải ảnh phiếu xét nghiệm máu và quét OCR thành công trước khi lưu kết quả.";
        setModalError(err);
        showToast(err, "error");
        return;
      }
    }

    if (isXray) {
      if (mustRequireFreshScan && !xrayScanResult?.scanId) {
        const err =
          "Vui lòng tải ảnh phim X-quang ngực thẳng và xác thực thành công trước khi lưu kết quả.";
        setModalError(err);
        showToast(err, "error");
        return;
      }
      if (!overallConclusion.trim()) {
        const err =
          "Vui lòng nhập Kết luận tổng quát / Nhận xét của KTV trước khi lưu.";
        setModalError(err);
        showToast(err, "error");
        return;
      }
    } else if (!overallConclusion.trim()) {
      const err =
        "Vui lòng nhập Kết luận tổng quát / Nhận xét của KTV trước khi lưu.";
      setModalError(err);
      showToast(err, "error");
      return;
    }

    const xrayParams =
      isXray && xrayScanResult?.form?.fields?.length
        ? xrayScanResult.form.fields
        : parameters;

    const valuesPayload = isBloodTest
      ? (() => {
          const byParamId = new Map<
            string,
            {
              parameterId: string;
              valueNumeric: number;
              valueBoolean: undefined;
              valueText: undefined;
            }
          >();
          // Lấy các giá trị đã có, từ OCR hoặc do KTV chỉnh sửa.
          for (const p of parameters) {
            const v = paramValues[p.parameterId]?.valueNumeric;
            if (v !== undefined && Number.isFinite(Number(v))) {
              byParamId.set(p.parameterId, {
                parameterId: p.parameterId,
                valueNumeric: Number(v),
                valueBoolean: undefined,
                valueText: undefined,
              });
            }
          }
          // Dự phòng trường hợp OCR có field không nằm trong list parameters cache
          for (const f of ocrScanResult?.fields || []) {
            if (byParamId.has(f.parameterId)) continue;
            const v = paramValues[f.parameterId]?.valueNumeric;
            if (v !== undefined && Number.isFinite(Number(v))) {
              byParamId.set(f.parameterId, {
                parameterId: f.parameterId,
                valueNumeric: Number(v),
                valueBoolean: undefined,
                valueText: undefined,
              });
            }
          }
          return Array.from(byParamId.values());
        })()
      : (isXray ? xrayParams : parameters).map((p) => {
          const val = paramValues[p.parameterId];
          const dataType = p.dataType ?? "numeric";
          const isNumeric = dataType === "numeric";
          const isBoolean = dataType === "boolean";
          let valueText = val?.valueText?.trim();
          if (
            !isNumeric &&
            !isBoolean &&
            !valueText &&
            dataType === "positive_negative"
          ) {
            valueText = "Âm tính (-)";
          }
          return {
            parameterId: p.parameterId,
            valueNumeric: isNumeric
              ? val?.valueNumeric !== undefined
                ? Number(val.valueNumeric)
                : undefined
              : undefined,
            valueBoolean: isBoolean
              ? typeof val?.valueBoolean === "boolean"
                ? val.valueBoolean
                : undefined
              : undefined,
            valueText:
              !isNumeric && !isBoolean ? valueText || undefined : undefined,
          };
        });

    if (
      !isXray &&
      parameters.length > 0 &&
      valuesPayload.every(
        (v) =>
          v.valueNumeric === undefined &&
          v.valueBoolean === undefined &&
          !v.valueText,
      )
    ) {
      const err = "Vui lòng nhập ít nhất một chỉ số đo đạc";
      setModalError(err);
      showToast(err, "error");
      return;
    }

    setIsSubmittingResult(true);
    try {
      let result: LabResultDetail;
      const filteredValues = valuesPayload.filter(
        (v) =>
          v.valueNumeric !== undefined ||
          v.valueBoolean !== undefined ||
          (v.valueText && v.valueText.trim() !== ""),
      );
      const ocrScanIdPayload =
        isBloodTest && ocrScanResult?.scanId
          ? { ocrScanId: ocrScanResult.scanId }
          : isXray && xrayScanResult?.scanId
            ? { ocrScanId: xrayScanResult.scanId }
            : {};
      const findingsPayload =
        isXray && findingsText.trim() ? { findings: findingsText.trim() } : {};

      if (existingResultId) {
        result = await labResultService.updateLabResult(existingResultId, {
          ...(filteredValues.length > 0 ? { values: filteredValues } : {}),
          ...findingsPayload,
          overallConclusion: overallConclusion.trim(),
          resultStatus: "preliminary",
          ...ocrScanIdPayload,
        });
      } else {
        try {
          result = await labResultService.submitLabResult(
            selectedTask.labTaskId,
            {
              values: filteredValues,
              ...findingsPayload,
              overallConclusion: overallConclusion.trim(),
              resultStatus: "preliminary",
              ...ocrScanIdPayload,
            },
          );
        } catch (submitErr: any) {
          // Trường hợp kết quả đã tồn tại trên server nhưng worklist trong RAM chưa đồng bộ
          const existing = await labResultService
            .getLabResultByTaskId(selectedTask.labTaskId)
            .catch(() => null);
          if (existing?.labResultId) {
            result = await labResultService.updateLabResult(
              existing.labResultId,
              {
                ...(filteredValues.length > 0
                  ? { values: filteredValues }
                  : {}),
                ...findingsPayload,
                overallConclusion: overallConclusion.trim(),
                resultStatus: "preliminary",
                ...ocrScanIdPayload,
              },
            );
          } else {
            throw submitErr;
          }
        }
      }

      // Nếu có đính kèm file mới, upload lên và (nếu đang sửa bản tạm) dọn ảnh cũ để chỉ giữ ảnh lần cuối
      if (selectedFiles.length > 0 && result.labResultId) {
        const oldImageAttachmentIds = existingResultId
          ? (result.attachments || [])
              .filter(
                (att) =>
                  att.fileType === "image" ||
                  /\.(jpg|jpeg|png|webp|gif|svg)/i.test(att.fileUrl),
              )
              .map((att) => att.attachmentId)
          : [];
        const includesNewImage = selectedFiles.some(
          (file) =>
            file.type.startsWith("image/") ||
            /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(file.name),
        );
        const echoDesc =
          isEchoTask(selectedTask) && echoClassifyResult
            ? `Loại ảnh: ${echoClassifyResult.category} • Độ tin cậy: ${Math.round((Number(echoClassifyResult.confidence) || 0) * 100)}%`
            : undefined;
        const uploaded = await uploadLabAttachments(
          result.labResultId,
          selectedFiles,
          false,
          echoDesc,
        );
        if (
          uploaded.length > 0 &&
          includesNewImage &&
          oldImageAttachmentIds.length > 0
        ) {
          await Promise.all(
            oldImageAttachmentIds.map((attId) =>
              labResultService.deleteAttachment(attId),
            ),
          );
        }
      }

      // Kích hoạt phát hiện bất thường từ backend (không complete / không ký số ở bước Lưu)
      let alertData: any = null;
      if (result.labResultId) {
        alertData = await labResultService
          .detectAlerts(result.labResultId)
          .catch(() => null);
      }

      // Tổng hợp dữ liệu đối soát ngưỡng cho từng chỉ số (lọc đúng theo Tuổi + Giới tính bệnh nhân)
      const currentPatient = selectedTask.orderItem?.order?.encounter?.patient;
      const summaryParams = isBloodTest
        ? parameters.filter(
            (param) =>
              paramValues[param.parameterId]?.valueNumeric !== undefined,
          )
        : parameters;
      const summaryItems: ThresholdAlertSummaryItem[] = summaryParams.map(
        (param) => {
          const val = paramValues[param.parameterId];
          const bands = resolveApplicableThresholdBands(
            param.labParameterThresholds,
            currentPatient,
          );
          const dataType = param.dataType || "numeric";
          const numVal = val?.valueNumeric;
          const textVal =
            val?.valueText ||
            (dataType === "positive_negative" ? "Âm tính (-)" : "");

          const isPositiveNegative = dataType === "positive_negative";
          const isText = dataType === "text";
          const isNumeric = !isPositiveNegative && !isText;

          const isPositive =
            isPositiveNegative &&
            (textVal.toLowerCase().includes("dương tính") ||
              textVal.toLowerCase().includes("positive") ||
              textVal.includes("+"));

          const evalRes = evaluateNumericAgainstBands(numVal, bands);
          const min = evalRes.normalBand?.rangeMin;
          const max = evalRes.normalBand?.rangeMax;

          const matchedServerAlert = alertData?.results?.find(
            (r: any) => r.parameterId === param.parameterId,
          );
          const isServerAbnormal = matchedServerAlert?.isAbnormal === true;
          const serverRisk = matchedServerAlert?.riskLevel as
            | RiskLevelKey
            | undefined;

          const isClientOutOfRange = isNumeric
            ? evalRes.isAbnormal
            : isPositive;
          const isAbnormal = isServerAbnormal || isClientOutOfRange;
          const finalRisk: RiskLevelKey =
            serverRisk ||
            (isNumeric ? evalRes.riskLevel : isPositive ? "high" : "normal");

          let deviationText =
            RISK_LEVEL_META[finalRisk]?.label || "Bình thường";
          if (isPositiveNegative) {
            deviationText = isPositive
              ? "Dương tính (Bất thường)"
              : "Âm tính (Bình thường)";
          } else if (isNumeric && !isServerAbnormal && evalRes.noMatchingBand) {
            deviationText = "Không xác định";
          }

          return {
            parameterId: param.parameterId,
            parameterCode: param.parameterCode,
            parameterName: param.parameterName || param.parameterCode,
            measuredValue: isNumeric
              ? numVal !== undefined
                ? numVal
                : "-"
              : textVal || "-",
            unit: param.unit || "-",
            rangeMin: min,
            rangeMax: max,
            isAbnormal,
            deviationText,
            riskLevel: finalRisk,
          };
        },
      );

      const savedAttachments = result.labResultId
        ? await labResultService
            .getAttachments(result.labResultId)
            .catch(() => result.attachments || [])
        : result.attachments || [];

      const abnormalCount = summaryItems.filter((i) => i.isAbnormal).length;
      const summaryPayload: ThresholdAlertSummary = {
        task: selectedTask,
        labResultId: result.labResultId,
        totalParameters: summaryItems.length,
        abnormalCount,
        items: summaryItems,
        attachments: savedAttachments,
      };

      inputDraftsRef.current.delete(selectedTask.labTaskId);
      // Đồng bộ lại viewingResult để phần xem chi tiết luôn hiển thị Kết luận & chỉ số mới nhất
      const syncedResult: LabResultDetail = {
        ...result,
        overallConclusion: result.overallConclusion ?? overallConclusion.trim(),
        attachments: savedAttachments,
      };
      setViewingResult(syncedResult);
      populateEditData(selectedTask, syncedResult);
      setIsInputModalOpen(false);
      if (summaryPayload.totalParameters > 0 || savedAttachments.length > 0) {
        setAlertSummary(summaryPayload);
        setIsAlertSummaryModalOpen(true);
      }
      const partialBloodResult =
        isBloodTest && filteredValues.length < parameters.length;
      showToast(
        partialBloodResult
          ? `Đã lưu nháp ${filteredValues.length} chỉ số cho ca ${selectedTask.orderItem?.testType?.testName || ""}.`
          : `Đã lưu kết quả tạm cho ca ${selectedTask.orderItem?.testType?.testName || ""}. Bạn có thể chỉnh sửa lại hoặc bấm "Hoàn tất & Ký số" để chốt EMR.`,
        "success",
      );
      window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
      await fetchTasks(true);
    } catch (err: any) {
      const errMessage =
        err?.message || "Không thể lưu kết quả xét nghiệm. Vui lòng thử lại.";
      setModalError(errMessage);
      showToast(errMessage, "error");
    } finally {
      setIsSubmittingResult(false);
    }
  };

  // Bước 2 riêng biệt: Hoàn tất kiểm tra (POST /complete) rồi mở modal Ký số (POST /sign)
  const handleInitiateSign = async (
    task: LabTaskItem,
    existingDetail?: LabResultDetail | null,
  ) => {
    setPreparingSignTaskId(task.labTaskId);
    try {
      const detail =
        existingDetail ||
        (await labResultService.getLabResultByTaskId(task.labTaskId));
      if (!detail?.labResultId) {
        showToast("Chưa có kết quả đã lưu để hoàn tất ký số.", "error");
        return;
      }
      if (detail.signedAt || detail.resultStatus === "final") {
        showToast("Kết quả này đã được ký số chính thức.", "info");
        await fetchTasks(true);
        return;
      }

      const hasAttachment = Boolean(
        detail.attachments && detail.attachments.length > 0,
      );
      try {
        await labResultService.completeLabResult(
          detail.labResultId,
          hasAttachment
            ? {}
            : {
                noImageReason:
                  detail.overallConclusion &&
                  detail.overallConclusion.trim().length >= 10
                    ? detail.overallConclusion.trim().slice(0, 200)
                    : "Hoàn tất nhập chỉ số và kết luận chuyên môn trên hệ thống EMR",
              },
        );
      } catch (completeErr: any) {
        const msg = String(completeErr?.message || "");
        if (
          !msg.includes("báo cáo hình ảnh") &&
          !msg.includes("đã được hoàn tất")
        ) {
          throw completeErr;
        }
      }

      setPendingSign({
        labResultId: detail.labResultId,
        task,
        summary: null,
      });
      setSignPassword("");
      setSignError(null);
    } catch (err: any) {
      const msg =
        err?.message ||
        "Không thể hoàn tất kết quả để ký số. Vui lòng kiểm tra lại.";
      showToast(msg, "error");
    } finally {
      setPreparingSignTaskId(null);
    }
  };

  // Xác nhận ký số kết quả EMR bằng mật khẩu KTV (POST /lab-results/:id/sign)
  const handleConfirmSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSign) return;
    if (!signPassword.trim()) {
      setSignError(
        "Vui lòng nhập mật khẩu tài khoản KTV để ký xác nhận kết quả.",
      );
      return;
    }

    setIsSigningResult(true);
    setSignError(null);
    try {
      await labResultService.signLabResult(
        pendingSign.labResultId,
        signPassword,
      );
      const { summary, task } = pendingSign;
      setPendingSign(null);
      setSignPassword("");
      setIsViewResultModalOpen(false);
      setIsEditingInViewModal(false);
      if (summary && summary.totalParameters > 0) {
        setAlertSummary(summary);
        setIsAlertSummaryModalOpen(true);
      }
      showToast(
        `Đã ký số & chốt kết quả EMR cho ca ${task.orderItem?.testType?.testName || ""}!`,
        "success",
      );
      window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
      await fetchTasks(true);
    } catch (err: any) {
      const msg =
        err?.message ||
        "Ký số thất bại. Vui lòng kiểm tra lại mật khẩu xác nhận.";
      setSignError(msg);
      showToast(msg, "error");
    } finally {
      setIsSigningResult(false);
    }
  };

  // Render bảng danh sách
  const columns: Column<LabTaskItem>[] = [
    {
      header: "Mã Chỉ Định",
      accessorKey: "labTaskId",
      cell: (row) => {
        const orderCode =
          row.orderItem?.order?.orderCode ||
          row.labTaskId.slice(0, 8).toUpperCase();
        const rawDate = row.orderItem?.order?.orderedAt || row.createdAt;
        const dStr = formatLocalDate(rawDate);
        const timeStr = new Date(rawDate).toLocaleTimeString("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
        });
        const isToday = dStr === todayStr;
        const isYesterday = dStr === yesterdayStr;

        return (
          <div className="font-extrabold text-blue-900 whitespace-nowrap space-y-1">
            <div className="text-xs font-mono font-bold tracking-tight text-blue-950">
              {orderCode}
            </div>
            <div>
              {isToday ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Hôm nay, {timeStr}
                </span>
              ) : isYesterday ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  <Clock className="w-2.5 h-2.5 text-amber-600" />
                  Hôm qua, {timeStr}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                  <Calendar className="w-2.5 h-2.5 text-slate-400" />
                  {new Date(rawDate).toLocaleDateString("vi-VN")}, {timeStr}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: "Bệnh Nhân",
      cell: (row) => {
        const p = row.orderItem?.order?.encounter?.patient;
        return (
          <div className="min-w-40 whitespace-nowrap">
            <div className="font-bold text-slate-900 text-xs truncate max-w-[200px]">
              {p?.fullName || "Khách vãng lai"}
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 whitespace-nowrap">
              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[10px] font-bold text-slate-600">
                {p?.patientCode || "BN-N/A"}
              </span>
              <span>•</span>
              <span>
                {p?.gender === "male"
                  ? "Nam"
                  : p?.gender === "female"
                    ? "Nữ"
                    : "Khác"}
              </span>
              {p?.dateOfBirth && (
                <>
                  <span>•</span>
                  <span>
                    {new Date().getFullYear() -
                      new Date(p.dateOfBirth).getFullYear()}{" "}
                    tuổi
                  </span>
                </>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: "Xét Nghiệm Yêu Cầu",
      cell: (row) => {
        const t = row.orderItem?.testType;
        return (
          <div className="min-w-48 max-w-sm">
            <div
              className="font-bold text-slate-800 text-xs leading-tight whitespace-nowrap truncate max-w-[240px]"
              title={t?.testName}
            >
              {t?.testName || "Xét nghiệm"}
            </div>
            <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5 whitespace-nowrap">
              <span className="uppercase px-1.5 py-0.2 bg-blue-50 text-blue-700 font-bold rounded shrink-0">
                {t?.category || "Lab"}
              </span>
              {t?.specimenType && (
                <span
                  className="truncate max-w-[200px]"
                  title={`Mẫu: ${t.specimenType}`}
                >
                  Mẫu: {t.specimenType}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: "Bác Sĩ & Khoa Khám",
      cell: (row) => {
        const doc = row.orderItem?.order?.orderedByUser;
        const dept = row.orderItem?.order?.encounter?.department;
        return (
          <div className="text-xs whitespace-nowrap min-w-40">
            <div className="font-bold text-slate-800 truncate max-w-[180px]">
              {doc?.profile?.fullName || doc?.email || "Bác sĩ phụ trách"}
            </div>
            {dept?.departmentName && (
              <div className="text-[10px] text-slate-500 font-medium flex items-center gap-1 mt-0.5 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></span>
                <span
                  className="truncate max-w-[170px]"
                  title={dept.departmentName}
                >
                  {dept.departmentName}
                </span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      header: "Trạng Thái",
      cell: (row) => <LabTaskStatusBadge status={row.status} task={row} />,
    },
    {
      header: "Thao Tác KTV",
      cell: (row) => {
        const isStarting = startingTaskId === row.labTaskId;

        // 1. Chưa thanh toán -> Khóa
        if (!row.paymentVerified) {
          return (
            <button
              disabled
              className="px-3 py-1.5 font-bold text-xs rounded-xl bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Chờ thu ngân</span>
            </button>
          );
        }

        // 2. Đã thanh toán (ready) & Đang thực hiện (in_progress)
        if (row.status === "ready" || row.status === "in_progress") {
          const isTaskExecutable = isTaskInAssignedRoom(row);
          const alreadyUploadedEcg = hasEcgRecording(row);
          const hasSavedDraftResult = Boolean(
            row.status === "in_progress" &&
            (row.labResult?.labResultId || row.labResult?.resultId),
          );
          const isPreparingSign = preparingSignTaskId === row.labTaskId;

          if (hasSavedDraftResult) {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                {alreadyUploadedEcg && (
                  <button
                    type="button"
                    onClick={() => handleStartOrOpenInput(row)}
                    disabled={isStarting || !isTaskExecutable}
                    className="px-3 py-1.5 font-bold text-xs rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    title="Xem sóng ECG đã tải lên"
                  >
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>Xem sóng ECG</span>
                  </button>
                )}
                {!alreadyUploadedEcg && (
                  <button
                    onClick={() => handleViewResult(row, false)}
                    disabled={!isTaskExecutable || isPreparingSign}
                    title="Xem hoặc chỉnh sửa kết quả tạm trước khi ký số"
                    className="px-3 py-1.5 font-bold text-xs rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Sửa</span>
                  </button>
                )}
                <button
                  onClick={() => handleInitiateSign(row)}
                  disabled={!isTaskExecutable || isPreparingSign}
                  title="Hoàn tất kiểm tra và ký số chốt kết quả EMR (sau khi ký sẽ khóa chỉnh sửa)"
                  className="px-3 py-1.5 font-bold text-xs rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  {isPreparingSign ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Đang kiểm tra...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Hoàn tất</span>
                    </>
                  )}
                </button>
              </div>
            );
          }
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <button
                onClick={() => handleStartOrOpenInput(row)}
                disabled={isStarting || !isTaskExecutable}
                title={
                  !isTaskExecutable
                    ? "Bạn không được phân công phụ trách phòng xét nghiệm này"
                    : alreadyUploadedEcg
                      ? "Xem kết quả ECG đã tải lên & tải lại bản ghi nếu cần"
                      : "Thực hiện xét nghiệm và nhập kết quả"
                }
                className={`px-3 py-1.5 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                  alreadyUploadedEcg
                    ? "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
                    : "px-3.5 bg-blue-600 hover:bg-blue-700 text-white border-none shadow-xs"
                }`}
              >
                {isStarting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Đang mở...</span>
                  </>
                ) : alreadyUploadedEcg ? (
                  <>
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>Xem sóng ECG</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Thực hiện / Nhập kết quả</span>
                  </>
                )}
              </button>
              {alreadyUploadedEcg && isTaskExecutable && (
                <button
                  type="button"
                  onClick={() => handleOpenInputModal(row)}
                  disabled={isStarting}
                  title="Nhập kết luận chuyên môn, hoàn tất & ký số kết quả EMR"
                  className="px-3 py-1.5 font-bold text-xs rounded-xl bg-blue-600 hover:bg-blue-700 text-white border-none shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Hoàn tất KQ</span>
                </button>
              )}
            </div>
          );
        }

        // 4. Đã hoàn tất (completed) -> Chỉ được phép xem (Read-only)
        if (row.status === "completed") {
          const isEcg = isEcgTask(row);
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
              {isEcg ? (
                <button
                  type="button"
                  onClick={() => {
                    setEcgViewTaskId(row.labTaskId);
                    setIsEcgResultModalOpen(true);
                  }}
                  className="px-3 py-1.5 font-bold text-xs rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title="Xem lại sóng ECG và kết quả đã hoàn tất (Chỉ xem)"
                >
                  <Activity className="w-3.5 h-3.5 shrink-0" />
                  <span>Xem sóng ECG</span>
                </button>
              ) : (
                <button
                  onClick={() => handleViewResult(row, false)}
                  className="px-3.5 py-1.5 font-bold text-xs rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>Xem kết quả EMR</span>
                </button>
              )}
            </div>
          );
        }

        // 5. Chờ xử lý sự cố (on_hold) -> Text xám + Xem chi tiết
        if (row.status === "on_hold") {
          return (
            <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
              <span className="text-[11px] text-amber-700 italic font-medium">
                Đang chờ bác sĩ quyết định
              </span>
              <button
                type="button"
                onClick={() => setTimelineDrawerTask(row)}
                className="px-2.5 py-1 text-xs font-bold rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem chi tiết</span>
              </button>
            </div>
          );
        }

        // 6. Đã huỷ (cancelled)
        if (row.status === "cancelled") {
          return (
            <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
              <span className="text-[11px] text-slate-400 italic">Đã huỷ</span>
              <button
                type="button"
                onClick={() => setTimelineDrawerTask(row)}
                className="px-2.5 py-1 text-xs font-medium rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors flex items-center gap-1 cursor-pointer border border-slate-200"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem chi tiết</span>
              </button>
            </div>
          );
        }

        return null;
      },
    },
  ];

  const currentRoomInfo = labRooms.find((r) => r.labRoomId === selectedRoomId);

  return (
    <div className="w-full space-y-6 text-slate-800 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[9999] px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-bold text-white animate-in slide-in-from-bottom-5 ${
            toast.type === "success"
              ? "bg-emerald-600"
              : toast.type === "error"
                ? "bg-rose-600"
                : "bg-blue-600"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Room Selector Card */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-2.5">
        {/* Thanh chọn phòng Lab đang làm việc */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600 shrink-0 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>Phòng Lab đang làm việc:</span>
              </span>

              {isLoadingRooms ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  <span>Đang tải danh mục phòng...</span>
                </div>
              ) : labRooms.length === 0 ? (
                <span className="text-xs text-slate-400 font-medium">
                  Chưa có phòng Lab nào
                </span>
              ) : (
                (() => {
                  if (selectedRoomId === "ALL") {
                    return (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        <Building2 className="w-3 h-3 text-indigo-600" />
                        Toàn viện
                      </span>
                    );
                  }
                  const currentAssignment = myAssignments.find(
                    (a) => a.labRoomId === selectedRoomId,
                  );
                  if (currentAssignment) {
                    return (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Thuộc phòng của bạn
                      </span>
                    );
                  } else if (selectedRoomId && myAssignments.length > 0) {
                    return (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                        <Eye className="w-3 h-3 text-slate-500" />
                        Đang xem phòng khác
                      </span>
                    );
                  }
                  return null;
                })()
              )}
            </div>

            <div className="text-xs text-slate-500 flex items-center gap-1.5 shrink-0">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              <span>Vị trí:</span>
              <span className="font-semibold text-slate-700">
                {selectedRoomId === "ALL"
                  ? "Tất cả các phòng chuyên môn"
                  : currentRoomInfo?.location || "Khu xét nghiệm tập trung"}
              </span>
            </div>
          </div>

          {/* Hàng thẻ chọn phòng & số lượng ca theo ngày */}
          {!isLoadingRooms && labRooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedRoomId("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
                  selectedRoomId === "ALL"
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                <span>Tất cả phòng</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                    selectedRoomId === "ALL"
                      ? "bg-blue-700 text-white"
                      : "bg-white text-slate-800 border border-slate-200"
                  }`}
                >
                  {allTasksForDate.length} ca
                </span>
              </button>

              {labRooms.map((room) => {
                const isSelected = selectedRoomId === room.labRoomId;
                const roomTasks = allTasksForDate.filter(
                  (t) => t.labRoomId === room.labRoomId,
                );
                const pendingCount = roomTasks.filter(
                  (t) => t.status === "ready" || t.status === "in_progress",
                ).length;
                const shortRoomName = room.labRoomName
                  .replace(/\s*\([^)]*\)\s*$/, "")
                  .trim();

                return (
                  <button
                    key={room.labRoomId}
                    type="button"
                    onClick={() => setSelectedRoomId(room.labRoomId)}
                    title={room.labRoomName}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : pendingCount > 0
                          ? "bg-amber-50/70 hover:bg-amber-100/70 text-slate-800 border-amber-200"
                          : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    <span className="whitespace-nowrap">{shortRoomName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                        isSelected
                          ? "bg-blue-700 text-white"
                          : roomTasks.length > 0
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {roomTasks.length} ca
                    </span>
                    {pendingCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                          isSelected
                            ? "bg-amber-400 text-amber-950"
                            : "bg-amber-500 text-white"
                        }`}
                      >
                        {pendingCount} chờ
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* KPI Metric Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 block">
            Tổng số ca
          </span>
          <div className="text-xl font-black text-slate-900 mt-1 flex items-center justify-between">
            <span>{activeDateStats.total}</span>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
            {dateFilterMode === "today"
              ? "Trong ca trực hôm nay"
              : dateFilterMode === "yesterday"
                ? "Hôm qua"
                : dateFilterMode === "7days"
                  ? "7 ngày gần đây"
                  : "Phạm vi ngày đã chọn"}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-amber-800 block">
            Chờ thực hiện
          </span>
          <div className="text-xl font-black text-amber-700 mt-1 flex items-center justify-between">
            <span>{activeDateStats.ready}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <span className="text-[10px] text-amber-600 font-medium block mt-0.5">
            KTV cần bắt đầu xét nghiệm
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-blue-200/80 bg-blue-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-blue-800 block">
            Đang xét nghiệm
          </span>
          <div className="text-xl font-black text-blue-700 mt-1 flex items-center justify-between">
            <span>{activeDateStats.inProgress}</span>
            <FlaskConical className="w-4 h-4 text-blue-500" />
          </div>
          <span className="text-[10px] text-blue-600 font-medium block mt-0.5">
            Đang đo chỉ số & nhập EMR
          </span>
        </div>

        <div className="p-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 shadow-2xs">
          <span className="text-[11px] font-bold text-emerald-800 block">
            Đã có kết quả EMR
          </span>
          <div className="text-xl font-black text-emerald-700 mt-1 flex items-center justify-between">
            <span>{activeDateStats.completed}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <span className="text-[10px] text-emerald-600 font-medium block mt-0.5">
            Đã hoàn tất & lưu hồ sơ
          </span>
        </div>
      </div>

      {/* Status Filter & Search Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <span className="text-xs font-bold text-slate-500 shrink-0 mr-1">
              Trạng thái:
            </span>
            {[
              { key: "ALL", label: "Tất cả ca", icon: null, iconCls: "" },
              { key: "ready", label: "Chờ thực hiện", icon: Clock, iconCls: "text-amber-500" },
              { key: "in_progress", label: "Đang thực hiện", icon: FlaskConical, iconCls: "text-blue-500" },
              { key: "completed", label: "Đã có kết quả EMR", icon: CheckCircle2, iconCls: "text-emerald-500" },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl transition-all shrink-0 border cursor-pointer ${
                    isActive
                      ? "bg-slate-800 text-white border-slate-800 shadow-2xs"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {Icon && (
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-white" : tab.iconCls}`} />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div className="relative w-full lg:w-72 shrink-0">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên BN, mã BN, xét nghiệm..."
              className="w-full pl-9 pr-3.5 py-1.5 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 border-none bg-transparent cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Thông báo nếu hôm nay chưa có ca xét nghiệm */}
      {dateFilterMode === "today" &&
        dateStats.today === 0 &&
        dateStats.all > 0 && (
          <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900 shadow-2xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Hôm nay chưa phát sinh ca xét nghiệm mới nào. Hiện có{" "}
                <strong>{dateStats.all}</strong> ca xét nghiệm từ các ngày trước
                đó cần theo dõi.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDateFilterMode("all")}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs cursor-pointer border-none shadow-2xs shrink-0 transition-all"
            >
              Xem tất cả ({dateStats.all} ca)
            </button>
          </div>
        )}

      {/* Main Worklist Table */}
      {taskError ? (
        <div className="p-10 bg-white rounded-2xl border border-rose-200 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <div className="text-xs font-bold text-rose-700">{taskError}</div>
          <button
            onClick={() => fetchTasks(false)}
            className="mt-2 px-4 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold border-none cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rowClassName={(row) =>
            row.status === "on_hold"
              ? "bg-amber-50/40 border-l-[3px] border-l-amber-500"
              : row.status === "cancelled"
                ? "bg-slate-50/50 opacity-75"
                : ""
          }
          data={filteredTasks}
          pageSize={10}
          hideSearch
        />
      )}

      {/* MODAL 1: NHẬP KẾT QUẢ XÉT NGHIỆM LẦN ĐẦU (CHO CA IN_PROGRESS) */}
      {selectedTask && (
        <Modal
          isOpen={isInputModalOpen}
          onClose={handleCloseInputModal}
          title={`${editingResultId ? "Chỉnh sửa kết quả xét nghiệm" : "Nhập kết quả xét nghiệm"}: ${selectedTask.orderItem?.testType?.testName || "Xét nghiệm"}`}
          subtitle={`Bệnh nhân: ${selectedTask.orderItem?.order?.encounter?.patient?.fullName || "N/A"} (Mã BN: ${
            selectedTask.orderItem?.order?.encounter?.patient?.patientCode ||
            "N/A"
          }) • Bác sĩ: ${selectedTask.orderItem?.order?.orderedByUser?.profile?.fullName || "N/A"}${
            selectedTask.orderItem?.order?.encounter?.department?.departmentName
              ? ` — ${selectedTask.orderItem.order.encounter.department.departmentName}`
              : ""
          }`}
          maxWidth="4xl"
          footer={(() => {
            const onThresholdsTab = inputModalTab === "thresholds";
            const needsFreshScan = !editingResultId || Boolean(ocrFile);
            let submitDisabledReason: string | null = null;
            if (isSubmittingResult) {
              submitDisabledReason = "Đang lưu kết quả EMR...";
            } else if (isScanningOcr) {
              submitDisabledReason = "Đang xử lý ảnh, vui lòng chờ hoàn tất.";
            } else if (isBloodTestTask(selectedTask)) {
              const validOcr = (ocrScanResult?.fields || []).filter(
                (f) =>
                  f.valueNumeric !== null &&
                  f.valueNumeric !== undefined &&
                  f.status !== "rejected",
              );
              if (
                needsFreshScan &&
                (!ocrScanResult?.scanId || validOcr.length === 0)
              ) {
                submitDisabledReason = onThresholdsTab
                  ? "Quay lại Tab 1 để tải ảnh phiếu và quét OCR trước khi lưu."
                  : "Vui lòng tải ảnh phiếu xét nghiệm máu và quét OCR trước khi lưu.";
              }
            } else if (isXrayTask(selectedTask)) {
              if (needsFreshScan && !xrayScanResult?.scanId) {
                submitDisabledReason = onThresholdsTab
                  ? "Quay lại Tab 1 để tải ảnh phim X-quang và xác thực trước khi lưu."
                  : "Vui lòng tải ảnh phim X-quang ngực thẳng và xác thực trước khi lưu.";
              }
            } else if (isEchoTask(selectedTask)) {
              if (
                needsFreshScan &&
                echoClassifyResult?.category !== "ECHOCARDIOGRAM"
              ) {
                submitDisabledReason = onThresholdsTab
                  ? "Quay lại Tab 1 để tải ảnh siêu âm tim và xác thực trước khi lưu."
                  : "Vui lòng tải ảnh siêu âm tim và xác thực đạt (ECHOCARDIOGRAM) trước khi lưu.";
              }
            }

            if (!submitDisabledReason && !overallConclusion.trim()) {
              submitDisabledReason = onThresholdsTab
                ? "Quay lại Tab 1 để nhập Kết luận tổng quát / Nhận xét của KTV trước khi lưu."
                : "Vui lòng nhập Kết luận tổng quát / Nhận xét của KTV trước khi lưu.";
            }

            return (
              <>
                {submitDisabledReason &&
                  !isSubmittingResult &&
                  !isScanningOcr && (
                    <span className="mr-auto text-[11px] text-slate-500 font-medium flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{submitDisabledReason}</span>
                    </span>
                  )}
                {selectedTask && isEcgTask(selectedTask) && (
                  <button
                    type="button"
                    onClick={() => {
                      const taskId = selectedTask.labTaskId;
                      setIsInputModalOpen(false);
                      setEcgViewTaskId(taskId);
                      setIsEcgResultModalOpen(true);
                    }}
                    className="px-4 py-2 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl text-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Quay lại</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSubmitResult}
                  disabled={Boolean(submitDisabledReason)}
                  title={submitDisabledReason ?? undefined}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingResult ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang lưu EMR...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Lưu kết quả</span>
                    </>
                  )}
                </button>
              </>
            );
          })()}
        >
          <div className="space-y-4 text-xs text-slate-800">
            {/* Input parameters */}
            <div className="space-y-4">
              {/* Cảnh báo lỗi trực tiếp trên Modal */}
              {modalError && (
                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 shadow-sm animate-in fade-in">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-extrabold text-rose-900">
                      Không thể xử lý:
                    </div>
                    <div className="text-[11px] mt-0.5 text-rose-700 font-medium">
                      {modalError}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalError(null)}
                    className="text-rose-400 hover:text-rose-600 p-0.5 cursor-pointer border-none bg-transparent"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-blue-950">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Phòng xét nghiệm:{" "}
                    <strong className="text-blue-700">
                      {currentRoomInfo?.labRoomName}
                    </strong>
                  </span>
                  {(() => {
                    const p = selectedTask.orderItem?.order?.encounter?.patient;
                    const age = calculatePatientAge(p?.dateOfBirth);
                    const g = normalizePatientGender(p?.gender);
                    const gLabel =
                      g === "male" ? "Nam" : g === "female" ? "Nữ" : "Chung";
                    return (
                      <span
                        className={`px-2 py-0.5 rounded-md border font-bold ${
                          age === null
                            ? "bg-amber-50 border-amber-200 text-amber-800"
                            : "bg-white border-blue-200 text-blue-800"
                        }`}
                      >
                        Hệ quy chiếu ngưỡng: {gLabel}
                        {age !== null
                          ? ` • ${age} tuổi`
                          : " • ⚠ Thiếu ngày sinh"}
                      </span>
                    );
                  })()}
                </div>
                <span className="text-emerald-700 font-bold">
                  ✓ Đã xác nhận thanh toán
                </span>
              </div>

              {/* Thanh chuyển Tab trong Modal 1: Nhập chỉ số vs Bảng ngưỡng phân độ */}
              {selectedTask.orderItem?.testType?.labResultParameters &&
                selectedTask.orderItem.testType.labResultParameters.length >
                  0 && (
                  <div className="flex items-center gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-xl w-fit">
                    <button
                      type="button"
                      onClick={() => setInputModalTab("entry")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                        inputModalTab === "entry"
                          ? "bg-white text-blue-700 shadow-xs"
                          : "bg-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {isBloodTestTask(selectedTask)
                        ? "1. Quét OCR & Kết quả chỉ số"
                        : isXrayTask(selectedTask)
                          ? "1. Xác thực phim X-quang & Nhập kết quả"
                          : isEchoTask(selectedTask)
                            ? "1. Xác thực ảnh Siêu âm tim & Nhập kết quả"
                            : "1. Nhập chỉ số & Đánh giá tức thời"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputModalTab("thresholds")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                        inputModalTab === "thresholds"
                          ? "bg-white text-blue-700 shadow-xs"
                          : "bg-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      2. Bảng ngưỡng phân độ theo Tuổi & Giới tính
                    </button>
                  </div>
                )}

              {inputModalTab === "thresholds" &&
              selectedTask.orderItem?.testType?.labResultParameters &&
              selectedTask.orderItem.testType.labResultParameters.length > 0 ? (
                <LabThresholdReferenceTable
                  patient={selectedTask.orderItem?.order?.encounter?.patient}
                  rows={selectedTask.orderItem.testType.labResultParameters.map(
                    (param) => ({
                      parameterId: param.parameterId,
                      parameterCode: param.parameterCode,
                      parameterName: param.parameterName || param.parameterCode,
                      unit: param.unit,
                      dataType: param.dataType,
                      thresholds: param.labParameterThresholds,
                      numericValue:
                        paramValues[param.parameterId]?.valueNumeric,
                    }),
                  )}
                />
              ) : (
                <>
                  {isBloodTestTask(selectedTask) ? (
                    (() => {
                      const allPanelParams =
                        selectedTask.orderItem?.testType?.labResultParameters ||
                        [];
                      const paramById = new Map(
                        allPanelParams.map((p) => [p.parameterId, p]),
                      );
                      const savedFields = allPanelParams.flatMap((p) => {
                        const value = paramValues[p.parameterId]?.valueNumeric;
                        if (
                          value === undefined ||
                          !Number.isFinite(Number(value))
                        )
                          return [];
                        return [
                          {
                            parameterId: p.parameterId,
                            parameterCode: p.parameterCode,
                            parameterName: p.parameterName || p.parameterCode,
                            status: "ok" as const,
                            valueNumeric: Number(value),
                            unit: p.unit ?? "",
                            sheetFlag: null,
                            alert: null,
                          },
                        ];
                      });
                      const validOcrFields = ocrScanResult
                        ? ocrScanResult.fields.filter(
                            isAutoFillableBloodOcrField,
                          )
                        : savedFields;
                      const patient =
                        selectedTask.orderItem?.order?.encounter?.patient;
                      const unverifiedOcrFields = (
                        ocrScanResult?.fields || []
                      ).filter(
                        (field) =>
                          field.valueNumeric !== null &&
                          field.valueNumeric !== undefined &&
                          field.status !== "rejected" &&
                          !isAutoFillableBloodOcrField(field),
                      );
                      const scanWarnings = (ocrScanResult?.issues || []).filter(
                        (i) =>
                          i.severity !== "error" &&
                          i.code !== "LOW_CONFIDENCE" &&
                          i.code !== "VALUE_NOT_CONFIRMED_LOCALLY",
                      );
                      if (unverifiedOcrFields.length > 0) {
                        scanWarnings.unshift({
                          severity: "warning",
                          code: "UNVERIFIED_VALUES_EXCLUDED",
                          message: `Không tự điền ${unverifiedOcrFields.length} giá trị (${[...new Set(unverifiedOcrFields.map((field) => field.parameterCode))].join(", ")}) vì confidence dưới ${MIN_OCR_AUTOFILL_CONFIDENCE}% hoặc không xác minh được trên đúng dòng.`,
                        });
                      }

                      return (
                        <div className="space-y-4">
                          {/* Bước 1: Upload ảnh phiếu xét nghiệm máu + Quét OCR */}
                          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-extrabold text-slate-900 text-xs">
                                  Bước 1: Tải ảnh phiếu xét nghiệm máu &amp;
                                  Quét OCR (*)
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Chỉ hiển thị chỉ số OCR đọc được. Có thể lưu
                                  nháp một phần; cần đủ chỉ số của panel để hoàn
                                  tất và ký số. JPEG, PNG, WebP ≤ 10MB.
                                </p>
                              </div>
                              {ocrScanResult && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-blue-200 bg-blue-50 text-blue-800 text-[11px] font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  OCR đọc được {validOcrFields.length} chỉ số
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                              <label className="flex-1 border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-xl p-3.5 transition-all flex items-center gap-3 cursor-pointer">
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={isScanningOcr}
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0] || null;
                                    e.target.value = "";
                                    handleSelectOcrFile(file);
                                  }}
                                />
                                {ocrPreviewUrl ? (
                                  <img
                                    src={ocrPreviewUrl}
                                    alt="Ảnh phiếu xét nghiệm máu"
                                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                    <Upload className="w-5 h-5" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-slate-800 text-xs truncate">
                                    {ocrFile
                                      ? ocrFile.name
                                      : "Nhấp để chọn ảnh phiếu xét nghiệm máu"}
                                  </div>
                                  <div className="text-[11px] text-slate-400 mt-0.5">
                                    {ocrFile
                                      ? `${(ocrFile.size / 1024 / 1024).toFixed(2)} MB • Nhấp để đổi ảnh khác`
                                      : "Chụp rõ nét, thẳng góc, đủ ánh sáng để OCR đọc chính xác"}
                                  </div>
                                </div>
                              </label>

                              <button
                                type="button"
                                onClick={handleScanBloodOcr}
                                disabled={!ocrFile || isScanningOcr}
                                className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                              >
                                {isScanningOcr ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Đang quét OCR...</span>
                                  </>
                                ) : (
                                  <>
                                    <ScanLine className="w-4 h-4" />
                                    <span>
                                      {ocrScanResult
                                        ? "Quét lại OCR"
                                        : "Quét OCR"}
                                    </span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Bước 2 & 3: Hiện kết quả chỉ số + kết luận sau khi quét OCR, hoặc khi đang sửa bản tạm chưa đổi ảnh */}
                          {((ocrScanResult && validOcrFields.length > 0) ||
                            (Boolean(editingResultId) && !ocrFile)) && (
                            <>
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="block font-extrabold text-slate-800 text-xs">
                                    {ocrScanResult
                                      ? "Bước 2: Kết quả chỉ số trích xuất từ OCR (có thể chỉnh sửa trực tiếp):"
                                      : "Bước 2: Chỉ số xét nghiệm đã lưu (có thể chỉnh sửa hoặc tải ảnh mới ở Bước 1 để quét lại OCR):"}
                                  </label>
                                  {ocrScanResult && (
                                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                                        Độ tin cậy OCR:{" "}
                                        {ocrScanResult.document.avgConfidence}%
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-md font-semibold ${
                                          ocrScanResult.patientCheck.status ===
                                          "match"
                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                            : "bg-amber-50 text-amber-700 border border-amber-200"
                                        }`}
                                      >
                                        {ocrScanResult.patientCheck.status ===
                                        "match"
                                          ? "✓ Khớp thông tin bệnh nhân"
                                          : "⚠ KTV tự đối chiếu tên bệnh nhân trên ảnh"}
                                      </span>
                                    </div>
                                  )}
                                </div>

                                {scanWarnings.length > 0 && (
                                  <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-amber-800 space-y-0.5">
                                    {scanWarnings.slice(0, 4).map((w, idx) => (
                                      <div
                                        key={`${w.code}-${idx}`}
                                        className="flex items-start gap-1.5"
                                      >
                                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                        <span>{w.message}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                                      <tr>
                                        <th className="p-2.5">Chỉ số</th>
                                        <th className="p-2.5 w-36">
                                          Giá trị đo
                                        </th>
                                        <th className="p-2.5 w-24">Đơn vị</th>
                                        <th className="p-2.5 w-36">
                                          Khoảng chuẩn
                                        </th>
                                        <th className="p-2.5 w-48">
                                          Đánh giá tức thời
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-medium">
                                      {validOcrFields.map((field) => {
                                        const param = paramById.get(
                                          field.parameterId,
                                        );
                                        const bands =
                                          resolveApplicableThresholdBands(
                                            param?.labParameterThresholds,
                                            patient,
                                          );
                                        const ocrOriginalVal = Number(
                                          field.valueNumeric,
                                        );
                                        const editedVal =
                                          paramValues[field.parameterId]
                                            ?.valueNumeric;
                                        const isEdited =
                                          editedVal !== undefined &&
                                          editedVal !== ocrOriginalVal;
                                        const isCleared =
                                          editedVal === undefined;
                                        const evalRes =
                                          evaluateNumericAgainstBands(
                                            editedVal,
                                            bands,
                                          );
                                        const alert =
                                          !isEdited && !isCleared
                                            ? field.alert
                                            : null;
                                        const isOutOfRange = isCleared
                                          ? false
                                          : alert
                                            ? alert.isAbnormal
                                            : evalRes.isAbnormal;
                                        const currentRisk: RiskLevelKey =
                                          (alert?.riskLevel as RiskLevelKey) ||
                                          evalRes.riskLevel ||
                                          "normal";

                                        const rangeLabel = evalRes.normalBand
                                          ? formatBandRange(evalRes.normalBand)
                                          : field.alert &&
                                              (field.alert.expectedMin !==
                                                null ||
                                                field.alert.expectedMax !==
                                                  null)
                                            ? `${field.alert.expectedMin ?? "—"} – ${field.alert.expectedMax ?? "—"}`
                                            : null;

                                        return (
                                          <tr
                                            key={field.parameterId}
                                            className={
                                              isOutOfRange
                                                ? "bg-rose-50/40"
                                                : ""
                                            }
                                          >
                                            <td className="p-2.5">
                                              <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                                <span>
                                                  {field.parameterName ||
                                                    param?.parameterName ||
                                                    field.parameterCode}
                                                </span>
                                                {field.status ===
                                                  "needs_review" && (
                                                  <span
                                                    title={
                                                      field.issues
                                                        .map(
                                                          (issue) =>
                                                            issue.message,
                                                        )
                                                        .join("\n") ||
                                                      "Giá trị cần được xác minh."
                                                    }
                                                    className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold"
                                                  >
                                                    Cần đối chiếu
                                                  </span>
                                                )}
                                                {isEdited && (
                                                  <span
                                                    title={`Giá trị OCR ban đầu: ${ocrOriginalVal}`}
                                                    className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold"
                                                  >
                                                    Đã sửa (OCR:{" "}
                                                    {ocrOriginalVal})
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[10px] text-slate-400 font-mono">
                                                {field.parameterCode}
                                              </div>
                                            </td>
                                            <td className="p-2.5">
                                              <div className="flex items-center gap-1.5">
                                                <input
                                                  type="number"
                                                  step="any"
                                                  value={
                                                    editedVal !== undefined
                                                      ? editedVal
                                                      : ""
                                                  }
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    const v =
                                                      e.target.value === ""
                                                        ? undefined
                                                        : Number(
                                                            e.target.value,
                                                          );
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [field.parameterId]: {
                                                        ...prev[
                                                          field.parameterId
                                                        ],
                                                        valueNumeric: v,
                                                      },
                                                    }));
                                                  }}
                                                  placeholder="Nhập số..."
                                                  className={`w-full px-2.5 py-1 text-xs font-mono font-bold rounded-lg border outline-none focus:border-blue-600 ${
                                                    isCleared
                                                      ? "border-amber-400 bg-amber-50/40 text-slate-900"
                                                      : isOutOfRange
                                                        ? "border-rose-300 bg-rose-50 text-rose-700"
                                                        : isEdited
                                                          ? "border-blue-400 bg-blue-50/30 text-slate-900"
                                                          : "border-slate-300 bg-white text-slate-900"
                                                  }`}
                                                />
                                                {field.sheetFlag &&
                                                  !isEdited &&
                                                  !isCleared && (
                                                    <span
                                                      title="Cờ H/L in trên phiếu giấy gốc"
                                                      className="px-1 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-extrabold shrink-0"
                                                    >
                                                      {field.sheetFlag}
                                                    </span>
                                                  )}
                                              </div>
                                            </td>
                                            <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                                              {field.unit || param?.unit || "-"}
                                            </td>
                                            <td className="p-2.5 text-slate-700 font-mono font-semibold text-[11px]">
                                              {rangeLabel ? (
                                                <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                  {rangeLabel}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400 italic font-sans font-normal">
                                                  Chưa có thông tin
                                                </span>
                                              )}
                                            </td>
                                            <td className="p-2.5">
                                              {isCleared ? (
                                                <span className="text-[11px] text-amber-700 italic font-semibold">
                                                  Cần nhập số
                                                </span>
                                              ) : !alert?.isAbnormal &&
                                                bands.length === 0 ? (
                                                editedVal !== undefined ? (
                                                  renderUnknownThresholdBadge()
                                                ) : (
                                                  <span className="text-[11px] text-slate-400 italic">
                                                    Chưa có thông tin
                                                  </span>
                                                )
                                              ) : !alert?.isAbnormal &&
                                                evalRes.noMatchingBand ? (
                                                renderUnknownThresholdBadge()
                                              ) : (
                                                <span
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                    RISK_LEVEL_META[currentRisk]
                                                      ?.badgeCls ||
                                                    RISK_LEVEL_META.normal
                                                      .badgeCls
                                                  }`}
                                                >
                                                  {currentRisk === "normal" ? (
                                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                  ) : currentRisk ===
                                                    "critical" ? (
                                                    <ShieldAlert className="w-3 h-3 shrink-0" />
                                                  ) : (
                                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                                  )}
                                                  <span>
                                                    {RISK_LEVEL_META[
                                                      currentRisk
                                                    ]?.label || "Bình thường"}
                                                  </span>
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              {/* Bước 3: Kết luận tổng quát & Lưu */}
                              <div className="space-y-1.5">
                                <label className="block font-extrabold text-slate-800 text-xs">
                                  Bước 3: Kết luận tổng quát / Nhận xét của KTV{" "}
                                  <span className="text-rose-500">(*)</span>:
                                </label>
                                <textarea
                                  rows={3}
                                  required
                                  maxLength={255}
                                  value={overallConclusion}
                                  onChange={(e) => {
                                    setModalError(null);
                                    setOverallConclusion(e.target.value);
                                  }}
                                  placeholder="Nhập kết luận tổng quát hoặc nhận xét chuyên môn của kỹ thuật viên (bắt buộc)..."
                                  className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
                                />
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()
                  ) : isXrayTask(selectedTask) ? (
                    (() => {
                      const paramById = new Map(
                        (
                          selectedTask.orderItem?.testType
                            ?.labResultParameters || []
                        ).map((p) => [p.parameterId, p]),
                      );
                      const patient =
                        selectedTask.orderItem?.order?.encounter?.patient;
                      const xrayFields = xrayScanResult?.form?.fields?.length
                        ? xrayScanResult.form.fields
                        : (
                            selectedTask.orderItem?.testType
                              ?.labResultParameters || []
                          ).map((p) => ({
                            parameterId: p.parameterId,
                            parameterCode: p.parameterCode,
                            parameterName: p.parameterName || p.parameterCode,
                            dataType: p.dataType || "numeric",
                            unit: p.unit || null,
                            displayOrder: 0,
                          }));
                      const rawConfidencePct =
                        xrayClassifyResult !== null
                          ? Math.round(
                              (Number(xrayClassifyResult.confidence) || 0) *
                                100,
                            )
                          : typeof xrayScanResult?.validation
                                .modelConfidence === "number"
                            ? Math.round(
                                xrayScanResult.validation.modelConfidence * 100,
                              )
                            : (xrayScanResult?.validation.score ?? 0);
                      const rawImageType =
                        xrayClassifyResult?.category ??
                        xrayScanResult?.validation.modelImageType ??
                        "CHEST_XRAY";
                      const xrayImageType =
                        (rawImageType === "CHEST_XRAY" ||
                          rawImageType === "ECHOCARDIOGRAM") &&
                        rawConfidencePct < 50
                          ? "INVALID"
                          : rawImageType;
                      const confidenceLabel = `${rawConfidencePct}%`;
                      const hasXrayOutput = Boolean(
                        xrayScanResult || xrayClassifyResult,
                      );
                      const isValidXray =
                        xrayImageType === "CHEST_XRAY" &&
                        Boolean(xrayScanResult);
                      const isXrayPending =
                        isScanningOcr &&
                        xrayClassifyResult?.category === "CHEST_XRAY" &&
                        !xrayScanResult;
                      const xrayPreviewSrc =
                        xrayScanResult?.image.url || ocrPreviewUrl;

                      return (
                        <div className="space-y-4">
                          {/* Bước 1: Upload + Xác thực ảnh X-quang ngực thẳng */}
                          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-extrabold text-slate-900 text-xs">
                                  Bước 1: Tải ảnh phim X-quang ngực thẳng &amp;
                                  Xác thực (*)
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Hệ thống phân loại ảnh X-quang ngực thẳng
                                  (CHEST_XRAY). Định dạng JPEG, PNG, WebP ≤
                                  20MB.
                                </p>
                              </div>
                              {hasXrayOutput && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                                    isValidXray
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                      : isXrayPending
                                        ? "bg-blue-50 border-blue-200 text-blue-700"
                                        : "bg-rose-50 border-rose-200 text-rose-700"
                                  }`}
                                >
                                  {isValidXray ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : isXrayPending ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  )}
                                  {isXrayPending
                                    ? `Đang xác thực ${xrayImageType} • ${confidenceLabel}`
                                    : `${xrayImageType} • ${confidenceLabel}`}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                              <label className="flex-1 border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-xl p-3.5 transition-all flex items-center gap-3 cursor-pointer">
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  disabled={isScanningOcr}
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0] || null;
                                    e.target.value = "";
                                    handleSelectOcrFile(file, 20 * 1024 * 1024);
                                  }}
                                />
                                {ocrPreviewUrl ? (
                                  <img
                                    src={ocrPreviewUrl}
                                    alt="Ảnh phim X-quang ngực"
                                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 bg-slate-950 shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                    <Upload className="w-5 h-5" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-slate-800 text-xs truncate">
                                    {ocrFile
                                      ? ocrFile.name
                                      : "Nhấp để chọn ảnh phim X-quang ngực thẳng"}
                                  </div>
                                  <div className="text-[11px] text-slate-400 mt-0.5">
                                    {ocrFile
                                      ? `${(ocrFile.size / 1024 / 1024).toFixed(2)} MB • Nhấp để đổi ảnh khác`
                                      : "Ảnh xuất từ máy X-quang / PACS (PA/AP), không chụp màn hình"}
                                  </div>
                                </div>
                              </label>

                              <div className="flex items-center gap-2 shrink-0">
                                {ocrFile && (
                                  <label
                                    className={`px-3.5 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs border border-slate-300 shadow-2xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                      isScanningOcr
                                        ? "opacity-50 pointer-events-none"
                                        : "cursor-pointer"
                                    }`}
                                    title="Chọn ảnh phim X-quang khác"
                                  >
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      disabled={isScanningOcr}
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0] || null;
                                        e.target.value = "";
                                        handleSelectOcrFile(
                                          file,
                                          20 * 1024 * 1024,
                                        );
                                      }}
                                    />
                                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                                    <span>Đổi ảnh</span>
                                  </label>
                                )}

                                {editingResultId && ocrFile && (
                                  <button
                                    type="button"
                                    disabled={isScanningOcr}
                                    onClick={() =>
                                      handleSelectOcrFile(
                                        null,
                                        20 * 1024 * 1024,
                                        false,
                                      )
                                    }
                                    className="px-3 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs border border-slate-200 transition-colors flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                    title="Hủy ảnh mới chọn và giữ lại ảnh X-quang đã lưu trước đó"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Bỏ ảnh</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={handleScanXrayImage}
                                  disabled={!ocrFile || isScanningOcr}
                                  className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                >
                                  {isScanningOcr ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      <span>Đang xác thực...</span>
                                    </>
                                  ) : (
                                    <>
                                      <ScanLine className="w-4 h-4" />
                                      <span>
                                        {hasXrayOutput
                                          ? "Xác thực lại"
                                          : "Xác thực X-quang"}
                                      </span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Kết quả phân loại Bước 1 (chỉ hiện image_type & confidence; nếu sai loại vẫn hiện output nhưng không mở Bước 2 & 3) */}
                          {hasXrayOutput && (
                            <div className="p-3.5 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row gap-4">
                              {xrayPreviewSrc && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewModalUrl(xrayPreviewSrc)
                                  }
                                  className="relative group w-full sm:w-44 h-44 rounded-xl overflow-hidden bg-slate-950 border border-slate-200 shrink-0 cursor-pointer p-0"
                                  title="Bấm để xem ảnh cỡ lớn"
                                >
                                  <img
                                    src={xrayPreviewSrc}
                                    alt="Ảnh đã xác thực"
                                    className="w-full h-full object-contain"
                                  />
                                  <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold flex items-center gap-1">
                                    <Eye className="w-3 h-3" /> Phóng to
                                  </span>
                                </button>
                              )}

                              <div className="flex-1 flex flex-col justify-center gap-2 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span
                                    className={`px-2.5 py-1 rounded-lg border font-bold ${
                                      isValidXray
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                        : isXrayPending
                                          ? "bg-blue-50 border-blue-200 text-blue-700"
                                          : "bg-rose-50 border-rose-200 text-rose-700"
                                    }`}
                                  >
                                    {isXrayPending
                                      ? `Đang xác thực: ${xrayImageType}`
                                      : `Loại ảnh: ${xrayImageType}`}
                                  </span>
                                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-bold">
                                    Độ tin cậy: {confidenceLabel}
                                  </span>
                                </div>
                                {!isValidXray && !isXrayPending && (
                                  <p className="text-[11px] font-semibold text-rose-600">
                                    Ảnh không phù hợp với X-quang ngực thẳng
                                    (cần CHEST_XRAY) — không thể lưu kết quả.
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Bước 2 & 3: Chỉ hiện khi xác thực đạt CHEST_XRAY, hoặc khi đang sửa bản tạm chưa đổi ảnh */}
                          {(isValidXray ||
                            (Boolean(editingResultId) && !ocrFile)) && (
                            <>
                              {/* Bước 2: Khung nhập tham số X-quang (CTR, ...) */}
                              {xrayFields.length > 0 && (
                                <div className="space-y-2">
                                  <label className="block font-extrabold text-slate-800 text-xs">
                                    Bước 2: Nhập chỉ số đo trên phim X-quang:
                                  </label>
                                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                    <table className="w-full text-left text-xs">
                                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                                        <tr>
                                          <th className="p-2.5">Chỉ số</th>
                                          <th className="p-2.5 w-36">
                                            Giá trị đo
                                          </th>
                                          <th className="p-2.5 w-24">Đơn vị</th>
                                          <th className="p-2.5 w-36">
                                            Khoảng chuẩn
                                          </th>
                                          <th className="p-2.5 w-48">
                                            Đánh giá tức thời
                                          </th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100 font-medium">
                                        {xrayFields.map((field) => {
                                          const param = paramById.get(
                                            field.parameterId,
                                          );
                                          const val =
                                            paramValues[field.parameterId];
                                          const bands =
                                            resolveApplicableThresholdBands(
                                              param?.labParameterThresholds,
                                              patient,
                                            );
                                          const dataType =
                                            field.dataType ||
                                            param?.dataType ||
                                            "numeric";
                                          const isBoolean =
                                            dataType === "boolean";
                                          const isText =
                                            dataType === "text" ||
                                            dataType === "enum";
                                          const isNumeric =
                                            !isBoolean && !isText;
                                          const numVal = val?.valueNumeric;
                                          const evalRes =
                                            evaluateNumericAgainstBands(
                                              numVal,
                                              bands,
                                            );
                                          const isOutOfRange = isNumeric
                                            ? evalRes.isAbnormal
                                            : isBoolean
                                              ? val?.valueBoolean === true
                                              : false;
                                          const currentRisk: RiskLevelKey =
                                            isNumeric
                                              ? evalRes.riskLevel
                                              : isBoolean &&
                                                  val?.valueBoolean === true
                                                ? "high"
                                                : "normal";

                                          return (
                                            <tr
                                              key={field.parameterId}
                                              className={
                                                isOutOfRange
                                                  ? "bg-rose-50/40"
                                                  : ""
                                              }
                                            >
                                              <td className="p-2.5">
                                                <div className="font-bold text-slate-900">
                                                  {field.parameterName}
                                                </div>
                                                <div className="text-[10px] text-slate-400 font-mono">
                                                  {field.parameterCode}
                                                </div>
                                              </td>
                                              <td className="p-2.5">
                                                {isBoolean ? (
                                                  <select
                                                    value={
                                                      val?.valueBoolean ===
                                                      undefined
                                                        ? ""
                                                        : String(
                                                            val.valueBoolean,
                                                          )
                                                    }
                                                    onChange={(e) => {
                                                      setModalError(null);
                                                      const rawVal =
                                                        e.target.value;
                                                      setParamValues(
                                                        (prev) => ({
                                                          ...prev,
                                                          [field.parameterId]: {
                                                            ...prev[
                                                              field.parameterId
                                                            ],
                                                            valueBoolean:
                                                              rawVal === ""
                                                                ? undefined
                                                                : rawVal ===
                                                                  "true",
                                                          },
                                                        }),
                                                      );
                                                    }}
                                                    className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-blue-600 cursor-pointer"
                                                  >
                                                    <option value="">
                                                      — Chọn —
                                                    </option>
                                                    <option value="false">
                                                      Không
                                                    </option>
                                                    <option value="true">
                                                      Có
                                                    </option>
                                                  </select>
                                                ) : isText ? (
                                                  <input
                                                    type="text"
                                                    value={val?.valueText ?? ""}
                                                    onChange={(e) => {
                                                      setModalError(null);
                                                      setParamValues(
                                                        (prev) => ({
                                                          ...prev,
                                                          [field.parameterId]: {
                                                            ...prev[
                                                              field.parameterId
                                                            ],
                                                            valueText:
                                                              e.target.value,
                                                          },
                                                        }),
                                                      );
                                                    }}
                                                    placeholder="Nhập kết quả..."
                                                    className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-blue-600"
                                                  />
                                                ) : (
                                                  <input
                                                    type="number"
                                                    step="any"
                                                    value={
                                                      val?.valueNumeric !==
                                                      undefined
                                                        ? val.valueNumeric
                                                        : ""
                                                    }
                                                    onChange={(e) => {
                                                      setModalError(null);
                                                      const v =
                                                        e.target.value === ""
                                                          ? undefined
                                                          : Number(
                                                              e.target.value,
                                                            );
                                                      setParamValues(
                                                        (prev) => ({
                                                          ...prev,
                                                          [field.parameterId]: {
                                                            ...prev[
                                                              field.parameterId
                                                            ],
                                                            valueNumeric: v,
                                                          },
                                                        }),
                                                      );
                                                    }}
                                                    placeholder="Nhập số..."
                                                    className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-blue-600 ${
                                                      isOutOfRange
                                                        ? "border-rose-400 bg-rose-50 text-rose-700"
                                                        : "border-slate-300 bg-white text-slate-900"
                                                    }`}
                                                  />
                                                )}
                                              </td>
                                              <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                                                {field.unit ||
                                                  param?.unit ||
                                                  "-"}
                                              </td>
                                              <td className="p-2.5 text-slate-700 font-mono font-semibold text-[11px]">
                                                {isNumeric &&
                                                evalRes.normalBand ? (
                                                  <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                    {formatBandRange(
                                                      evalRes.normalBand,
                                                    )}
                                                  </span>
                                                ) : (
                                                  <span className="text-slate-400 italic font-sans font-normal">
                                                    Chưa có thông tin
                                                  </span>
                                                )}
                                              </td>
                                              <td className="p-2.5">
                                                {isNumeric ? (
                                                  bands.length === 0 ? (
                                                    numVal !== undefined ? (
                                                      renderUnknownThresholdBadge()
                                                    ) : (
                                                      <span className="text-[11px] text-slate-400 italic">
                                                        Chưa có thông tin
                                                      </span>
                                                    )
                                                  ) : numVal === undefined ? (
                                                    <span className="text-[11px] text-slate-400 italic">
                                                      Chưa nhập số
                                                    </span>
                                                  ) : evalRes.noMatchingBand ? (
                                                    renderUnknownThresholdBadge()
                                                  ) : (
                                                    <span
                                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                        RISK_LEVEL_META[
                                                          currentRisk
                                                        ]?.badgeCls ||
                                                        RISK_LEVEL_META.normal
                                                          .badgeCls
                                                      }`}
                                                    >
                                                      {currentRisk ===
                                                      "normal" ? (
                                                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                      ) : currentRisk ===
                                                        "critical" ? (
                                                        <ShieldAlert className="w-3 h-3 shrink-0" />
                                                      ) : (
                                                        <AlertTriangle className="w-3 h-3 shrink-0" />
                                                      )}
                                                      <span>
                                                        {RISK_LEVEL_META[
                                                          currentRisk
                                                        ]?.label ||
                                                          "Bình thường"}
                                                      </span>
                                                    </span>
                                                  )
                                                ) : (
                                                  <span className="text-[10px] text-slate-400">
                                                    Định tính
                                                  </span>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              )}

                              {/* Bước 3: Mô tả hình ảnh & Kết luận tổng quát (Bắt buộc ít nhất 1 trong 2) */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                  <label className="block font-extrabold text-slate-800 text-xs">
                                    Bước 3a: Mô tả hình ảnh phim (Findings) (*):
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={findingsText}
                                    onChange={(e) => {
                                      setModalError(null);
                                      setFindingsText(e.target.value);
                                    }}
                                    placeholder="Mô tả bóng tim, cung động mạch chủ, 2 phế trường, góc sườn hoành..."
                                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <label className="block font-extrabold text-slate-800 text-xs">
                                    Bước 3b: Kết luận tổng quát (Conclusion)
                                    (*):
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={overallConclusion}
                                    onChange={(e) => {
                                      setModalError(null);
                                      setOverallConclusion(e.target.value);
                                    }}
                                    placeholder="Kết luận X-quang ngực thẳng của KTV/Bác sĩ CĐHA..."
                                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
                                  />
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      {/* Bước 1 riêng cho Siêu âm tim (ECHOCARDIOGRAM): phân loại ảnh -> hiển thị image_type & confidence */}
                      {isEchoTask(selectedTask) &&
                        (() => {
                          const echoPct = echoClassifyResult
                            ? Math.round(
                                (Number(echoClassifyResult.confidence) || 0) *
                                  100,
                              )
                            : 0;
                          const echoType = echoClassifyResult?.category ?? null;
                          const isValidEcho = echoType === "ECHOCARDIOGRAM";
                          return (
                            <div className="space-y-3">
                              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <div className="font-extrabold text-slate-900 text-xs">
                                      Bước 1: Tải ảnh siêu âm tim &amp; Xác thực
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                      Hệ thống phân loại ảnh siêu âm tim
                                      (ECHOCARDIOGRAM). Định dạng JPEG, PNG,
                                      WebP ≤ 20MB.
                                    </p>
                                  </div>
                                  {echoClassifyResult && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                                        isValidEcho
                                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                          : "bg-rose-50 border-rose-200 text-rose-700"
                                      }`}
                                    >
                                      {isValidEcho ? (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      ) : (
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                      )}
                                      {echoType} • {echoPct}%
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                                  <label className="flex-1 border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-xl p-3.5 transition-all flex items-center gap-3 cursor-pointer">
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      disabled={isScanningOcr}
                                      className="hidden"
                                      onChange={(e) => {
                                        const file =
                                          e.target.files?.[0] || null;
                                        e.target.value = "";
                                        handleSelectOcrFile(
                                          file,
                                          20 * 1024 * 1024,
                                          false,
                                        );
                                      }}
                                    />
                                    {ocrPreviewUrl ? (
                                      <img
                                        src={ocrPreviewUrl}
                                        alt="Ảnh siêu âm tim"
                                        className="w-14 h-14 rounded-lg object-cover border border-slate-200 bg-slate-950 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                                        <Upload className="w-5 h-5" />
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="font-bold text-slate-800 text-xs truncate">
                                        {ocrFile
                                          ? ocrFile.name
                                          : "Nhấp để chọn ảnh siêu âm tim"}
                                      </div>
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {ocrFile
                                          ? `${(ocrFile.size / 1024 / 1024).toFixed(2)} MB • Nhấp để đổi ảnh khác`
                                          : "Ảnh xuất từ máy siêu âm tim (B-mode, M-mode, Doppler)"}
                                      </div>
                                    </div>
                                  </label>

                                  <button
                                    type="button"
                                    onClick={handleClassifyEchoImage}
                                    disabled={!ocrFile || isScanningOcr}
                                    className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                                  >
                                    {isScanningOcr ? (
                                      <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Đang xác thực...</span>
                                      </>
                                    ) : (
                                      <>
                                        <ScanLine className="w-4 h-4" />
                                        <span>
                                          {echoClassifyResult
                                            ? "Xác thực lại"
                                            : "Xác thực Siêu âm"}
                                        </span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>

                              {echoClassifyResult && (
                                <div className="p-3.5 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row gap-4">
                                  {ocrPreviewUrl && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPreviewModalUrl(ocrPreviewUrl)
                                      }
                                      className="relative group w-full sm:w-44 h-44 rounded-xl overflow-hidden bg-slate-950 border border-slate-200 shrink-0 cursor-pointer p-0"
                                      title="Bấm để xem ảnh cỡ lớn"
                                    >
                                      <img
                                        src={ocrPreviewUrl}
                                        alt="Ảnh siêu âm tim đã xác thực"
                                        className="w-full h-full object-contain"
                                      />
                                      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold flex items-center gap-1">
                                        <Eye className="w-3 h-3" /> Phóng to
                                      </span>
                                    </button>
                                  )}

                                  <div className="flex-1 flex flex-col justify-center gap-2 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <span
                                        className={`px-2.5 py-1 rounded-lg border font-bold ${
                                          isValidEcho
                                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                            : "bg-rose-50 border-rose-200 text-rose-700"
                                        }`}
                                      >
                                        Loại ảnh: {echoType}
                                      </span>
                                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-bold">
                                        Độ tin cậy: {echoPct}%
                                      </span>
                                    </div>
                                    {!isValidEcho && (
                                      <p className="text-[11px] font-semibold text-rose-600">
                                        Ảnh không hợp lệ — vui lòng tải đúng ảnh
                                        siêu âm tim (ECHOCARDIOGRAM).
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                      {/* Form các tham số đo đạc kỹ thuật & Kết luận (Với Siêu âm tim: hiện sau khi xác thực đạt ECHOCARDIOGRAM, hoặc khi đang sửa bản tạm chưa đổi ảnh) */}
                      {(!isEchoTask(selectedTask) ||
                        echoClassifyResult?.category === "ECHOCARDIOGRAM" ||
                        (Boolean(editingResultId) && !ocrFile)) && (
                        <>
                          <div className="space-y-3">
                            <label className="block font-extrabold text-slate-800 text-xs">
                              Danh mục chỉ số đo đạc kỹ thuật (*):
                            </label>

                            {selectedTask.orderItem?.testType
                              ?.labResultParameters &&
                            selectedTask.orderItem.testType.labResultParameters
                              .length > 0 ? (
                              <div className="border border-slate-200 rounded-xl overflow-hidden">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                                    <tr>
                                      <th className="p-2.5">Chỉ số</th>
                                      <th className="p-2.5 w-36">Giá trị đo</th>
                                      <th className="p-2.5 w-20">Đơn vị</th>
                                      <th className="p-2.5 w-36">
                                        Khoảng chuẩn
                                      </th>
                                      <th className="p-2.5 w-48">
                                        Đánh giá tức thời
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 font-medium">
                                    {selectedTask.orderItem.testType.labResultParameters.map(
                                      (param) => {
                                        const val =
                                          paramValues[param.parameterId];
                                        const patient =
                                          selectedTask.orderItem?.order
                                            ?.encounter?.patient;
                                        const bands =
                                          resolveApplicableThresholdBands(
                                            param.labParameterThresholds,
                                            patient,
                                          );
                                        const dataType =
                                          param.dataType || "numeric";

                                        const numVal = val?.valueNumeric;
                                        const textVal =
                                          val?.valueText ??
                                          (dataType === "positive_negative"
                                            ? "Âm tính (-)"
                                            : "");
                                        const boolVal = val?.valueBoolean;

                                        const isPositiveNegative =
                                          dataType === "positive_negative";
                                        const isEnum = dataType === "enum";
                                        const isBoolean =
                                          dataType === "boolean";
                                        const isText = dataType === "text";
                                        const isNumeric =
                                          !isPositiveNegative &&
                                          !isEnum &&
                                          !isBoolean &&
                                          !isText;
                                        const enumOptions = isEnum
                                          ? normalizeAllowedOptions(
                                              param.allowedValues,
                                            )
                                          : [];

                                        const isPositive =
                                          isPositiveNegative &&
                                          (textVal
                                            .toLowerCase()
                                            .includes("dương tính") ||
                                            textVal
                                              .toLowerCase()
                                              .includes("positive") ||
                                            textVal.includes("+"));

                                        const evalRes =
                                          evaluateNumericAgainstBands(
                                            numVal,
                                            bands,
                                          );
                                        const isOutOfRange = isNumeric
                                          ? evalRes.isAbnormal
                                          : isBoolean
                                            ? boolVal === true
                                            : isPositive;
                                        const currentRisk: RiskLevelKey =
                                          isNumeric
                                            ? evalRes.riskLevel
                                            : isBoolean
                                              ? boolVal === true
                                                ? "high"
                                                : "normal"
                                              : isPositive
                                                ? "high"
                                                : "normal";

                                        return (
                                          <tr
                                            key={param.parameterId}
                                            className={
                                              isOutOfRange
                                                ? "bg-rose-50/40"
                                                : ""
                                            }
                                          >
                                            <td className="p-2.5">
                                              <div className="font-bold text-slate-900">
                                                {param.parameterName ||
                                                  param.parameterCode}
                                              </div>
                                              <div className="text-[10px] text-slate-400 font-mono">
                                                {param.parameterCode}{" "}
                                                {isPositiveNegative
                                                  ? "• (Âm/Dương)"
                                                  : isEnum
                                                    ? "• (Lựa chọn)"
                                                    : isBoolean
                                                      ? "• (Có/Không)"
                                                      : isText
                                                        ? "• (Chữ)"
                                                        : ""}
                                              </div>
                                            </td>
                                            <td className="p-2.5">
                                              {isPositiveNegative ? (
                                                <select
                                                  value={textVal}
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [param.parameterId]: {
                                                        ...prev[
                                                          param.parameterId
                                                        ],
                                                        valueText:
                                                          e.target.value,
                                                      },
                                                    }));
                                                  }}
                                                  className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-blue-600 bg-white cursor-pointer ${
                                                    isPositive
                                                      ? "border-rose-400 bg-rose-50 text-rose-700 font-extrabold"
                                                      : "border-slate-300 text-slate-900"
                                                  }`}
                                                >
                                                  <option value="Âm tính (-)">
                                                    Âm tính (-)
                                                  </option>
                                                  <option value="Vết (Trace)">
                                                    Vết (Trace)
                                                  </option>
                                                  <option value="Dương tính 1+ (+)">
                                                    Dương tính 1+ (+)
                                                  </option>
                                                  <option value="Dương tính 2+ (++)">
                                                    Dương tính 2+ (++)
                                                  </option>
                                                  <option value="Dương tính 3+ (+++)">
                                                    Dương tính 3+ (+++)
                                                  </option>
                                                  <option value="Dương tính 4+ (++++)">
                                                    Dương tính 4+ (++++)
                                                  </option>
                                                </select>
                                              ) : isEnum ? (
                                                <select
                                                  value={textVal}
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [param.parameterId]: {
                                                        ...prev[
                                                          param.parameterId
                                                        ],
                                                        valueText:
                                                          e.target.value,
                                                      },
                                                    }));
                                                  }}
                                                  className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-blue-600 cursor-pointer"
                                                >
                                                  <option value="">
                                                    — Chọn kết quả —
                                                  </option>
                                                  {enumOptions.map((opt) => (
                                                    <option
                                                      key={opt.value}
                                                      value={opt.value}
                                                    >
                                                      {opt.label}
                                                    </option>
                                                  ))}
                                                </select>
                                              ) : isBoolean ? (
                                                <select
                                                  value={
                                                    boolVal === undefined
                                                      ? ""
                                                      : String(boolVal)
                                                  }
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    const rawVal =
                                                      e.target.value;
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [param.parameterId]: {
                                                        ...prev[
                                                          param.parameterId
                                                        ],
                                                        valueBoolean:
                                                          rawVal === ""
                                                            ? undefined
                                                            : rawVal === "true",
                                                      },
                                                    }));
                                                  }}
                                                  className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-blue-600 bg-white cursor-pointer ${
                                                    boolVal === true
                                                      ? "border-rose-400 bg-rose-50 text-rose-700 font-extrabold"
                                                      : "border-slate-300 text-slate-900"
                                                  }`}
                                                >
                                                  <option value="">
                                                    — Chọn kết quả —
                                                  </option>
                                                  <option value="false">
                                                    Không
                                                  </option>
                                                  <option value="true">
                                                    Có
                                                  </option>
                                                </select>
                                              ) : isText ? (
                                                <input
                                                  type="text"
                                                  value={textVal}
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [param.parameterId]: {
                                                        ...prev[
                                                          param.parameterId
                                                        ],
                                                        valueText:
                                                          e.target.value,
                                                      },
                                                    }));
                                                  }}
                                                  placeholder="Nhập kết quả..."
                                                  className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-blue-600"
                                                />
                                              ) : (
                                                <input
                                                  type="number"
                                                  step="any"
                                                  value={
                                                    val?.valueNumeric !==
                                                    undefined
                                                      ? val.valueNumeric
                                                      : ""
                                                  }
                                                  onChange={(e) => {
                                                    setModalError(null);
                                                    const v =
                                                      e.target.value === ""
                                                        ? undefined
                                                        : Number(
                                                            e.target.value,
                                                          );
                                                    setParamValues((prev) => ({
                                                      ...prev,
                                                      [param.parameterId]: {
                                                        ...prev[
                                                          param.parameterId
                                                        ],
                                                        valueNumeric: v,
                                                      },
                                                    }));
                                                  }}
                                                  placeholder="Nhập số..."
                                                  className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-blue-600 ${
                                                    isOutOfRange
                                                      ? "border-rose-400 bg-rose-50 text-rose-700"
                                                      : "border-slate-300 bg-white text-slate-900"
                                                  }`}
                                                />
                                              )}
                                            </td>
                                            <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                                              {param.unit || "-"}
                                            </td>
                                            <td className="p-2.5 text-slate-700 font-mono font-semibold text-[11px]">
                                              {isPositiveNegative ? (
                                                <span className="text-emerald-700">
                                                  Âm tính (-)
                                                </span>
                                              ) : isBoolean ? (
                                                <span className="text-emerald-700 font-sans">
                                                  Không
                                                </span>
                                              ) : isEnum || isText ? (
                                                <span className="text-slate-400 italic font-sans font-normal">
                                                  Định tính
                                                </span>
                                              ) : evalRes.normalBand ? (
                                                <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                                  {formatBandRange(
                                                    evalRes.normalBand,
                                                  )}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400 italic font-sans font-normal">
                                                  Chưa có thông tin
                                                </span>
                                              )}
                                            </td>
                                            <td className="p-2.5">
                                              {isNumeric ? (
                                                bands.length === 0 ? (
                                                  numVal !== undefined ? (
                                                    renderUnknownThresholdBadge()
                                                  ) : (
                                                    <span className="text-[11px] text-slate-400 italic">
                                                      Chưa có thông tin
                                                    </span>
                                                  )
                                                ) : numVal === undefined ? (
                                                  <span className="text-[11px] text-slate-400 italic">
                                                    Chưa nhập số
                                                  </span>
                                                ) : evalRes.noMatchingBand ? (
                                                  renderUnknownThresholdBadge()
                                                ) : (
                                                  <span
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                      RISK_LEVEL_META[
                                                        currentRisk
                                                      ]?.badgeCls ||
                                                      RISK_LEVEL_META.normal
                                                        .badgeCls
                                                    }`}
                                                  >
                                                    {currentRisk ===
                                                    "normal" ? (
                                                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                    ) : currentRisk ===
                                                      "critical" ? (
                                                      <ShieldAlert className="w-3 h-3 shrink-0" />
                                                    ) : (
                                                      <AlertTriangle className="w-3 h-3 shrink-0" />
                                                    )}
                                                    <span>
                                                      {RISK_LEVEL_META[
                                                        currentRisk
                                                      ]?.label || "Bình thường"}
                                                    </span>
                                                  </span>
                                                )
                                              ) : isPositiveNegative ? (
                                                <span
                                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                    isPositive
                                                      ? RISK_LEVEL_META.high
                                                          .badgeCls
                                                      : RISK_LEVEL_META.normal
                                                          .badgeCls
                                                  }`}
                                                >
                                                  <span>
                                                    {isPositive
                                                      ? "⚠️ Dương tính (Vượt ngưỡng)"
                                                      : "✓ Âm tính (Bình thường)"}
                                                  </span>
                                                </span>
                                              ) : isBoolean ? (
                                                boolVal === undefined ? (
                                                  <span className="text-[11px] text-slate-400 italic">
                                                    Chưa chọn
                                                  </span>
                                                ) : (
                                                  <span
                                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                      boolVal
                                                        ? RISK_LEVEL_META.high
                                                            .badgeCls
                                                        : RISK_LEVEL_META.normal
                                                            .badgeCls
                                                    }`}
                                                  >
                                                    <span>
                                                      {boolVal
                                                        ? "⚠️ Có (Bất thường)"
                                                        : "✓ Không (Bình thường)"}
                                                    </span>
                                                  </span>
                                                )
                                              ) : (
                                                <span className="text-[10px] text-slate-400">
                                                  Định tính
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      },
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-400 italic">
                                Xét nghiệm này không có danh mục chỉ số cố định.
                                Hãy ghi kết luận mô tả vào ô bên dưới.
                              </p>
                            )}
                          </div>
                          {/* Ô kết luận tổng quát */}
                          <div className="space-y-1.5">
                            <label className="block font-extrabold text-slate-800 text-xs">
                              Kết luận tổng quát / Nhận xét của KTV{" "}
                              <span className="text-rose-500">(*)</span>:
                            </label>
                            <textarea
                              rows={3}
                              required
                              maxLength={255}
                              value={overallConclusion}
                              onChange={(e) => {
                                setModalError(null);
                                setOverallConclusion(e.target.value);
                              }}
                              placeholder="Nhập kết luận tổng quát hoặc nhận xét chuyên môn của kỹ thuật viên (bắt buộc)..."
                              className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
                            />
                          </div>

                          {/* Tải tệp hình ảnh đính kèm (riêng ECG tự động tạo 3 ảnh Lead I, II, I+II khi ký số; Siêu âm tim đã đính kèm ảnh từ Bước 1) */}
                          {isEcgTask(selectedTask) ? (
                            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
                              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                              <div>
                                <div className="font-bold">
                                  Ảnh sóng ECG đính kèm tự động
                                </div>
                                <div className="text-[11px] text-blue-700 mt-0.5">
                                  Hệ thống sẽ tự động tạo và đính kèm 3 ảnh sóng
                                  ECG (Lead I, Lead II, Lead I + II) từ bản ghi
                                  của ca này ngay khi hoàn tất &amp; ký số.
                                </div>
                              </div>
                            </div>
                          ) : !isEchoTask(selectedTask) ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="block font-extrabold text-slate-800 text-xs">
                                  {selectedTask.orderItem?.testType
                                    ?.category === "imaging"
                                    ? "Ảnh chụp phim X-quang / Siêu âm:"
                                    : "Tệp đính kèm / Phiếu in kết quả máy (Tùy chọn):"}
                                </label>
                                <span className="text-[11px] font-bold text-slate-500">
                                  {selectedFiles.length}/{MAX_LAB_ATTACHMENTS}{" "}
                                  tệp
                                </span>
                              </div>
                              <label
                                className={`border-2 border-dashed rounded-xl p-4 text-center transition-all flex flex-col items-center justify-center gap-1 block ${
                                  selectedFiles.length >= MAX_LAB_ATTACHMENTS
                                    ? "border-slate-200 bg-slate-100 cursor-not-allowed opacity-60"
                                    : "border-slate-300 hover:border-blue-500 bg-slate-50 cursor-pointer"
                                }`}
                              >
                                <input
                                  type="file"
                                  multiple
                                  disabled={
                                    selectedFiles.length >= MAX_LAB_ATTACHMENTS
                                  }
                                  accept="image/*,.pdf"
                                  className="hidden"
                                  onChange={(e) => {
                                    const files = Array.from(
                                      e.target.files || [],
                                    );
                                    e.target.value = "";
                                    if (files.length > 0) {
                                      setSelectedFiles((prev) =>
                                        appendFilesWithLimit(prev, files, 0),
                                      );
                                    }
                                  }}
                                />
                                <Upload className="w-5 h-5 text-slate-400" />
                                <span className="font-bold text-slate-700 text-xs">
                                  {selectedFiles.length >= MAX_LAB_ATTACHMENTS
                                    ? `Đã chọn đủ tối đa ${MAX_LAB_ATTACHMENTS} tệp`
                                    : "Nhấp để chọn tối đa 3 ảnh / tệp tin tải lên"}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  PNG, JPG, PDF tối đa 50MB/tệp
                                </span>
                                {editingResultId && (
                                  <span className="text-[10px] text-amber-700 font-semibold">
                                    Khi lưu ảnh mới, ảnh đính kèm cũ sẽ được
                                    thay thế; PDF mới được bổ sung riêng.
                                  </span>
                                )}
                              </label>
                              {selectedFiles.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  {selectedFiles.map((file, idx) => (
                                    <div
                                      key={`${file.name}-${file.size}-${idx}`}
                                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs"
                                    >
                                      <span className="truncate font-semibold text-slate-700">
                                        {file.name}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedFiles((prev) =>
                                            prev.filter((_, i) => i !== idx),
                                          )
                                        }
                                        className="text-slate-400 hover:text-rose-600 font-bold px-1 cursor-pointer"
                                        title="Xóa tệp này"
                                      >
                                        ×
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 2: XEM VÀ CHỈNH SỬA / BỔ SUNG KẾT QUẢ EMR TẠI CHỖ */}
      <Modal
        isOpen={isViewResultModalOpen}
        onClose={() => {
          setIsViewResultModalOpen(false);
          setIsEditingInViewModal(false);
        }}
        title={
          isEditingInViewModal
            ? `Chỉnh sửa & Bổ sung kết quả: ${selectedTask?.orderItem?.testType?.testName || "Xét nghiệm"}`
            : "Chi tiết kết quả xét nghiệm EMR"
        }
        subtitle={
          isEditingInViewModal
            ? `Bệnh nhân: ${selectedTask?.orderItem?.order?.encounter?.patient?.fullName || "N/A"} (Mã BN: ${
                selectedTask?.orderItem?.order?.encounter?.patient
                  ?.patientCode || "N/A"
              }) • Chế độ đính chính / bổ sung EMR`
            : "Hồ sơ kết quả chính thức đã lưu trên hệ thống"
        }
        maxWidth="4xl"
        footer={
          isEditingInViewModal ? (
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => setIsEditingInViewModal(false)}
                disabled={isSavingEdit}
                className="px-4 py-2 border border-slate-200 text-slate-600 font-bold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleSaveEditInViewModal}
                disabled={isSavingEdit}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50"
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang cập nhật EMR...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Lưu & Cập Nhật Kết Quả EMR</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            (() => {
              const isResultSigned = Boolean(
                viewingResult?.signedAt ||
                viewingResult?.resultStatus === "final" ||
                viewingResult?.resultStatus === "corrected" ||
                selectedTask?.status === "completed",
              );
              const isPreparingSign = Boolean(
                selectedTask && preparingSignTaskId === selectedTask.labTaskId,
              );
              return (
                <div className="flex items-center justify-between w-full gap-2">
                  <div className="text-slate-400 text-[11px] italic flex items-center gap-1.5">
                    {viewingResult?.resultStatus === "corrected" ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-emerald-700 font-semibold not-italic">
                          Hồ sơ đã đính chính — Chỉ được phép xem (CORRECTED)
                        </span>
                      </>
                    ) : isResultSigned ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-emerald-700 font-semibold not-italic">
                          Đã hoàn tất &amp; ký số — Chỉ được phép xem (FINAL)
                        </span>
                      </>
                    ) : (
                      <span>
                        Kết quả tạm đã lưu — có thể chỉnh sửa trước khi hoàn tất
                        &amp; ký số.
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setIsViewResultModalOpen(false)}
                      className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer border-none"
                    >
                      Đóng
                    </button>
                    {selectedTask &&
                      viewingResult &&
                      !isResultSigned &&
                      isTaskInAssignedRoom(selectedTask) && (
                        <>
                          <button
                            onClick={() => {
                              setIsViewResultModalOpen(false);
                              setIsEditingInViewModal(false);
                              handleOpenInputModal(selectedTask, viewingResult);
                            }}
                            disabled={isPreparingSign}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs cursor-pointer border-none flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Chỉnh sửa kết quả</span>
                          </button>
                          <button
                            onClick={() =>
                              handleInitiateSign(selectedTask, viewingResult)
                            }
                            disabled={isPreparingSign}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs cursor-pointer border-none flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                          >
                            {isPreparingSign ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Đang kiểm tra...</span>
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Hoàn tất &amp; Ký số</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                  </div>
                </div>
              );
            })()
          )
        }
      >
        {isLoadingResultDetail ? (
          <div className="p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <span className="text-xs font-medium">
              Đang tải dữ liệu kết quả...
            </span>
          </div>
        ) : viewingResult ? (
          <div className="space-y-4 text-xs">
            {/* Thanh thông tin trạng thái & thời gian */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <span className="text-slate-400 text-[10px] block">
                    Trạng thái kết quả
                  </span>
                  <span
                    className={`font-bold uppercase ${
                      viewingResult.resultStatus === "corrected"
                        ? "text-indigo-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {viewingResult.resultStatus === "corrected"
                      ? "CORRECTED (Đã bổ sung)"
                      : viewingResult.resultStatus}
                  </span>
                </div>
                {(() => {
                  const p = selectedTask?.orderItem?.order?.encounter?.patient;
                  const age = calculatePatientAge(p?.dateOfBirth);
                  const g = normalizePatientGender(p?.gender);
                  const gLabel =
                    g === "male" ? "Nam" : g === "female" ? "Nữ" : "Chung";
                  return (
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold">
                      Hệ quy chiếu ngưỡng: {gLabel}
                      {age !== null ? ` • ${age} tuổi` : ""}
                    </span>
                  );
                })()}
              </div>
              <div className="text-right">
                <span className="text-slate-400 text-[10px] block">
                  Thời gian cập nhật
                </span>
                <span className="font-bold text-slate-800">
                  {new Date(
                    viewingResult.signedAt ||
                      viewingResult.updatedAt ||
                      viewingResult.resultedAt ||
                      viewingResult.createdAt,
                  ).toLocaleString("vi-VN")}
                </span>
              </div>
            </div>

            {/* Thanh chuyển Tab trong Modal 2: Kết quả/Chỉnh sửa vs Bảng ngưỡng phân độ */}
            {((selectedTask?.orderItem?.testType?.labResultParameters &&
              selectedTask.orderItem.testType.labResultParameters.length > 0) ||
              (viewingResult.values && viewingResult.values.length > 0)) && (
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 border border-slate-200/80 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setViewModalTab("result")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                    viewModalTab === "result"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "bg-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {isEditingInViewModal
                    ? "1. Chỉnh sửa chỉ số & Đánh giá tức thời"
                    : "1. Kết quả đo & Đánh giá"}
                </button>
                <button
                  type="button"
                  onClick={() => setViewModalTab("thresholds")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-none ${
                    viewModalTab === "thresholds"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "bg-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  2. Bảng ngưỡng phân độ theo Tuổi & Giới tính
                </button>
              </div>
            )}

            {viewModalTab === "thresholds" ? (
              <LabThresholdReferenceTable
                patient={selectedTask?.orderItem?.order?.encounter?.patient}
                atDate={viewingResult.resultedAt}
                showCurrentValueColumn
                description="Bảng tra cứu các dải ngưỡng theo từng mức độ nguy cơ (Thấp / Bình thường / Trung bình / Cao / Nguy kịch) áp dụng riêng cho độ tuổi và giới tính của bệnh nhân này. Dải ngưỡng có viền đậm là mức độ tương ứng với giá trị đo hiện tại."
                rows={(selectedTask?.orderItem?.testType?.labResultParameters &&
                selectedTask.orderItem.testType.labResultParameters.length > 0
                  ? selectedTask.orderItem.testType.labResultParameters
                  : (viewingResult.values || []).map(
                      (v): LabParameterItem => ({
                        parameterId: v.parameterId,
                        testTypeId:
                          selectedTask?.orderItem?.testType?.testTypeId || "",
                        parameterCode: v.parameter?.parameterCode || "",
                        parameterName:
                          v.parameter?.parameterName ||
                          v.parameter?.parameterCode ||
                          "Chỉ số",
                        unit: v.parameter?.unit,
                        dataType: (v.parameter?.dataType as any) || "numeric",
                        displayOrder: 0,
                        isActive: true,
                        labParameterThresholds: (v.parameter
                          ?.labParameterThresholds ||
                          []) as LabParameterItem["labParameterThresholds"],
                      }),
                    )
                ).map((param) => {
                  const savedVal = viewingResult.values?.find(
                    (v) => v.parameterId === param.parameterId,
                  );
                  const rawThresholds =
                    param.labParameterThresholds &&
                    param.labParameterThresholds.length > 0
                      ? param.labParameterThresholds
                      : savedVal?.parameter?.labParameterThresholds || [];
                  const numVal = isEditingInViewModal
                    ? editParamValues[param.parameterId]?.valueNumeric
                    : savedVal?.valueNumeric !== null &&
                        savedVal?.valueNumeric !== undefined
                      ? Number(savedVal.valueNumeric)
                      : undefined;
                  const currentDisplayValue = isEditingInViewModal
                    ? numVal !== undefined
                      ? numVal
                      : editParamValues[param.parameterId]?.valueBoolean !==
                          undefined
                        ? editParamValues[param.parameterId]?.valueBoolean
                          ? "Có"
                          : "Không"
                        : editParamValues[param.parameterId]?.valueText || "-"
                    : savedVal
                      ? formatResultValueDisplay(savedVal, param)
                      : "-";

                  return {
                    parameterId: param.parameterId,
                    parameterCode: param.parameterCode,
                    parameterName: param.parameterName || param.parameterCode,
                    unit: param.unit,
                    dataType: param.dataType,
                    thresholds: rawThresholds,
                    numericValue: numVal,
                    currentDisplayValue,
                    isCurrentValueAbnormal:
                      param.dataType === "boolean" &&
                      savedVal?.valueBoolean === true,
                  };
                })}
              />
            ) : isEditingInViewModal ? (
              <div className="space-y-4">
                {/* Cảnh báo lỗi cập nhật trực tiếp trên Modal */}
                {editModalError && (
                  <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 shadow-sm animate-in fade-in">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <div className="font-extrabold text-rose-900">
                        Không thể cập nhật kết quả EMR:
                      </div>
                      <div className="text-[11px] mt-0.5 text-rose-700 font-medium">
                        {editModalError}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditModalError(null)}
                      className="text-rose-400 hover:text-rose-600 p-0.5 cursor-pointer border-none bg-transparent"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-[11px] font-semibold text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Chế độ hiệu chỉnh/bổ sung: Nhập bổ sung các chỉ số đo đạc
                    còn thiếu hoặc sửa giá trị và ghi chú. Khi lưu, hệ thống tự
                    động ghi nhận đính chính (CORRECTED) theo chuẩn EMR.
                  </span>
                </div>

                {/* Bảng nhập toàn bộ danh mục chỉ số */}
                <div className="space-y-2">
                  <label className="block font-extrabold text-slate-800 text-xs">
                    Danh mục chỉ số đo đạc kỹ thuật (*):
                  </label>

                  {selectedTask?.orderItem?.testType?.labResultParameters &&
                  selectedTask.orderItem.testType.labResultParameters.length >
                    0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                          <tr>
                            <th className="p-2.5">Chỉ số</th>
                            <th className="p-2.5 w-36">Giá trị đo</th>
                            <th className="p-2.5 w-20">Đơn vị</th>
                            <th className="p-2.5 w-36">Khoảng chuẩn</th>
                            <th className="p-2.5 w-48">Đánh giá tức thời</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                          {selectedTask.orderItem.testType.labResultParameters.map(
                            (param) => {
                              const val = editParamValues[param.parameterId];
                              const patient =
                                selectedTask.orderItem?.order?.encounter
                                  ?.patient;
                              const bands = resolveApplicableThresholdBands(
                                param.labParameterThresholds,
                                patient,
                              );
                              const dataType = param.dataType || "numeric";

                              const numVal = val?.valueNumeric;
                              const textVal =
                                val?.valueText ??
                                (dataType === "positive_negative"
                                  ? "Âm tính (-)"
                                  : "");
                              const boolVal = val?.valueBoolean;

                              const isPositiveNegative =
                                dataType === "positive_negative";
                              const isEnum = dataType === "enum";
                              const isBoolean = dataType === "boolean";
                              const isText = dataType === "text";
                              const isNumeric =
                                !isPositiveNegative &&
                                !isEnum &&
                                !isBoolean &&
                                !isText;
                              const enumOptions = isEnum
                                ? normalizeAllowedOptions(param.allowedValues)
                                : [];

                              const isPositive =
                                isPositiveNegative &&
                                (textVal.toLowerCase().includes("dương tính") ||
                                  textVal.toLowerCase().includes("positive") ||
                                  textVal.includes("+"));

                              const evalRes = evaluateNumericAgainstBands(
                                numVal,
                                bands,
                              );
                              const isOutOfRange = isNumeric
                                ? evalRes.isAbnormal
                                : isBoolean
                                  ? boolVal === true
                                  : isPositive;
                              const currentRisk: RiskLevelKey = isNumeric
                                ? evalRes.riskLevel
                                : isBoolean
                                  ? boolVal === true
                                    ? "high"
                                    : "normal"
                                  : isPositive
                                    ? "high"
                                    : "normal";

                              return (
                                <tr
                                  key={param.parameterId}
                                  className={
                                    isOutOfRange ? "bg-rose-50/40" : ""
                                  }
                                >
                                  <td className="p-2.5">
                                    <div className="font-bold text-slate-900">
                                      {param.parameterName ||
                                        param.parameterCode}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      {param.parameterCode}{" "}
                                      {isPositiveNegative
                                        ? "• (Âm/Dương)"
                                        : isEnum
                                          ? "• (Lựa chọn)"
                                          : isBoolean
                                            ? "• (Có/Không)"
                                            : isText
                                              ? "• (Chữ)"
                                              : ""}
                                    </div>
                                  </td>
                                  <td className="p-2.5">
                                    {isPositiveNegative ? (
                                      <select
                                        value={textVal}
                                        onChange={(e) => {
                                          setEditModalError(null);
                                          setEditParamValues((prev) => ({
                                            ...prev,
                                            [param.parameterId]: {
                                              ...prev[param.parameterId],
                                              valueText: e.target.value,
                                            },
                                          }));
                                        }}
                                        className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-indigo-600 bg-white cursor-pointer ${
                                          isPositive
                                            ? "border-rose-400 bg-rose-50 text-rose-700 font-extrabold"
                                            : "border-slate-300 text-slate-900"
                                        }`}
                                      >
                                        <option value="Âm tính (-)">
                                          Âm tính (-)
                                        </option>
                                        <option value="Vết (Trace)">
                                          Vết (Trace)
                                        </option>
                                        <option value="Dương tính 1+ (+)">
                                          Dương tính 1+ (+)
                                        </option>
                                        <option value="Dương tính 2+ (++)">
                                          Dương tính 2+ (++)
                                        </option>
                                        <option value="Dương tính 3+ (+++)">
                                          Dương tính 3+ (+++)
                                        </option>
                                        <option value="Dương tính 4+ (++++)">
                                          Dương tính 4+ (++++)
                                        </option>
                                      </select>
                                    ) : isEnum ? (
                                      <select
                                        value={textVal}
                                        onChange={(e) => {
                                          setEditModalError(null);
                                          setEditParamValues((prev) => ({
                                            ...prev,
                                            [param.parameterId]: {
                                              ...prev[param.parameterId],
                                              valueText: e.target.value,
                                            },
                                          }));
                                        }}
                                        className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
                                      >
                                        <option value="">
                                          — Chọn kết quả —
                                        </option>
                                        {enumOptions.map((opt) => (
                                          <option
                                            key={opt.value}
                                            value={opt.value}
                                          >
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    ) : isBoolean ? (
                                      <select
                                        value={
                                          boolVal === undefined
                                            ? ""
                                            : String(boolVal)
                                        }
                                        onChange={(e) => {
                                          setEditModalError(null);
                                          const rawVal = e.target.value;
                                          setEditParamValues((prev) => ({
                                            ...prev,
                                            [param.parameterId]: {
                                              ...prev[param.parameterId],
                                              valueBoolean:
                                                rawVal === ""
                                                  ? undefined
                                                  : rawVal === "true",
                                            },
                                          }));
                                        }}
                                        className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-indigo-600 bg-white cursor-pointer ${
                                          boolVal === true
                                            ? "border-rose-400 bg-rose-50 text-rose-700 font-extrabold"
                                            : "border-slate-300 text-slate-900"
                                        }`}
                                      >
                                        <option value="">
                                          — Chọn kết quả —
                                        </option>
                                        <option value="false">Không</option>
                                        <option value="true">Có</option>
                                      </select>
                                    ) : isText ? (
                                      <input
                                        type="text"
                                        value={textVal}
                                        onChange={(e) => {
                                          setEditModalError(null);
                                          setEditParamValues((prev) => ({
                                            ...prev,
                                            [param.parameterId]: {
                                              ...prev[param.parameterId],
                                              valueText: e.target.value,
                                            },
                                          }));
                                        }}
                                        placeholder="Nhập kết quả..."
                                        className="w-full px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white text-slate-900 outline-none focus:border-indigo-600"
                                      />
                                    ) : (
                                      <input
                                        type="number"
                                        step="any"
                                        value={
                                          val?.valueNumeric !== undefined
                                            ? val.valueNumeric
                                            : ""
                                        }
                                        onChange={(e) => {
                                          setEditModalError(null);
                                          const v =
                                            e.target.value === ""
                                              ? undefined
                                              : Number(e.target.value);
                                          setEditParamValues((prev) => ({
                                            ...prev,
                                            [param.parameterId]: {
                                              ...prev[param.parameterId],
                                              valueNumeric: v,
                                            },
                                          }));
                                        }}
                                        placeholder="Nhập số..."
                                        className={`w-full px-2.5 py-1 text-xs font-bold rounded-lg border outline-none focus:border-indigo-600 ${
                                          isOutOfRange
                                            ? "border-rose-400 bg-rose-50 text-rose-700"
                                            : "border-slate-300 bg-white text-slate-900"
                                        }`}
                                      />
                                    )}
                                  </td>
                                  <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                                    {param.unit || "-"}
                                  </td>
                                  <td className="p-2.5 text-slate-700 font-mono font-semibold text-[11px]">
                                    {isPositiveNegative ? (
                                      <span className="text-emerald-700">
                                        Âm tính (-)
                                      </span>
                                    ) : isBoolean ? (
                                      <span className="text-emerald-700 font-sans">
                                        Không
                                      </span>
                                    ) : isEnum || isText ? (
                                      <span className="text-slate-400 italic font-sans font-normal">
                                        Định tính
                                      </span>
                                    ) : evalRes.normalBand ? (
                                      <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                        {formatBandRange(evalRes.normalBand)}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 italic font-sans font-normal">
                                        Chưa có thông tin
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2.5">
                                    {isNumeric ? (
                                      bands.length === 0 ? (
                                        <span className="text-[11px] text-slate-400 italic">
                                          Chưa có thông tin
                                        </span>
                                      ) : numVal === undefined ? (
                                        <span className="text-[11px] text-slate-400 italic">
                                          Chưa nhập số
                                        </span>
                                      ) : (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                            RISK_LEVEL_META[currentRisk]
                                              ?.badgeCls ||
                                            RISK_LEVEL_META.normal.badgeCls
                                          }`}
                                        >
                                          {currentRisk === "normal" ? (
                                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                                          ) : currentRisk === "critical" ? (
                                            <ShieldAlert className="w-3 h-3 shrink-0" />
                                          ) : (
                                            <AlertTriangle className="w-3 h-3 shrink-0" />
                                          )}
                                          <span>
                                            {RISK_LEVEL_META[currentRisk]
                                              ?.label || "Bình thường"}
                                          </span>
                                        </span>
                                      )
                                    ) : isPositiveNegative ? (
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          isPositive
                                            ? RISK_LEVEL_META.high.badgeCls
                                            : RISK_LEVEL_META.normal.badgeCls
                                        }`}
                                      >
                                        <span>
                                          {isPositive
                                            ? "⚠️ Dương tính (Vượt ngưỡng)"
                                            : "✓ Âm tính (Bình thường)"}
                                        </span>
                                      </span>
                                    ) : isBoolean ? (
                                      boolVal === undefined ? (
                                        <span className="text-[11px] text-slate-400 italic">
                                          Chưa chọn
                                        </span>
                                      ) : (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                            boolVal
                                              ? RISK_LEVEL_META.high.badgeCls
                                              : RISK_LEVEL_META.normal.badgeCls
                                          }`}
                                        >
                                          <span>
                                            {boolVal
                                              ? "⚠️ Có (Bất thường)"
                                              : "✓ Không (Bình thường)"}
                                          </span>
                                        </span>
                                      )
                                    ) : (
                                      <span className="text-[10px] text-slate-400">
                                        Định tính
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            },
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">
                      Xét nghiệm này không có danh mục chỉ số cố định. Hãy ghi
                      kết luận mô tả vào ô bên dưới.
                    </p>
                  )}
                </div>

                {/* Ô kết luận tổng quát / nhận xét */}
                <div className="space-y-1.5">
                  <label className="block font-extrabold text-slate-800 text-xs">
                    Kết luận tổng quát / Nhận xét của KTV{" "}
                    <span className="text-rose-500">(*)</span>:
                  </label>
                  <textarea
                    rows={3}
                    required
                    maxLength={255}
                    value={editConclusion}
                    onChange={(e) => {
                      setEditModalError(null);
                      setEditConclusion(e.target.value);
                    }}
                    placeholder="Nhập kết luận tổng quát hoặc nhận xét chuyên môn của kỹ thuật viên (bắt buộc)..."
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-indigo-600 bg-white"
                  />
                </div>

                {/* Tệp đính kèm hiện có & Tải bổ sung */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  {viewingResult.attachments &&
                    viewingResult.attachments.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-extrabold text-slate-700 block">
                          Tệp đính kèm hiện có (
                          {viewingResult.attachments.length}):
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {viewingResult.attachments.map((att) => {
                            const isImg =
                              att.fileType === "image" ||
                              att.fileUrl.match(
                                /\.(jpg|jpeg|png|webp|gif|svg)/i,
                              );
                            const resolvedUrl = resolveAttachmentUrl(
                              att.fileUrl,
                            );
                            return (
                              <div
                                key={att.attachmentId}
                                className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {isImg ? (
                                    <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                                  ) : (
                                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                                  )}
                                  <span className="font-semibold text-slate-800 truncate text-[11px]">
                                    {att.description || "Phiếu in kết quả máy"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewModalUrl(resolvedUrl)
                                    }
                                    className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                                  >
                                    Xem
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      deletingAttachmentId === att.attachmentId
                                    }
                                    onClick={() =>
                                      void handleDeleteAttachment(
                                        att.attachmentId,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-50"
                                    title="Xoá tệp đính kèm này"
                                  >
                                    {deletingAttachmentId ===
                                    att.attachmentId ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3 h-3" />
                                    )}
                                    <span>Xoá</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            ) : (
              /* CHẾ ĐỘ 2: XEM KẾT QUẢ CHÍNH THỨC */
              <div className="space-y-4">
                {/* Thông báo đánh giá tổng thể các chỉ số */}
                {viewingResult.values &&
                  viewingResult.values.length > 0 &&
                  (() => {
                    const patient =
                      selectedTask?.orderItem?.order?.encounter?.patient;
                    let hasQualitative = false;
                    let unknownCount = 0;
                    const abnormalItems = viewingResult.values.filter((v) => {
                      const alertItem = v.labResultAlerts?.[0];
                      const taskParam =
                        selectedTask?.orderItem?.testType?.labResultParameters?.find(
                          (p) =>
                            p.parameterId === v.parameterId ||
                            p.parameterCode === v.parameter?.parameterCode,
                        );
                      const dataType =
                        v.parameter?.dataType ||
                        taskParam?.dataType ||
                        "numeric";
                      if (dataType === "enum" || dataType === "text") {
                        hasQualitative = true;
                        return Boolean(v.isAbnormal || alertItem);
                      }
                      if (dataType === "boolean") {
                        return Boolean(
                          v.isAbnormal || v.valueBoolean === true || alertItem,
                        );
                      }
                      if (dataType === "positive_negative") {
                        const txt = (v.valueText || "").toLowerCase();
                        const isPos =
                          txt.includes("dương tính") ||
                          txt.includes("positive") ||
                          txt.includes("+");
                        return Boolean(v.isAbnormal || isPos || alertItem);
                      }
                      const rawThresholds =
                        v.parameter?.labParameterThresholds &&
                        v.parameter.labParameterThresholds.length > 0
                          ? v.parameter.labParameterThresholds
                          : taskParam?.labParameterThresholds || [];
                      const bands = resolveApplicableThresholdBands(
                        rawThresholds,
                        patient,
                      );
                      const numVal =
                        v.valueNumeric !== null && v.valueNumeric !== undefined
                          ? Number(v.valueNumeric)
                          : undefined;
                      const evalRes = evaluateNumericAgainstBands(
                        numVal,
                        bands,
                      );
                      if (
                        numVal !== undefined &&
                        (bands.length === 0 || evalRes.noMatchingBand)
                      ) {
                        unknownCount++;
                      }
                      return (
                        v.isAbnormal || evalRes.isAbnormal || Boolean(alertItem)
                      );
                    });

                    if (abnormalItems.length > 0) {
                      return (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-900">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-rose-800">
                              Phát hiện {abnormalItems.length}/
                              {viewingResult.values.length} chỉ số xét nghiệm
                              vượt ngưỡng tham chiếu sinh học
                            </div>
                            <div className="text-[11px] text-rose-700 mt-0.5">
                              Hệ thống đã tự động ghi nhận cảnh báo EMR để Bác
                              sĩ lưu ý khi chẩn đoán và chỉ định điều trị.
                            </div>
                            {unknownCount > 0 && (
                              <div className="text-[11px] text-amber-800 mt-1">
                                Ngoài ra, {unknownCount} chỉ số không xác định
                                vì không khớp dải ngưỡng; cần được đối chiếu
                                riêng.
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    if (unknownCount > 0) {
                      return (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-amber-800">
                              Có {unknownCount} chỉ số không xác định
                            </div>
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Không có dải ngưỡng áp dụng hoặc các giá trị này
                              không khớp dải nào, nên không thể kết luận bình
                              thường hay bất thường.
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="font-semibold">
                          {hasQualitative
                            ? "Các chỉ số có ngưỡng tham chiếu đều nằm trong khoảng an toàn (chỉ số định tính do bác sĩ đối chiếu)."
                            : `Tất cả ${viewingResult.values.length} chỉ số đo đạc đều nằm trong khoảng tham chiếu sinh học an toàn.`}
                        </span>
                      </div>
                    );
                  })()}

                {/* Bảng chỉ số đã nhập (Chuẩn Y Tế 5 cột: Chỉ số, Giá trị, Đơn vị, Khoảng chuẩn, Đánh giá) */}
                {viewingResult.values && viewingResult.values.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5">Chỉ số xét nghiệm</th>
                          <th className="p-2.5 w-24">Giá trị đo</th>
                          <th className="p-2.5 w-20">Đơn vị</th>
                          <th className="p-2.5 w-36">
                            Khoảng tham chiếu chuẩn
                          </th>
                          <th className="p-2.5 w-48">Đánh giá / Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {viewingResult.values.map((v) => {
                          const alertItem = v.labResultAlerts?.[0];
                          const patient =
                            selectedTask?.orderItem?.order?.encounter?.patient;
                          const taskParam =
                            selectedTask?.orderItem?.testType?.labResultParameters?.find(
                              (p) =>
                                p.parameterId === v.parameterId ||
                                p.parameterCode === v.parameter?.parameterCode,
                            );
                          const dataType =
                            v.parameter?.dataType ||
                            taskParam?.dataType ||
                            "numeric";
                          const isBoolean = dataType === "boolean";
                          const isPositiveNegative =
                            dataType === "positive_negative";
                          const isQualitative =
                            dataType === "enum" || dataType === "text";

                          const rawThresholds =
                            v.parameter?.labParameterThresholds &&
                            v.parameter.labParameterThresholds.length > 0
                              ? v.parameter.labParameterThresholds
                              : taskParam?.labParameterThresholds || [];

                          const bands = resolveApplicableThresholdBands(
                            rawThresholds,
                            patient,
                          );
                          const numVal =
                            v.valueNumeric !== null &&
                            v.valueNumeric !== undefined
                              ? Number(v.valueNumeric)
                              : undefined;
                          const evalRes = evaluateNumericAgainstBands(
                            numVal,
                            bands,
                          );

                          const min =
                            evalRes.normalBand?.rangeMin !== undefined
                              ? evalRes.normalBand.rangeMin
                              : alertItem?.expectedMin !== undefined &&
                                  alertItem?.expectedMin !== null
                                ? Number(alertItem.expectedMin)
                                : undefined;

                          const max =
                            evalRes.normalBand?.rangeMax !== undefined
                              ? evalRes.normalBand.rangeMax
                              : alertItem?.expectedMax !== undefined &&
                                  alertItem?.expectedMax !== null
                                ? Number(alertItem.expectedMax)
                                : undefined;

                          const txtVal = (v.valueText || "").toLowerCase();
                          const isPositive =
                            isPositiveNegative &&
                            (txtVal.includes("dương tính") ||
                              txtVal.includes("positive") ||
                              txtVal.includes("+"));
                          const isAbnormal = isBoolean
                            ? Boolean(
                                v.isAbnormal ||
                                v.valueBoolean === true ||
                                alertItem,
                              )
                            : isPositiveNegative
                              ? Boolean(v.isAbnormal || isPositive || alertItem)
                              : isQualitative
                                ? Boolean(v.isAbnormal || alertItem)
                                : v.isAbnormal ||
                                  evalRes.isAbnormal ||
                                  Boolean(alertItem);

                          const riskLevel: RiskLevelKey =
                            (alertItem?.riskLevel as RiskLevelKey) ||
                            (isBoolean || isPositiveNegative
                              ? isAbnormal
                                ? "high"
                                : "normal"
                              : evalRes.isAbnormal
                                ? evalRes.riskLevel
                                : isAbnormal
                                  ? "high"
                                  : "normal");

                          return (
                            <tr
                              key={v.resultValueId}
                              className={isAbnormal ? "bg-rose-50/40" : ""}
                            >
                              <td className="p-2.5">
                                <div className="font-bold text-slate-900">
                                  {v.parameter?.parameterName ||
                                    taskParam?.parameterName ||
                                    v.parameter?.parameterCode ||
                                    "Chỉ số"}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {v.parameter?.parameterCode ||
                                    taskParam?.parameterCode}
                                </div>
                              </td>
                              <td className="p-2.5 font-mono font-bold text-slate-900">
                                <span
                                  className={
                                    isAbnormal
                                      ? "text-rose-700 font-extrabold"
                                      : "text-blue-900"
                                  }
                                >
                                  {formatResultValueDisplay(v, taskParam)}
                                </span>
                              </td>
                              <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                                {v.parameter?.unit || taskParam?.unit || "-"}
                              </td>
                              <td className="p-2.5 text-slate-600 text-[11px] font-mono">
                                {isBoolean ? (
                                  <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-sans font-semibold">
                                    Không
                                  </span>
                                ) : isPositiveNegative ? (
                                  <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-sans font-semibold">
                                    Âm tính (-)
                                  </span>
                                ) : isQualitative ? (
                                  <span className="text-slate-400 italic font-sans">
                                    Định tính
                                  </span>
                                ) : min !== undefined || max !== undefined ? (
                                  <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                                    {formatBandRange({
                                      rangeMin: min,
                                      rangeMax: max,
                                    })}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 italic font-sans">
                                    Chưa có thông tin
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5">
                                {isQualitative && !isAbnormal ? (
                                  <span className="text-[11px] text-slate-400 italic">
                                    Định tính
                                  </span>
                                ) : !isBoolean &&
                                  !isPositiveNegative &&
                                  bands.length === 0 &&
                                  !isAbnormal ? (
                                  numVal !== undefined ? (
                                    renderUnknownThresholdBadge()
                                  ) : (
                                    <span className="text-[11px] text-slate-400 italic">
                                      Chưa có thông tin
                                    </span>
                                  )
                                ) : !isBoolean &&
                                  !isPositiveNegative &&
                                  !isAbnormal &&
                                  evalRes.noMatchingBand ? (
                                  renderUnknownThresholdBadge()
                                ) : (
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      RISK_LEVEL_META[riskLevel]?.badgeCls ||
                                      RISK_LEVEL_META.normal.badgeCls
                                    }`}
                                  >
                                    {riskLevel === "normal" && !isAbnormal ? (
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                    ) : riskLevel === "critical" ? (
                                      <ShieldAlert className="w-3 h-3 text-rose-600 shrink-0" />
                                    ) : (
                                      <AlertTriangle className="w-3 h-3 shrink-0" />
                                    )}
                                    <span>
                                      {isAbnormal
                                        ? RISK_LEVEL_META[
                                            riskLevel === "normal"
                                              ? "high"
                                              : riskLevel
                                          ]?.label
                                        : RISK_LEVEL_META.normal.label}
                                    </span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-slate-400 italic text-center">
                    Chưa có chỉ số đo đạc nào được lưu
                  </div>
                )}

                {/* Kết luận tổng quát */}
                {viewingResult.overallConclusion ? (
                  <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-xl">
                    <span className="text-[10px] font-extrabold text-blue-800 uppercase block mb-1">
                      Kết luận tổng quát / Ghi chú:
                    </span>
                    <p className="text-slate-800 font-medium">
                      {viewingResult.overallConclusion}
                    </p>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl text-slate-400 italic text-[11px]">
                    Chưa có ghi chú / kết luận tổng quát của KTV
                  </div>
                )}

                {/* Tệp đính kèm / Phiếu in kết quả máy (chỉ hiện ảnh phân tích lần cuối + PDF nếu có) */}
                {(() => {
                  const allAtts = viewingResult.attachments || [];
                  const isImgAtt = (att: (typeof allAtts)[number]) =>
                    att.fileType === "image" ||
                    /\.(jpg|jpeg|png|webp|gif|svg)/i.test(att.fileUrl);
                  const imageAtts = allAtts.filter(isImgAtt).sort((a, b) => {
                    const ta = a.uploadedAt
                      ? new Date(a.uploadedAt).getTime()
                      : 0;
                    const tb = b.uploadedAt
                      ? new Date(b.uploadedAt).getTime()
                      : 0;
                    return tb - ta;
                  });
                  const latestImageAtt = imageAtts[0] ? [imageAtts[0]] : [];
                  const nonImageAtts = allAtts.filter((att) => !isImgAtt(att));
                  const displayedAttachments = [
                    ...latestImageAtt,
                    ...nonImageAtts,
                  ];
                  const canReplaceImage = Boolean(
                    selectedTask &&
                    !viewingResult.signedAt &&
                    viewingResult.resultStatus !== "final" &&
                    viewingResult.resultStatus !== "corrected" &&
                    viewingResult.resultStatus !== "cancelled" &&
                    selectedTask.status !== "completed" &&
                    isTaskInAssignedRoom(selectedTask),
                  );
                  return (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-800 uppercase flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            Tệp đính kèm / Phiếu in kết quả máy (
                            {displayedAttachments.length})
                          </span>
                        </span>
                        {latestImageAtt.length > 0 &&
                          canReplaceImage &&
                          selectedTask && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsViewResultModalOpen(false);
                                setIsEditingInViewModal(false);
                                handleOpenInputModal(
                                  selectedTask,
                                  viewingResult,
                                );
                              }}
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              <span>Thay ảnh</span>
                            </button>
                          )}
                      </div>

                      {displayedAttachments.length > 0 ? (
                        <div className="space-y-2.5">
                          {displayedAttachments.map((att) => {
                            const isImg =
                              att.fileType === "image" ||
                              att.fileUrl.match(
                                /\.(jpg|jpeg|png|webp|gif|svg)/i,
                              );
                            const resolvedUrl = resolveAttachmentUrl(
                              att.fileUrl,
                            );
                            const descMatch = att.description?.match(
                              /Loại ảnh:\s*([A-Z_]+)\s*•\s*Độ tin cậy:\s*(.+)/,
                            );
                            const taskMeta = selectedTask
                              ? verifiedImageMetaRef.current.get(
                                  selectedTask.labTaskId,
                                )
                              : undefined;
                            const imageType =
                              descMatch?.[1] ||
                              (isImg ? taskMeta?.imageType : undefined);
                            const confidenceLabel =
                              descMatch?.[2]?.trim() ||
                              (isImg ? taskMeta?.confidenceLabel : undefined);

                            if (isImg) {
                              return (
                                <div
                                  key={att.attachmentId}
                                  className="p-3 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row gap-4"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewModalUrl(resolvedUrl)
                                    }
                                    className="relative group w-full sm:w-40 h-40 rounded-xl overflow-hidden bg-slate-950 border border-slate-200 shrink-0 cursor-pointer p-0"
                                    title="Bấm để xem ảnh cỡ lớn"
                                  >
                                    <img
                                      src={resolvedUrl}
                                      alt={
                                        att.description ||
                                        "Ảnh xét nghiệm đã xác thực"
                                      }
                                      className="w-full h-full object-contain"
                                    />
                                    <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold flex items-center gap-1">
                                      <Eye className="w-3 h-3" /> Phóng to
                                    </span>
                                  </button>
                                  <div className="flex-1 flex flex-col justify-center gap-2 min-w-0">
                                    {imageType && (
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                                          Loại ảnh: {imageType}
                                        </span>
                                        {confidenceLabel && (
                                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-bold">
                                            Độ tin cậy: {confidenceLabel}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {!imageType && (
                                      <p className="font-bold text-slate-800 text-xs">
                                        {att.description ||
                                          "Ảnh kết quả xét nghiệm"}
                                      </p>
                                    )}
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      {att.uploadedAt
                                        ? new Date(
                                            att.uploadedAt,
                                          ).toLocaleString("vi-VN")
                                        : "Đã đính kèm"}
                                    </span>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                key={att.attachmentId}
                                className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-xl transition-all"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                                    <FileText className="w-4 h-4 text-blue-600" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-900 truncate text-[11px]">
                                      {att.description || "Tệp kết quả PDF"}
                                    </p>
                                    <span className="text-[10px] text-slate-400 font-mono block">
                                      {att.uploadedAt
                                        ? new Date(
                                            att.uploadedAt,
                                          ).toLocaleString("vi-VN")
                                        : "Đã đính kèm"}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewModalUrl(resolvedUrl)
                                    }
                                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer border-none shadow-2xs"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Xem tệp</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl text-slate-400 italic text-[11px] flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            Chưa có tệp đính kèm hoặc phiếu in máy cho kết quả
                            này.
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          <div className="p-8 text-center text-slate-400">
            Không tìm thấy thông tin kết quả
          </div>
        )}
      </Modal>

      {/* MODAL 3: TỔNG KẾT ĐỐI SOÁT CHỈ SỐ XÉT NGHIỆM VÀ NGƯỠNG SAU KHI LƯU */}
      {alertSummary && (
        <Modal
          isOpen={isAlertSummaryModalOpen}
          onClose={() => setIsAlertSummaryModalOpen(false)}
          title="Tổng kết đối soát chỉ số xét nghiệm & Ngưỡng sinh học"
          subtitle={`Ca: ${alertSummary.task.orderItem?.testType?.testName || "Xét nghiệm"} • Bệnh nhân: ${
            alertSummary.task.orderItem?.order?.encounter?.patient?.fullName ||
            "N/A"
          } (Mã BN: ${alertSummary.task.orderItem?.order?.encounter?.patient?.patientCode || "N/A"})`}
          maxWidth="4xl"
          footer={
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Dữ liệu đã được lưu chính thức vào bệnh án điện tử EMR
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAlertSummaryModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 font-bold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Đóng lại
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAlertSummaryModalOpen(false);
                    if (isEcgTask(alertSummary.task)) {
                      setEcgViewTaskId(alertSummary.task.labTaskId);
                      setIsEcgResultModalOpen(true);
                    } else {
                      handleViewResult(alertSummary.task);
                    }
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 cursor-pointer border-none"
                >
                  {isEcgTask(alertSummary.task) ? (
                    <>
                      <Activity className="w-4 h-4" />
                      <span>Xem sóng ECG</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>Xem phiếu kết quả EMR</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            {/* Thẻ thống kê nhanh */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] text-slate-500 font-bold uppercase">
                  Tổng số chỉ số
                </div>
                <div className="text-xl font-extrabold text-slate-800 mt-0.5">
                  {alertSummary.totalParameters}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Thông số kỹ thuật đo đạc
                </div>
              </div>

              <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <div className="text-[10px] text-emerald-700 font-bold uppercase">
                  Trong ngưỡng chuẩn
                </div>
                <div className="text-xl font-extrabold text-emerald-700 mt-0.5">
                  {alertSummary.totalParameters - alertSummary.abnormalCount}
                </div>
                <div className="text-[10px] text-emerald-600 mt-0.5">
                  Chỉ số an toàn bình thường
                </div>
              </div>

              <div
                className={`p-3 rounded-xl border ${
                  alertSummary.abnormalCount > 0
                    ? "bg-rose-50/80 border-rose-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div
                  className={`text-[10px] font-bold uppercase ${
                    alertSummary.abnormalCount > 0
                      ? "text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  Vượt ngưỡng cảnh báo
                </div>
                <div
                  className={`text-xl font-extrabold mt-0.5 ${
                    alertSummary.abnormalCount > 0
                      ? "text-rose-700"
                      : "text-slate-800"
                  }`}
                >
                  {alertSummary.abnormalCount}
                </div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    alertSummary.abnormalCount > 0
                      ? "text-rose-600 font-bold"
                      : "text-slate-400"
                  }`}
                >
                  {alertSummary.abnormalCount > 0
                    ? "Cần Bác sĩ chú ý đặc biệt"
                    : "Không có bất thường"}
                </div>
              </div>
            </div>

            {/* Thông điệp đánh giá */}
            {alertSummary.abnormalCount > 0 ? (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-extrabold text-rose-800 text-xs">
                    Cảnh báo: Có {alertSummary.abnormalCount} chỉ số xét nghiệm
                    lệch khỏi ngưỡng tham chiếu sinh học!
                  </div>
                  <div className="text-[11px] text-rose-700">
                    Hệ thống đã tự động lưu dấu cảnh báo bất thường vào hồ sơ
                    EMR để hỗ trợ Bác sĩ khám ra quyết định lâm sàng chính xác.
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="font-bold">
                  Hoàn hảo! Toàn bộ {alertSummary.totalParameters} chỉ số đo đạc
                  đều nằm trong ngưỡng sinh học tiêu chuẩn.
                </span>
              </div>
            )}

            {/* Bảng chi tiết từng thông số và ngưỡng */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Chỉ số xét nghiệm</th>
                    <th className="p-2.5">Kết quả đo</th>
                    <th className="p-2.5">Đơn vị</th>
                    <th className="p-2.5">Khoảng chuẩn (Value Range)</th>
                    <th className="p-2.5">Đánh giá ngưỡng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {alertSummary.items.map((item) => (
                    <tr
                      key={item.parameterId}
                      className={item.isAbnormal ? "bg-rose-50/40" : ""}
                    >
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900">
                          {item.parameterName}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {item.parameterCode}
                        </div>
                      </td>
                      <td className="p-2.5 font-mono font-bold text-slate-900">
                        <span
                          className={
                            item.isAbnormal
                              ? "text-rose-700 font-extrabold"
                              : "text-blue-900"
                          }
                        >
                          {item.measuredValue}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-500 font-mono text-[11px]">
                        {item.unit}
                      </td>
                      <td className="p-2.5 text-slate-600 text-[11px] font-mono">
                        {item.rangeMin !== undefined &&
                        item.rangeMax !== undefined ? (
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                            {item.rangeMin} – {item.rangeMax}
                          </span>
                        ) : item.rangeMin !== undefined ? (
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                            &ge; {item.rangeMin}
                          </span>
                        ) : item.rangeMax !== undefined ? (
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-semibold">
                            &le; {item.rangeMax}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">
                            Bình thường
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        {item.isAbnormal ? (
                          item.riskLevel === "critical" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                              <ShieldAlert className="w-3 h-3 text-rose-600" />
                              <span>Báo động đỏ (Critical)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              <span>{item.deviationText}</span>
                            </span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Bình thường</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Hình ảnh / Tệp đính kèm đã lưu */}
            {alertSummary.attachments && alertSummary.attachments.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  <span>
                    Hình ảnh / Tệp đính kèm đã lưu ({alertSummary.attachments.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {alertSummary.attachments.map((att) => {
                    const resolvedUrl = resolveAttachmentUrl(
                      (att as any).accessUrl || att.fileUrl,
                    );
                    const isImg =
                      att.fileType === "image" ||
                      /\.(jpg|jpeg|png|webp|gif|svg)(\?|$)/i.test(resolvedUrl);
                    return (
                      <div
                        key={att.attachmentId}
                        className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col"
                      >
                        {isImg ? (
                          <button
                            type="button"
                            onClick={() => setPreviewModalUrl(resolvedUrl)}
                            className="relative group w-full h-40 bg-slate-900/95 flex items-center justify-center overflow-hidden cursor-pointer border-none p-0"
                            title="Bấm để phóng to ảnh"
                          >
                            <img
                              src={resolvedUrl}
                              alt={att.description || "Ảnh kết quả xét nghiệm"}
                              className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform"
                            />
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold flex items-center gap-1">
                              <Eye className="w-3 h-3" />
                              Phóng to
                            </span>
                          </button>
                        ) : (
                          <div className="p-3 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-700 truncate">
                              {att.description || "Tệp đính kèm"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreviewModalUrl(resolvedUrl)}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer border-none shrink-0"
                            >
                              Xem tệp
                            </button>
                          </div>
                        )}
                        {isImg && att.description && (
                          <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 border-t border-slate-200 truncate">
                            {att.description}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* MODAL PHÓNG TO / XEM TỆP ĐÍNH KÈM / PHIẾU IN KẾT QUẢ MÁY */}
      {previewModalUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl text-white">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-extrabold flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-400" />
                <span>Xem tệp đính kèm / Phiếu in kết quả máy</span>
              </h4>
              <div className="flex items-center gap-2">
                <a
                  href={previewModalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors no-underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở tab mới</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewModalUrl(null)}
                  className="text-slate-400 hover:text-white p-1 rounded-full hover:bg-slate-800 transition-colors cursor-pointer border-none bg-transparent"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-black/40 min-h-[300px]">
              {(() => {
                const cleanUrl = previewModalUrl.split("?")[0].split("#")[0];
                if (/\.pdf$/i.test(cleanUrl)) {
                  return (
                    <iframe
                      src={previewModalUrl}
                      title="Xem tệp PDF kết quả cận lâm sàng"
                      className="w-full h-[72vh] rounded-xl bg-white border border-slate-700"
                    />
                  );
                }
                if (
                  previewModalUrl.startsWith("blob:") ||
                  previewModalUrl.startsWith("data:image/") ||
                  /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(cleanUrl)
                ) {
                  return (
                    <img
                      src={previewModalUrl}
                      alt="Tệp kết quả cận lâm sàng"
                      className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg border border-slate-800"
                    />
                  );
                }
                return (
                  <div className="text-center space-y-3 p-8">
                    <FileText className="w-12 h-12 mx-auto text-indigo-400" />
                    <p className="text-xs text-slate-300">
                      Tệp tài liệu (PDF / Báo cáo xuất từ máy)
                    </p>
                    <a
                      href={previewModalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors no-underline"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Tải về hoặc Xem trong tab mới</span>
                    </a>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal Báo cáo sự cố nhiệm vụ (Lab Staff - Hình 3.62) */}
      <ReportExceptionModal
        isOpen={!!exceptionModalTask}
        task={exceptionModalTask}
        onClose={() => setExceptionModalTask(null)}
        onToast={(type, msg) =>
          showToast(msg, type === "warning" ? "info" : type)
        }
        onSuccess={(updated) => {
          setAllTasks((prev) =>
            prev.map((t) =>
              t.id === updated.id || t.labTaskId === updated.labTaskId
                ? updated
                : t,
            ),
          );
          if (
            selectedTask?.id === updated.id ||
            selectedTask?.labTaskId === updated.labTaskId
          ) {
            setIsInputModalOpen(false);
          }
        }}
      />

      {/* Modal Ký số kết quả xét nghiệm EMR (POST /lab-results/:id/sign) */}
      {pendingSign && (
        <Modal
          isOpen={!!pendingSign}
          onClose={() => {
            if (!isSigningResult) {
              setPendingSign(null);
              setSignPassword("");
              setSignError(null);
            }
          }}
          title="Ký số xác nhận kết quả EMR"
          subtitle={`Bệnh nhân: ${pendingSign.task.orderItem?.order?.encounter?.patient?.fullName || "N/A"} • ${pendingSign.task.orderItem?.testType?.testName || "Xét nghiệm"}`}
          maxWidth="md"
          footer={
            <>
              <button
                type="button"
                disabled={isSigningResult}
                onClick={() => {
                  setPendingSign(null);
                  setSignPassword("");
                  setSignError(null);
                }}
                className="px-4 py-2 border border-slate-200 text-slate-600 font-bold rounded-xl text-xs hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Để sau (giữ bản nháp)
              </button>
              <button
                type="submit"
                form="lab-result-sign-form"
                disabled={isSigningResult || !signPassword.trim()}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSigningResult ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang ký số...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Xác nhận &amp; Ký số EMR</span>
                  </>
                )}
              </button>
            </>
          }
        >
          <form
            id="lab-result-sign-form"
            onSubmit={handleConfirmSign}
            className="space-y-4 text-xs text-slate-700"
          >
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  {pendingSign.summary
                    ? `Kết quả đã lưu & hoàn tất kiểm tra (${pendingSign.summary.totalParameters} chỉ số)`
                    : "Kết quả đã hoàn tất kiểm tra — sẵn sàng ký số chốt EMR"}
                </span>
              </div>
              <p className="text-[11px] text-blue-800">
                Nhập lại mật khẩu tài khoản KTV để ký số chốt kết quả chính thức
                (sau khi ký sẽ khóa chỉnh sửa và gửi về Bác sĩ).
              </p>
            </div>

            {signError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="text-[11px] font-semibold">{signError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="lab-sign-password"
                className="block font-extrabold text-slate-800 text-xs"
              >
                Mật khẩu tài khoản KTV (*):
              </label>
              <input
                id="lab-sign-password"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={signPassword}
                disabled={isSigningResult}
                onChange={(e) => {
                  setSignPassword(e.target.value);
                  if (signError) setSignError(null);
                }}
                placeholder="Nhập mật khẩu đăng nhập của bạn..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600 bg-white"
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Drawer: Chi tiết tiến trình sự cố nhiệm vụ */}
      <ExceptionTimelineDrawer
        isOpen={!!timelineDrawerTask}
        task={timelineDrawerTask}
        onClose={() => setTimelineDrawerTask(null)}
      />

      {ecgUploadTask && (
        <EcgUploadForm
          open
          onClose={() => setEcgUploadTask(null)}
          taskId={ecgUploadTask.labTaskId}
          onUploaded={() => {
            const uploadedTaskId = ecgUploadTask.labTaskId;
            setEcgUploadTask(null);
            setEcgViewTaskId(uploadedTaskId);
            setIsEcgResultModalOpen(true);
            fetchTasks(true);
            window.dispatchEvent(new CustomEvent("lab-tasks-updated"));
          }}
        />
      )}

      {(() => {
        const ecgViewTask = ecgViewTaskId
          ? allTasks.find((t) => t.labTaskId === ecgViewTaskId)
          : undefined;
        const isEcgCompleted = ecgViewTask?.status === "completed";
        const canCompleteEcg = Boolean(
          ecgViewTask && !isEcgCompleted && isTaskInAssignedRoom(ecgViewTask),
        );
        return (
          <Modal
            isOpen={isEcgResultModalOpen}
            onClose={() => {
              setIsEcgResultModalOpen(false);
              setEcgViewTaskId(null);
              fetchTasks(true);
            }}
            title="Điện tâm đồ & ECG Anomaly"
            subtitle={
              isEcgCompleted
                ? "Hồ sơ đã hoàn tất & ký số (Chỉ xem)"
                : "Xem kết quả, tải lên bản ghi mới nếu cần thay đổi hoặc bấm Hoàn tất để chốt EMR"
            }
            maxWidth="6xl"
            footer={
              <div className="flex items-center justify-between w-full">
                <div className="text-[11px] text-slate-500">
                  {isEcgCompleted
                    ? "Ca ECG đã hoàn tất & ký số — không thể chỉnh sửa."
                    : "Có thể sửa trực tiếp kết luận tổng quát hoặc tải lại bản ghi ECG trước khi bấm Hoàn tất."}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEcgResultModalOpen(false);
                      setEcgViewTaskId(null);
                      fetchTasks(true);
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer border-none"
                  >
                    Đóng
                  </button>
                  {canCompleteEcg && ecgViewTask && (
                    <button
                      type="button"
                      disabled={isSavingEcgConclusion}
                      onClick={async () => {
                        const saved =
                          !ecgViewResult ||
                          ecgConclusionDraft.trim() !==
                            (ecgViewResult.overallConclusion || "").trim()
                            ? await handleSaveEcgConclusion(
                                ecgViewTask.labTaskId,
                              )
                            : ecgViewResult;
                        if (!saved) return;
                        setIsEcgResultModalOpen(false);
                        setEcgViewTaskId(null);
                        await handleInitiateSign(ecgViewTask, saved);
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs cursor-pointer border-none flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                      {isSavingEcgConclusion ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>Hoàn tất &amp; Ký số</span>
                    </button>
                  )}
                </div>
              </div>
            }
          >
            <div className="space-y-4">
              {(ecgViewResult || canCompleteEcg) && (
                <div className="space-y-3">
                  {ecgViewResult && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            Trạng thái kết quả
                          </div>
                          <div
                            className={`text-xs font-extrabold uppercase mt-0.5 ${
                              ecgViewResult.resultStatus === "final"
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }`}
                          >
                            {ecgViewResult.resultStatus === "final"
                              ? "FINAL • Đã hoàn tất & ký số"
                              : ecgViewResult.resultStatus === "corrected"
                                ? "CORRECTED • Đã đính chính"
                                : "PRELIMINARY • Kết quả tạm"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Thời gian cập nhật
                        </div>
                        <div className="text-xs font-bold text-slate-800 mt-0.5 tabular-nums">
                          {new Date(
                            ecgViewResult.signedAt ||
                              ecgViewResult.updatedAt ||
                              ecgViewResult.completedAt ||
                              ecgViewResult.resultedAt ||
                              ecgViewResult.createdAt,
                          ).toLocaleString("vi-VN")}
                        </div>
                      </div>
                    </div>
                  )}

                  {canCompleteEcg && ecgViewTask ? (
                    <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider">
                          Kết luận tổng quát / Ghi chú:
                        </label>
                        <button
                          type="button"
                          disabled={
                            isSavingEcgConclusion || !ecgConclusionDraft.trim()
                          }
                          onClick={() =>
                            void handleSaveEcgConclusion(ecgViewTask.labTaskId)
                          }
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer border-none disabled:opacity-50"
                        >
                          {isSavingEcgConclusion ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          <span>
                            {isSavingEcgConclusion ? "Đang lưu..." : "Lưu kết luận"}
                          </span>
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={ecgConclusionDraft}
                        onChange={(e) => setEcgConclusionDraft(e.target.value)}
                        placeholder="Nhập kết luận tổng quát / nhận xét của KTV về sóng ECG..."
                        className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs text-slate-800 font-medium outline-none focus:border-blue-500 resize-y"
                      />
                    </div>
                  ) : (
                    ecgViewResult?.overallConclusion && (
                      <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-1">
                        <div className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider">
                          Kết luận tổng quát / Ghi chú:
                        </div>
                        <div className="text-xs text-slate-800 font-medium whitespace-pre-wrap leading-relaxed">
                          {ecgViewResult.overallConclusion}
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              <EcgWorkspacePage
                key={ecgViewTaskId || "ecg-workspace"}
                defaultMode="anomaly"
                initialTaskId={ecgViewTaskId ?? undefined}
                initialTasks={allTasks}
                encounterId={
                  ecgViewTask?.orderItem?.order?.encounter?.encounterId
                }
                hideTaskSelector
                dateFilterMode={dateFilterMode}
                customDate={customDate}
                readOnly={isEcgCompleted}
              />
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};
