import { expect, type Page } from '@playwright/test';

export interface UsabilityTimingResult {
  taskId: string;
  taskName: string;
  elapsedMs: number;
  targetMaxMs: number;
}

/**
 * Đo thời gian hoàn thành 1 tác vụ Usability (tính bằng ms) và kiểm tra ngưỡng cam kết NFR-1.
 */
export async function measureTaskTime<T>(
  taskId: string,
  taskName: string,
  targetMaxMs: number,
  action: () => Promise<T>
): Promise<{ result: T; timing: UsabilityTimingResult }> {
  const start = Date.now();
  const result = await action();
  const elapsedMs = Date.now() - start;

  const seconds = (elapsedMs / 1000).toFixed(2);
  const targetSeconds = (targetMaxMs / 1000).toFixed(0);
  console.log(`[USABILITY][${taskId}] ${taskName}: ${seconds}s (Target < ${targetSeconds}s)`);

  expect(elapsedMs).toBeLessThan(targetMaxMs);

  return {
    result,
    timing: { taskId, taskName, elapsedMs, targetMaxMs },
  };
}

/**
 * Kiểm tra trang không bị tràn layout theo chiều ngang (horizontal overflow) tại viewport hiện tại.
 */
export async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));

  expect(
    metrics.scrollWidth,
    `${contextLabel}: scrollWidth (${metrics.scrollWidth}) vượt quá innerWidth (${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

/**
 * Đăng nhập qua form /login thật bằng email và mật khẩu.
 */
export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByPlaceholder(/Nhập email/i).fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: /Đăng nhập hệ thống/i }).click();
}
