# PROMPT — Chuyển "Tiến trình bệnh án điện tử" thành Nút + Modal EMR Timeline hiện đại

> Copy toàn bộ phần dưới (từ "VAI TRÒ") đưa cho AI/FE dev.

---

## 0. VAI TRÒ
Bạn là **Senior Frontend Engineer + UI/UX Designer** chuyên về phần mềm y tế (EMR). Nhiệm vụ: **thay khối "Tiến trình bệnh án điện tử" đang hiển thị trực tiếp (inline) trong trang Chẩn đoán bệnh bằng 1 nút bấm gọn; khi bấm sẽ mở Modal toàn màn hình/rộng với giao diện EMR hiện đại, đẹp mắt.**

Yêu cầu chung: TypeScript strict, **không dùng `any`** (hiện code cũ đang dùng `any` cho `event.data` / `obs` → hãy định kiểu lại), production-ready, a11y tốt.

---

## 1. BỐI CẢNH (BẮT BUỘC TUÂN THEO)
- Stack: React 19 + Vite + TypeScript, **TailwindCSS v4**, `lucide-react`, `motion` (`motion/react`), font Be Vietnam Pro. Không thêm framework UI khác.
- File hiện tại: `src/modules/doctor/DoctorDiagnosisView.tsx`, khối `{/* EMR Timeline View */}` (~dòng 957–1300+): header "Tiến trình bệnh án điện tử" + nút "Cập nhật" + danh sách dọc các event render bằng `if (event.type === ...)`.
- Service: `src/services/doctor/case-timeline.service.ts` → `caseTimelineService.getTimeline(encounterId)` trả `CaseTimelineResponse` gồm `encounter`, `patient`, `allergies`, `medicalHistories`, `timeline: TimelineEvent[]`.
- State đang có trong view: `timelineData`, `isLoadingTimeline`, `timelineCache` (ref), `fetchTimeline(encounterId, force)`, `activeEncounterId`. **Tái sử dụng, không viết lại logic fetch/cache.**
- Pattern modal tham khảo: `src/components/lab-exception/*Modal.tsx`, `ExceptionTimelineDrawer.tsx` (overlay + motion + đóng bằng ESC/click ngoài).
- Loại event (`TimelineEventType`): `chief_complaint`, `vital_sign_session`, `clinical_examination`, `test_order`, `diagnostic_order`, `lab_result`, `diagnostic_result`, `ecg_recording`, `ecg_ai_analysis`, `diagnosis`, `treatment_consultation`. **Giữ nguyên toàn bộ logic hiển thị của từng loại (kể cả bảng kết quả xét nghiệm, đính kèm ảnh, ECG, AI)** — chỉ đổi lớp trình bày.

---

## 2. THAY ĐỔI YÊU CẦU

### 2.1 Nút kích hoạt (thay cho khối inline)
Tại vị trí khối cũ, render **1 card/nút gọn** (không còn danh sách dài):
- Icon `Clock`/`History`, tiêu đề **"Tiến trình bệnh án điện tử"**, phụ đề: `"{N} sự kiện • Cập nhật lúc HH:mm"`.
- Badge số sự kiện + chấm xanh nhấp nháy nếu có kết quả CLS mới (completed) chưa xem.
- Nút chính gradient xanh (`from-blue-600 to-indigo-600`), icon `Maximize2`/`ExternalLink`, chữ **"Xem tiến trình EMR"**, hover nâng nhẹ + shadow.
- Disabled + tooltip khi chưa có `activeEncounterId`.
- Khi bấm: mở modal và gọi `fetchTimeline` nếu chưa có cache.

### 2.2 Modal EMR Timeline
Tạo component mới `src/modules/doctor/components/EmrTimelineModal.tsx` (+ tách `EmrTimelineEvent.tsx` render từng event).

Props gợi ý:
```ts
interface EmrTimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: CaseTimelineResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
}
```

**Layout (desktop ≥1024px): modal rộng `max-w-6xl`, cao `90vh`, bo `rounded-3xl`, nền kính `bg-white/95 backdrop-blur-xl`, overlay `bg-slate-900/50 backdrop-blur-sm`.**

1. **Header cố định (sticky):**
   - Trái: avatar chữ cái đầu bệnh nhân + `Họ tên`, `Mã BN • Mã LK`, tuổi/giới, nhóm máu.
   - Giữa/phải: badge trạng thái ca khám (màu theo status), bác sĩ phụ trách.
   - Phải: nút **Cập nhật** (icon xoay khi loading), nút **In/Xuất PDF** (tuỳ chọn, `window.print` với style print), nút **X đóng**.
