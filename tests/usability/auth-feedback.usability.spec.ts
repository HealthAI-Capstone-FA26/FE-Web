import { test, expect } from '@playwright/test';

test.describe('UT-04 (Auth): Error Prevention & Vietnamese Validation Feedback', () => {
  test('Hiển thị thông báo lỗi tiếng Việt rõ ràng khi bỏ trống Email hoặc Mật khẩu', async ({ page }) => {
    await page.goto('/login');

    // 1. Bấm đăng nhập khi chưa nhập gì -> báo lỗi thiếu Email/SĐT
    await page.getByRole('button', { name: /Đăng nhập hệ thống/i }).click();
    await expect(page.getByText('Vui lòng nhập Email hoặc Số điện thoại')).toBeVisible();

    // 2. Nhập email, bỏ trống mật khẩu -> báo lỗi thiếu mật khẩu
    await page.getByPlaceholder(/Nhập email/i).fill('bacsi@4am.vn');
    await page.getByRole('button', { name: /Đăng nhập hệ thống/i }).click();
    await expect(page.getByText('Vui lòng nhập mật khẩu')).toBeVisible();
  });

  test('Chuyển đổi qua lại mượt mà giữa Đăng nhập, Đăng ký mới và Quên mật khẩu', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('button', { name: /Đăng ký mới/i }).click();
    await expect(page).toHaveURL(/\/(register|dang-ky)/);

    await page.getByRole('button', { name: /Đăng nhập/i }).first().click();
    await expect(page).toHaveURL(/\/(login|dang-nhap)/);

    await page.getByRole('button', { name: /Quên mật khẩu\?/i }).click();
    await expect(page.getByText(/Quên mật khẩu|Khôi phục/i).first()).toBeVisible();
  });
});
