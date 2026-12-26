---
name: MediSmart Design System
description: Modern Healthcare UI design system for MediSmart Clinic Portal & Staff Operations
colors:
  primary: "#2563EB"
  primary-dark: "#1E40AF"
  primary-light: "#DBEAFE"
  primary-50: "#EFF6FF"
  secondary: "#0D9488"
  secondary-dark: "#0F766E"
  secondary-light: "#CCFBF1"
  neutral-bg: "#F5F8FC"
  surface: "#FFFFFF"
  text-primary: "#172B4D"
  text-secondary: "#64748B"
  text-muted: "#94A3B8"
  border: "#E2E8F0"
  border-light: "#F1F5F9"
  success: "#16A34A"
  success-light: "#DCFCE7"
  warning: "#F59E0B"
  warning-light: "#FEF3C7"
  danger: "#DC2626"
  danger-light: "#FEE2E2"
  info: "#0EA5E9"
  info-light: "#E0F2FE"
typography:
  display:
    fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "9px 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-dark}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.secondary-dark}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "9px 18px"
---

# Design System: MediSmart

## Overview
**Creative North Star: "Trạm Y Tế Sáng Rõ & Tin Cậy"**
MediSmart sử dụng ngôn ngữ thiết kế **Modern Healthcare** sạch sẽ, nền sáng dịu (`#F5F8FC`), bề mặt thẻ trắng (`#FFFFFF`) tách biệt rõ ràng bằng viền mảnh (`#E2E8F0`) và bóng đổ nhẹ. Hệ thống ưu tiên khả năng đọc nhanh, giảm căng thẳng cho bệnh nhân và hỗ trợ thao tác chính xác cho nhân viên y tế.

**Key Characteristics:**
- Bảng màu xanh dương y tế (`#2563EB`) kết hợp xanh ngọc lâm sàng (`#0D9488`) trên nền trắng/xanh nhạt.
- Hệ thống biến CSS tập trung tại `frontend/css/variables.css`, dùng chung giữa Cổng Bệnh nhân (`patient.css`) và khu vực nhân viên (`admin-common.css`, `components.css`).
- Thang `z-index` phân tầng rõ ràng (`--z-drawer < --z-modal < --z-confirm < --z-toast`) tránh che khuất hộp thoại xác nhận.

## Colors
Bảng màu tối giản, phân vai rõ ràng theo ngữ cảnh y tế.

### Primary
- **Medical Blue** (`#2563EB`): CTA chính, bước đang chọn, liên kết điều hướng.
- **Medical Blue Deep** (`#1E40AF`): Trạng thái hover của CTA chính và chữ nhấn mạnh trên nền nhạt.
- **Medical Blue Tint** (`#DBEAFE` / `#EFF6FF`): Nền trạng thái đang chọn, badge thông tin.

### Secondary
- **Clinical Teal** (`#0D9488`): Điểm nhấn y khoa phụ, trợ lý AI y tế, huy hiệu chuyên môn.
- **Clinical Teal Deep** (`#0F766E`): Nút phụ (`.btn-secondary`) đảm bảo độ tương phản trên chữ trắng.

### Neutral
- **Canvas Mist** (`#F5F8FC`): Nền trang chính (`--bg`).
- **Clinical White** (`#FFFFFF`): Bề mặt thẻ, drawer, modal, header (`--surface`).
- **Deep Navy Ink** (`#172B4D`): Văn bản chính (`--text-primary`).
- **Slate Secondary** (`#64748B`): Văn bản phụ (`--text-secondary`).
- **Muted Slate** (`#94A3B8`): Văn bản gợi ý/nhãn phụ (`--text-muted` — cần lưu ý tương phản khi dùng cho chữ nhỏ).
- **Hairline Border** (`#E2E8F0` / `#F1F5F9`): Đường viền phân tách thẻ và bảng.

### Semantic
- **Success** (`#16A34A` / `#DCFCE7`): Đã xác nhận, hoàn thành, trống lịch.
- **Warning** (`#F59E0B` / `#FEF3C7`): Chờ xác nhận, sắp hết hạn, còn ít chỗ.
- **Danger** (`#DC2626` / `#FEE2E2`): Cảnh báo dị ứng, SOS 115, lỗi nhập liệu, đã hủy.
- **Info** (`#0EA5E9` / `#E0F2FE`): Thông tin hướng dẫn, trạng thái trung gian.

