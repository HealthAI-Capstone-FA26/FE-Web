import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Droplets,
  History,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { TimelineEvent } from '../../../services/doctor/case-timeline.service';
import type { PostTestTimelineResponse } from '../../../services/doctor/post-test-consultation.service';
import { formatAllergySummary } from '../../../services/patient/patient-allergy.service';
import {
  buildIndexedEvents,
  calculateAgeLabel,
  EMR_FILTER_TABS,
  filterAndSortEvents,
  formatEncounterStatus,
  groupEventsByDate,
  type EmrFilterGroup,
  type EmrSortOrder,
} from '../emrTimeline.utils';
import { EmrTimelineEvent } from './EmrTimelineEvent';
import { EmrTimelineSummary } from './EmrTimelineSummary';

interface EmrTimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PostTestTimelineResponse | null;
  isLoading: boolean;
  errorMessage?: string | null;
  lastUpdatedAt?: Date | null;
  onRefresh: () => void;
  onViewLabDetail: (event: TimelineEvent) => void;
}

function getInitials(name?: string): string {
  if (!name) return 'BN';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function formatGenderVi(gender?: string): string | null {
  if (!gender) return null;
  const g = gender.toLowerCase();
  if (g === 'male' || g === 'nam' || g === 'm') return 'Nam';
  if (g === 'female' || g === 'nữ' || g === 'f') return 'Nữ';
  return gender;
}

export const EmrTimelineModal: React.FC<EmrTimelineModalProps> = ({
  isOpen,
  onClose,
  data,
  isLoading,
  errorMessage = null,
  lastUpdatedAt = null,
  onRefresh,
  onViewLabDetail,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [filterGroup, setFilterGroup] = useState<EmrFilterGroup>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<EmrSortOrder>('desc');
  const [forceExpanded, setForceExpanded] = useState<boolean | null>(true);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; caption?: string } | null>(null);

  // Khoá scroll body + focus trap + ESC
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (lightbox) {
          setLightbox(null);
        } else {
          onClose();
        }
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose, lightbox]);

  const indexedEvents = useMemo(() => buildIndexedEvents(data?.timeline ?? []), [data?.timeline]);

  const filteredEvents = useMemo(
    () => filterAndSortEvents(indexedEvents, filterGroup, searchQuery, sortOrder),
    [indexedEvents, filterGroup, searchQuery, sortOrder],
  );

  const dateGroups = useMemo(() => groupEventsByDate(filteredEvents), [filteredEvents]);

  const handleJumpToEvent = useCallback(
    (eventKey: string) => {
      setFilterGroup('all');
      setSearchQuery('');
      setForceExpanded(true);
      setHighlightedKey(eventKey);
      window.setTimeout(() => {
        const el = document.getElementById(`emr-event-${eventKey}`);
        el?.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth', block: 'center' });
      }, 60);
      window.setTimeout(() => setHighlightedKey(null), 2200);
    },
    [shouldReduceMotion],
  );

  const patient = data?.patient;
  const encounter = data?.encounter;
  const activeAllergies = (data?.allergies ?? []).filter(
    (a) => !a.status || a.status.toLowerCase() === 'active',
  );
  const medicalHistories = data?.medicalHistories ?? [];
  const statusMeta = formatEncounterStatus(encounter?.status);
  const ageLabel = calculateAgeLabel(patient?.dateOfBirth);
  const genderLabel = formatGenderVi(patient?.gender);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="emr-timeline-modal-title"
        >
          {/* Overlay */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
          />

          {/* Modal container */}
          <motion.div
            ref={dialogRef}
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={
              shouldReduceMotion
                ? { duration: 0.1 }
                : { type: 'spring', stiffness: 320, damping: 28 }
            }
            className="relative z-10 w-full max-w-6xl h-full sm:h-[90vh] sm:rounded-3xl bg-white/95 backdrop-blur-xl border border-slate-200/80 shadow-xl shadow-slate-900/10 flex flex-col overflow-hidden"
          >
            {/* 1. Header cố định (sticky) */}
            <header className="shrink-0 px-4 sm:px-6 py-4 bg-white/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0">
                  {getInitials(patient?.fullName)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      id="emr-timeline-modal-title"
                      className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate"
                    >
                      {patient?.fullName || 'Tiến trình bệnh án điện tử'}
                    </h2>
                    {patient?.bloodType && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <Droplets className="w-3 h-3" />
                        <span>Nhóm máu {patient.bloodType}</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    {patient?.patientCode && (
                      <span className="font-semibold text-slate-700">{patient.patientCode}</span>
                    )}
                    {encounter?.encounterCode && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-slate-700">{encounter.encounterCode}</span>
                      </>
                    )}
                    {(ageLabel || genderLabel) && (
                      <>
                        <span>•</span>
                        <span>{[genderLabel, ageLabel].filter(Boolean).join(', ')}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {encounter?.status && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusMeta.cls}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
                {encounter?.doctor?.fullName && (
                  <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/80">
                    <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {encounter.doctor.title ? `${encounter.doctor.title} ` : ''}
                      {encounter.doctor.fullName}
                    </span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
                  <span>Cập nhật</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                  title="In hoặc xuất PDF bệnh án"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In / PDF</span>
                </button>

                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng tiến trình bệnh án"
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* 2. Dải cảnh báo y khoa (Dị ứng & Tiền sử bệnh) */}
            {(activeAllergies.length > 0 || medicalHistories.length > 0) && (
              <div className="shrink-0 px-4 sm:px-6 py-2.5 bg-slate-50/90 border-b border-slate-200/70 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {activeAllergies.map((al) => (
                  <span
                    key={al.allergyId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span>
                      Dị ứng: {formatAllergySummary(al.allergenName)}
                      {al.severity ? ` (${al.severity})` : ''}
                    </span>
                  </span>
                ))}
                {medicalHistories.map((mh) => (
                  <span
                    key={mh.historyId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0"
                  >
                    <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Tiền sử: {mh.conditionName}
                      {mh.diagnosedYear ? ` (${mh.diagnosedYear})` : ''}
                    </span>
                  </span>
                ))}
              </div>
            )}

            {/* 3. Thanh lọc (Filter bar) */}
            <div className="shrink-0 px-4 sm:px-6 py-3 bg-white border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {EMR_FILTER_TABS.map((tab) => {
                  const active = filterGroup === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterGroup(tab.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm chỉ số, chẩn đoán, thuốc..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  <ArrowDownUp className="w-3.5 h-3.5 text-blue-600" />
                  <span>{sortOrder === 'desc' ? 'Mới nhất' : 'Cũ nhất'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setForceExpanded((prev) => (prev === false ? true : false))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  {forceExpanded === false ? (
                    <>
                      <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500" />
                      <span>Mở rộng tất cả</span>
                    </>
                  ) : (
                    <>
                      <ChevronsDownUp className="w-3.5 h-3.5 text-slate-500" />
                      <span>Thu gọn tất cả</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 4. Thân modal — 2 cột */}
            <div className="flex-1 min-h-0 bg-slate-50/70 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Mobile accordion Tóm tắt */}
              <div className="lg:hidden border-b border-slate-200/80 bg-white px-4 py-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSummaryOpen((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-extrabold text-slate-800 cursor-pointer"
                >
                  <span>Tóm tắt ca khám ({indexedEvents.length} sự kiện)</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform ${
                      mobileSummaryOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileSummaryOpen && (
                  <div className="pt-3 max-h-72 overflow-y-auto custom-scrollbar">
                    <EmrTimelineSummary items={indexedEvents} onJumpToEvent={handleJumpToEvent} />
                  </div>
                )}
              </div>

              {/* Cột trái (~70% -> 8/12) Timeline dọc */}
              <div className="lg:col-span-8 h-full overflow-y-auto custom-scrollbar px-4 sm:px-6 py-5">
                {isLoading ? (
                  <div className="space-y-4">
                    {[0, 1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-2.5 animate-pulse"
                      >
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-12 rounded-full bg-slate-200" />
                          <div className="h-4 w-28 rounded-full bg-slate-200" />
                        </div>
                        <div className="h-4 w-3/4 rounded bg-slate-200" />
                        <div className="h-3 w-1/2 rounded bg-slate-100" />
                      </div>
                    ))}
                  </div>
                ) : errorMessage ? (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center space-y-3">
                    <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
                    <div className="text-sm font-bold text-rose-900">{errorMessage}</div>
                    <button
                      type="button"
                      onClick={onRefresh}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Thử lại</span>
                    </button>
                  </div>
                ) : dateGroups.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-10 text-center space-y-2">
                    <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-bold text-slate-600">
                      {indexedEvents.length === 0
                        ? 'Chưa có sự kiện nào trong bệnh án của ca khám này'
                        : 'Không tìm thấy sự kiện nào khớp bộ lọc hiện tại'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {dateGroups.map((group) => (
                      <div key={group.dateKey} className="space-y-3">
                        <div className="sticky top-0 z-10 py-1 bg-slate-50/95 backdrop-blur-xs">
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-white border border-slate-200 text-slate-600 shadow-2xs">
                            {group.dateLabel}
                          </span>
                        </div>

                        <div className="relative ml-3.5 space-y-4">
                          {/* Trục timeline gradient */}
                          <div
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-0.5 bg-gradient-to-b from-blue-300 via-slate-200 to-transparent"
                          />
                          {group.items.map((item, idx) => (
                            <EmrTimelineEvent
                              key={item.key}
                              item={item}
                              index={idx}
                              forceExpanded={forceExpanded}
                              highlighted={highlightedKey === item.key}
                              onViewLabDetail={onViewLabDetail}
                              onOpenImageLightbox={(url, caption) => setLightbox({ url, caption })}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cột phải (~30% -> 4/12, sticky) Tóm tắt ca khám */}
              <aside className="hidden lg:block lg:col-span-4 h-full overflow-y-auto custom-scrollbar border-l border-slate-200/80 bg-slate-50/50 p-4">
                <EmrTimelineSummary items={indexedEvents} onJumpToEvent={handleJumpToEvent} />
              </aside>
            </div>

            {/* 5. Footer */}
            <footer className="shrink-0 px-4 sm:px-6 py-3 bg-white border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
              <span className="tabular-nums">
                {lastUpdatedAt
                  ? `Cập nhật lần cuối ${lastUpdatedAt.toLocaleTimeString('vi-VN')}`
                  : 'Dữ liệu đồng bộ theo ca khám'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition cursor-pointer"
              >
                Đóng
              </button>
            </footer>
          </motion.div>

          {/* Image Lightbox */}
          {lightbox && (
            <div
              onClick={() => setLightbox(null)}
              className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
            >
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Đóng ảnh phóng to"
                className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={lightbox.url}
                alt={lightbox.caption || 'Ảnh đính kèm'}
                onClick={(e) => e.stopPropagation()}
                className="max-w-full max-h-[82vh] rounded-2xl shadow-2xl object-contain"
              />
              {lightbox.caption && (
                <p className="mt-3 text-xs text-white/90 font-medium">{lightbox.caption}</p>
              )}
            </div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
};
