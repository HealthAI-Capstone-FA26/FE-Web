/**
 * Chuẩn hoá tên dịch vụ hiển thị trên UI:
 * rút gọn "Điện tâm đồ 12 chuyển đạo lúc nghỉ (Resting 12-lead ECG)" thành "Điện tâm đồ".
 */
export function formatServiceName(name?: string | null): string {
  if (!name) return '';
  if (/điện tâm đồ.*(12 chuyển đạo|resting|lúc nghỉ)/i.test(name)) {
    return 'Điện tâm đồ';
  }
  return name;
}
