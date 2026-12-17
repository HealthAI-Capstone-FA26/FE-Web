import React, { useState, useMemo } from 'react';
import { Clock, RefreshCw, Loader2, ChevronUp, ChevronDown, Image as ImageIcon, ExternalLink, X } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import type { TimelineEvent } from '../../../services/doctor/case-timeline.service';
import { formatServiceName } from '../../../utils/serviceName';
import { buildIndexedEvents, type IndexedTimelineEvent } from '../emrTimeline.utils';
import { EmrTimelineEvent } from './EmrTimelineEvent';

interface EmrTimelineCardProps {
  encounterId?: string;
  timeline?: TimelineEvent[];
  isLoading?: boolean;
  lastUpdatedAt?: Date | null;
  onRefresh?: () => void;
  onViewLabDetail?: (event: TimelineEvent) => void;
  onOpenImageLightbox?: (url: string) => void;
  defaultCollapsed?: boolean;
}

export const EmrTimelineCard: React.FC<EmrTimelineCardProps> = ({
  encounterId,
  timeline = [],
  isLoading = false,
  lastUpdatedAt,
  onRefresh,
  onViewLabDetail,
  onOpenImageLightbox,
  defaultCollapsed = false,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const [selectedStep, setSelectedStep] = useState<IndexedTimelineEvent | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const indexedEvents = useMemo(() => buildIndexedEvents(timeline), [timeline]);

  const splitEvents = useMemo(() => {
    return indexedEvents.flatMap((item) => {
      if (
        (item.event.type === 'test_order' || item.event.type === 'diagnostic_order') &&
        Array.isArray(item.data.items) &&
        item.data.items.length >= 2
      ) {
        return item.data.items.map((subItem, subIdx) => {
          const subName = formatServiceName(
            subItem.service?.serviceName || subItem.testType?.testName || 'Xét nghiệm'
          );
          return {
            ...item,
            key: `${item.key}-sub-${subIdx}`,
            event: {
              ...item.event,
              summary: subName,
            },
            data: {
              ...item.data,
              items: [subItem],
              serviceName: subName,
              testName: subName,
            },
          };
        });
      }
      return [item];
    });
  }, [indexedEvents]);

  const updatedTimeText = lastUpdatedAt
    ? lastUpdatedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    : null;

  const handleOpenImage = (url: string) => {
    if (onOpenImageLightbox) {
      onOpenImageLightbox(url);
    } else {
      setPreviewUrl(url);
    }
  };

  const handleStepClick = (item: IndexedTimelineEvent) => {
    if (item.event.type === 'lab_result' || item.event.type === 'diagnostic_result') {
      if (onViewLabDetail) {
        onViewLabDetail(item.event);
      } else {
        setSelectedStep(item);
      }
      return;
    }

    if (item.event.type === 'test_order' || item.event.type === 'diagnostic_order') {
      const singleOrderItem = item.data.items?.[0];
      const targetOrderItemId = singleOrderItem?.orderItemId;
      const targetName = (
        singleOrderItem?.service?.serviceName ||
        singleOrderItem?.testType?.testName ||
        item.data.serviceName ||
        item.data.testName ||
        item.event.summary ||
        ''
      )
        .trim()
        .toLowerCase();

      const matchingResult = timeline.find((ev) => {
        if (ev.type !== 'lab_result' && ev.type !== 'diagnostic_result') return false;
        const evData = ev.data as Record<string, any> | undefined;
        if (targetOrderItemId && evData?.orderItemId === targetOrderItemId) return true;
        const evName = (
          evData?.serviceName ||
          evData?.testName ||
          evData?.testType?.testName ||
          ev.summary ||
          ''
        )
          .trim()
          .toLowerCase();
        return Boolean(targetName && evName && (evName.includes(targetName) || targetName.includes(evName)));
      });

      if (matchingResult) {
        if (onViewLabDetail) {
          onViewLabDetail(matchingResult);
        } else {
          const matchedIndexed = indexedEvents.find((i) => i.event === matchingResult);
          setSelectedStep(matchedIndexed || item);
        }
        return;
      }
    }

    setSelectedStep(item);
  };

  return (
    <>
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs space-y-3.5">
        <div className={`flex items-center justify-between gap-2 ${isCollapsed ? '' : 'border-b border-slate-100 pb-2.5'}`}>
          <div
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer select-none flex-1"
          >
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-extrabold tracking-tight text-slate-900 truncate uppercase">
                Tiến trình bệnh án điện tử (EMR)
              </h3>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {!encounterId
                  ? 'Chọn một ca khám để xem tiến trình'
                  : isLoading
                    ? 'Đang đồng bộ...'
                    : `${splitEvents.length} bước${updatedTimeText ? ` • Cập nhật ${updatedTimeText}` : ''}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {encounterId && !isCollapsed && onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                title="Cập nhật tiến trình EMR"
              >
                <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
                <span>Cập nhật</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer border-none"
              title={isCollapsed ? 'Mở Tiến trình bệnh án điện tử (EMR)' : 'Thu gọn Tiến trình bệnh án điện tử (EMR)'}
              aria-label={isCollapsed ? 'Mở Tiến trình EMR' : 'Thu gọn Tiến trình EMR'}
            >
              {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {!isCollapsed && (
          <>
            {!encounterId ? (
              <p className="text-xs text-slate-400 text-center py-4">Chưa chọn bệnh nhân.</p>
            ) : isLoading && splitEvents.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Đang tải tiến trình EMR...</span>
              </div>
            ) : splitEvents.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">Chưa có sự kiện nào trong tiến trình.</p>
            ) : (
              <div className="max-h-[540px] overflow-y-auto custom-scrollbar pl-5 pr-1 py-1">
                <div className="relative border-l-2 border-slate-200 space-y-2.5">
                  {splitEvents.map((item, idx) => (
                    <EmrTimelineEvent
                      key={item.key}
                      item={item}
                      index={idx}
                      forceExpanded={null}
                      defaultExpanded={false}
                      compactMode
                      onCardClick={() => handleStepClick(item)}
                      onViewLabDetail={(ev) => {
                        if (onViewLabDetail) {
                          onViewLabDetail(ev);
                        } else {
                          const found = indexedEvents.find((i) => i.event === ev);
                          setSelectedStep(found || item);
                        }
                      }}
                      onOpenImageLightbox={handleOpenImage}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal Chi tiết 1 Step trên EMR Timeline */}
      <Modal
        isOpen={Boolean(selectedStep)}
        onClose={() => setSelectedStep(null)}
        title="Chi Tiết Bước Trong Tiến Trình Bệnh Án (EMR)"
        subtitle={
          selectedStep?.event.occurredAt
            ? `Thời gian ghi nhận: ${new Date(selectedStep.event.occurredAt).toLocaleString('vi-VN')}`
            : undefined
        }
        maxWidth="2xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedStep(null)}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs rounded-xl cursor-pointer border-none"
          >
            Đóng
          </button>
        }
      >
        {selectedStep && (
          <div className="pl-5 py-1">
            <div className="relative border-l-2 border-slate-200">
              <EmrTimelineEvent
                item={selectedStep}
                index={0}
                forceExpanded={true}
                defaultExpanded={true}
                onViewLabDetail={(ev) => {
                  if (onViewLabDetail) {
                    setSelectedStep(null);
                    onViewLabDetail(ev);
                  }
                }}
                onOpenImageLightbox={handleOpenImage}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Fallback Lightbox if parent doesn't supply onOpenImageLightbox */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-700 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-white">
              <h4 className="text-xs font-extrabold flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <span>Xem tệp / hình ảnh cận lâm sàng</span>
              </h4>
              <div className="flex items-center gap-2">
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-[11px] font-bold text-slate-200 flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở tab mới</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewUrl(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer border-none bg-transparent"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-black/40">
              {previewUrl.match(/\.(jpg|jpeg|png|webp|gif|svg)/i) ? (
                <img src={previewUrl} alt="Kết quả" className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-lg" />
              ) : (
                <div className="text-center p-10 space-y-3 text-slate-300">
                  <p className="text-sm font-bold">Không thể xem trước định dạng tệp này trực tiếp</p>
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Tải về / Mở tệp trong tab mới</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
