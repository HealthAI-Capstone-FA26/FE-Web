import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow } from './helpers';

const VIEWPORTS = [
  { name: 'Desktop_1366x768', width: 1366, height: 768 },
  { name: 'Desktop_1920x1080', width: 1920, height: 1080 },
  { name: 'Tablet_Kiosk_1024x768', width: 1024, height: 768 },
];

const PUBLIC_ROUTES = [
  { path: '/', label: 'Trang chủ & Đặt lịch' },
  { path: '/kiosk', label: 'Kiosk lấy số thứ tự' },
  { path: '/login', label: 'Cổng đăng nhập' },
  { path: '/dang-ky', label: 'Đăng ký bệnh nhân' },
  { path: '/chuyen-khoa', label: 'Chuyên khoa tim mạch' },
  { path: '/huong-dan', label: 'Hướng dẫn khám bệnh' },
];

test.describe('UT-07: Cross-Viewport Layout & Usability Responsiveness', () => {
  for (const vp of VIEWPORTS) {
    test(`Kiểm tra không vỡ layout & không lỗi JS tại ${vp.name}`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of PUBLIC_ROUTES) {
        await page.goto(route.path, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);

        await expect(page.locator('body')).toBeVisible();
        await assertNoHorizontalOverflow(page, `${vp.name} -> ${route.label} (${route.path})`);
      }

      expect(pageErrors, `Phát hiện lỗi JS runtime ở ${vp.name}`).toEqual([]);
    });
  }
});