2. **Dải cảnh báo y khoa (nếu có):** chip dị ứng màu đỏ (`allergies` active, kèm mức độ), chip tiền sử bệnh (`medicalHistories`) — cuộn ngang.
3. **Thanh lọc (filter bar):** pill-tabs theo nhóm: `Tất cả | Tiếp nhận & Sinh hiệu | Khám lâm sàng | Cận lâm sàng (Lab/ECG) | Chẩn đoán & Điều trị`; ô tìm kiếm nhanh trong nội dung; toggle sắp xếp **Mới nhất ↔ Cũ nhất**; nút "Thu gọn/Mở rộng tất cả".
4. **Thân modal — 2 cột (desktop), 1 cột (mobile):**
   - **Cột trái (rộng ~70%, cuộn riêng `custom-scrollbar`)**: Timeline dọc hiện đại:
     - Nhóm theo ngày (sticky date header: "Hôm nay", "Hôm qua", dd/MM/yyyy).
     - Mỗi event = **card bo `rounded-2xl`**, viền trái màu theo loại, node tròn có icon lucide riêng trên trục dọc gradient mờ.
     - Màu/Icon theo loại: tiếp nhận (blue, `ClipboardList`), sinh hiệu (emerald, `HeartPulse`), khám lâm sàng (purple, `Stethoscope`), chỉ định (indigo, `FlaskConical`), kết quả Lab (teal, `TestTube`), ECG (rose, `Activity`), AI (fuchsia, `Sparkles`), chẩn đoán (amber, `FileText`), tư vấn điều trị (cyan, `Pill`).
     - Card có header (giờ + tên bước + badge trạng thái), body tóm tắt, **collapsible chi tiết** (animate height bằng `motion`).
     - Chỉ số sinh hiệu/xét nghiệm bất thường: chip đỏ + mũi tên ↑/↓, bình thường: xám xanh. Kết quả Lab hiển thị bảng gọn: Tham số | Kết quả | Đơn vị | Cờ.
     - Đính kèm ảnh: thumbnail lưới, click mở lightbox.
   - **Cột phải (~30%, sticky) — "Tóm tắt ca khám":** card thống kê nhanh: số sự kiện theo loại, sinh hiệu mới nhất (HR, BP, SpO₂, Temp dạng mini-cards), danh sách CLS & trạng thái (✓ có KQ / ⏳ chờ), chẩn đoán gần nhất, nút nhảy nhanh tới event (scroll-to).
5. **Footer (tuỳ chọn):** "Cập nhật lần cuối HH:mm:ss" + nút Đóng.

### 2.3 Trạng thái & tương tác
- **Loading:** skeleton shimmer (3–4 card giả) thay vì chỉ spinner.
- **Empty:** minh hoạ icon + "Chưa có sự kiện nào trong bệnh án của ca khám này".
- **Error:** card đỏ nhạt + nút "Thử lại".
- Đóng bằng **ESC**, click overlay, nút X; **khóa scroll body** khi mở, trả focus về nút kích hoạt khi đóng (focus trap, `role="dialog"`, `aria-modal`, `aria-labelledby`).
- Animation: overlay fade, modal `scale 0.96→1 + y 12→0` (spring nhẹ), event card stagger `0.04s`.
- Responsive: mobile → modal full-screen, cột phải chuyển thành accordion "Tóm tắt" phía trên.
- Hỗ trợ `prefers-reduced-motion`.

### 2.4 Phong cách thẩm mỹ
- Palette: nền slate-50/white, nhấn blue-indigo; bo lớn 16–24px; shadow mềm (`shadow-xl shadow-slate-900/10`); viền `border-slate-200/70`.
- Typography: tiêu đề `font-extrabold tracking-tight`, nhãn nhỏ `text-[10px] uppercase tracking-wider text-slate-400`.
- Trục timeline: gradient `from-blue-300 via-slate-200 to-transparent`, node có ring + glow nhẹ theo màu loại.
- Không dùng emoji trong UI chính; dùng icon `lucide-react`.

---

## 3. CẤU TRÚC FILE CẦN TẠO/SỬA
| File | Việc |
|---|---|
| `src/modules/doctor/components/EmrTimelineModal.tsx` | Modal chính (header, filter, 2 cột, footer) |
| `src/modules/doctor/components/EmrTimelineEvent.tsx` | Render 1 event theo `type`, collapsible |
| `src/modules/doctor/components/EmrTimelineSummary.tsx` | Cột phải tóm tắt |
| `src/modules/doctor/emrTimeline.utils.ts` | Mapping type → {label, icon, color}, group theo ngày, filter, selector sinh hiệu mới nhất |
| `src/modules/doctor/DoctorDiagnosisView.tsx` | Xoá khối inline, thay bằng nút + `useState(isTimelineOpen)` + `<EmrTimelineModal />` |

## 4. TIÊU CHÍ NGHIỆM THU
1. Trang Chẩn đoán không còn danh sách timeline dài; chỉ còn 1 card/nút gọn.
2. Bấm nút → modal mở mượt, dữ liệu đúng ca khám đang chọn; đổi bệnh nhân khi modal đóng không rò dữ liệu cũ (kiểm `timelineData.encounter.encounterId === activeEncounterId`).
3. Mọi loại event cũ vẫn hiển thị đủ thông tin như trước (không mất dữ liệu CLS/ECG/AI).
4. Lọc, tìm kiếm, đảo thứ tự, thu gọn/mở rộng hoạt động.
5. ESC/overlay đóng, focus trap đúng, không scroll nền.
6. `npx tsc --noEmit` và `npm run build` **0 lỗi**, không còn `any` mới.
7. Không `git commit`/`push` tự động.
