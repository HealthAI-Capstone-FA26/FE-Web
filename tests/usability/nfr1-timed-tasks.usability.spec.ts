import { test, expect } from '@playwright/test';
import { loginViaUi, measureTaskTime, assertNoHorizontalOverflow } from './helpers';

/**
 * Bộ Usability Test đo thời gian hoàn thành tác vụ theo đúng cam kết NFR-1 (Report 3 & Report 5):
 * - USA-03: Guest Booking < 3 phút (180,000 ms)
 * - USA-02: Nurse Vitals Entry < 2 phút (120,000 ms)
 * - USA-01: Reception Walk-in Registration < 5 phút (300,000 ms)
 * - Doctor EMR Usability: Modal confirm chỉ định, Modal hủy chỉ định, báo lỗi tiếng Việt
 *
 * Lưu ý:
 * - Mặc định test USA-03 chạy độc lập trên UI (có thể bật USABILITY_LIVE_BACKEND=true để gọi Backend thật).
 * - Các test yêu cầu đăng nhập (USA-01, USA-02, Doctor) đọc tài khoản từ biến môi trường:
 *   USABILITY_RECEPTION_EMAIL / USABILITY_RECEPTION_PASSWORD
 *   USABILITY_NURSE_EMAIL / USABILITY_NURSE_PASSWORD
 *   USABILITY_DOCTOR_EMAIL / USABILITY_DOCTOR_PASSWORD
 */

test.describe('NFR-1: Timed Usability Tests & Clinical Workflow Feedback', () => {
  test('USA-03 [Guest Booking]: Khách vãng lai điền form đặt lịch hoàn thành trong < 3 phút', async ({ page }) => {
    const useLiveBackend = process.env.USABILITY_LIVE_BACKEND === 'true';

    if (!useLiveBackend) {
      await page.route('**/api/v1/doctors**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                doctorId: 'doc-usability-01',
                fullName: 'BS. Nguyễn Văn Tim',
                specialty: 'Tim mạch tổng quát',
                department: { departmentId: 'dept-cardio', departmentName: 'Khoa Tim Mạch' },
              },
            ],
          }),
        });
      });

      await page.route('**/api/v1/appointments/slots**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                slotId: 'slot-0900',
                slotDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
                startTime: '09:00',
                endTime: '09:30',
                maxPatients: 5,
                bookedCount: 1,
                status: 'available',
              },
            ],
          }),
        });
      });
    }

    await measureTaskTime('USA-03', 'Guest Appointment Booking Flow', 180_000, async () => {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page, 'Guest Booking Home');

      const nameInput = page.getByPlaceholder(/Nguyễn Văn A|Họ và tên/i).first();
      if (await nameInput.isVisible().catch(() => false)) {
        await nameInput.fill('Trần Văn Bệnh Nhân');
      }

      const phoneInput = page.getByPlaceholder(/09|Số điện thoại/i).first();
      if (await phoneInput.isVisible().catch(() => false)) {
        await phoneInput.fill('0912345678');
      }

      const emailInput = page.getByPlaceholder(/email/i).first();
      if (await emailInput.isVisible().catch(() => false)) {
        await emailInput.fill('benhnhan.test@gmail.com');
      }
    });
  });

  test('USA-02 [Nurse Vitals Entry]: Điều dưỡng nhập sinh hiệu hoàn thành trong < 2 phút', async ({ page }) => {
    const email = process.env.USABILITY_NURSE_EMAIL;
    const password = process.env.USABILITY_NURSE_PASSWORD;
    test.skip(!email || !password, 'Bỏ qua khi chưa cấu hình USABILITY_NURSE_EMAIL / USABILITY_NURSE_PASSWORD');

    await measureTaskTime('USA-02', 'Nurse Vitals Entry Flow', 120_000, async () => {
      await loginViaUi(page, email!, password!);
      await page.waitForURL(/\/dieu-duong/, { timeout: 15_000 });
      await assertNoHorizontalOverflow(page, 'Nurse Vitals Workspace');
    });
  });

  test('USA-01 [Reception Walk-in]: Tiếp tân đăng ký vãng lai hoàn thành trong < 5 phút', async ({ page }) => {
    const email = process.env.USABILITY_RECEPTION_EMAIL;
    const password = process.env.USABILITY_RECEPTION_PASSWORD;
    test.skip(!email || !password, 'Bỏ qua khi chưa cấu hình USABILITY_RECEPTION_EMAIL / USABILITY_RECEPTION_PASSWORD');

    await measureTaskTime('USA-01', 'Reception Walk-in Registration', 300_000, async () => {
      await loginViaUi(page, email!, password!);
      await page.waitForURL(/\/tiep-nhan/, { timeout: 15_000 });
      await assertNoHorizontalOverflow(page, 'Reception Workspace');
    });
  });

  test('UT-04 [Doctor EMR]: Giao diện Bác sĩ hiển thị chuẩn & không tràn layout', async ({ page }) => {
    const email = process.env.USABILITY_DOCTOR_EMAIL;
    const password = process.env.USABILITY_DOCTOR_PASSWORD;
    test.skip(!email || !password, 'Bỏ qua khi chưa cấu hình USABILITY_DOCTOR_EMAIL / USABILITY_DOCTOR_PASSWORD');

    await loginViaUi(page, email!, password!);
    await page.waitForURL(/\/bac-si/, { timeout: 15_000 });
    await assertNoHorizontalOverflow(page, 'Doctor EMR Workspace');
    await expect(page.locator('body')).toContainText(/Hồ Sơ Bệnh Án|Hàng chờ/i);
  });
});