## Typography
**Display / Body / Label Fonts:** `'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`.

### Hierarchy (Hiện trạng trong `variables.css`)
- **Display / 3XL–4XL** (`700`, `32px–44px`, `line-height: 1.25`): Tiêu đề hero trang chủ.
- **Title / 2XL** (`700`, `24px`, `line-height: 1.25`): Tiêu đề trang chính.
- **XL** (`600–700`, `18px`, `line-height: 1.4`): Tiêu đề thẻ, bước wizard.
- **LG** (`400–600`, `16px`, `line-height: 1.5`): Nút lớn, chữ nhấn mạnh.
- **Body / Base** (`400`, `14px`, `line-height: 1.5`): Chữ nội dung mặc định hiện tại (cần nâng lên `16px–18px` theo tiêu chuẩn tiếp cận mới).
- **SM / XS** (`400–600`, `11px–12px`): Nhãn nhỏ, badge, chú thích (cần rà soát để không dùng cho nội dung đọc chính).

## Layout
- **Container chính:** `--max-content-width: 1200px` (Patient Portal), `--dashboard-max-width: 1440px` (Nhân viên).
- **Sidebar Desktop (`>= 1024px`):** `260px` (thu gọn `72px`), Header cố định `64px`.
- **Mobile (`<= 768px`):** Bottom Navigation + thanh SOS cố định phía dưới, nội dung có `padding-bottom` bù trừ.
- **Khoảng cách (4px base):** `--space-1` (`4px`) đến `--space-10` (`64px`).

## Elevation & Depth
- Hệ thống dùng độ sâu nhẹ kết hợp viền mảnh `--border`:
  - `--shadow-sm`: `0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)` (thẻ, nút nổi nhẹ).
  - `--shadow-md`: `0 4px 6px -1px rgba(0,0,0,0.07), 0 2px 4px -1px rgba(0,0,0,0.04)` (dropdown, popover).
  - `--shadow-lg`: `0 10px 25px -3px rgba(0,0,0,0.08), 0 4px 6px -2px rgba(0,0,0,0.04)` (drawer, modal).
  - `--shadow-xl`: `0 20px 50px -12px rgba(0,0,0,0.15)` (hộp thoại nổi bật).

## Shapes
- Bo góc nhất quán: `--radius-sm: 6px` (nút nhỏ, input gọn), `--radius-md: 8px` (nút, input chuẩn), `--radius-lg: 10px` (nút lớn), `--radius-xl: 12px` (thẻ), `--radius-2xl: 16px` (panel/modal), `--radius-full: 9999px` (pill, badge, avatar).

## Components
- **Buttons (`.btn`):** Gồm `.btn-primary`, `.btn-secondary`, `.btn-outline`, `.btn-danger`, `.btn-success`, `.btn-ghost`, `.btn-lg`, `.btn-sm`, `.btn-icon`. Đã có `:focus-visible` `outline: 2px solid var(--primary)`. Hiện `.btn` cơ bản có `padding: 9px 18px` (~38px chiều cao) và `.btn-sm` (~28px), `.btn-icon` (`36x36px`) — chưa đạt chuẩn `44x44px`.
- **Forms (`forms.css`):** Input, select, textarea, nhãn `.form-label`, thông báo lỗi `.form-error`.
- **DataTable & Mobile Cards (`components.css` / `admin-common.css`):** Tự chuyển sang dạng card trên mobile.
- **Overlays (`modals.css`):** `FormDrawer`, `Modal`, `ReasonDialog`, `confirmDialog`, `Toast` theo thang `z-index` tập trung.
- **Patient Specific (`patient.css`):** Wizard đặt lịch 4 bước (`.booking-stepper`, `.booking-date-chip`, `.booking-slot-chip`), thanh SOS khẩn cấp (`.portal-sos-bar`), `AllergyBanner`, `QueueTicketBadge`.

## Do's and Don'ts
- **Do:** Dùng biến CSS từ `variables.css`; dùng nhãn chữ kèm biểu tượng cho hành động và trạng thái quan trọng; giữ vùng chạm `>= 44x44px`; thông báo lỗi rõ nguyên nhân + hướng xử lý.
- **Don't:** Không hard-code màu ngoài bảng token; không dùng màu sắc làm dấu hiệu duy nhất; không để chữ nội dung nhỏ hơn `16px` hay placeholder/nhãn phụ dưới độ tương phản `4.5:1`.
