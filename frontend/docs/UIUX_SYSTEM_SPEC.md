# GreenTrip AI — UI/UX System Specification (v2.0)

> Tài liệu chuẩn hóa toàn diện hệ thống giao diện, phân tầng hiển thị, thành phần tái sử dụng, quy chuẩn kích thước/bo góc và bản đồ luồng người dùng của **GreenTrip AI** (`frontend/src`).

---

## 1. Kiến trúc 5 Tầng hiển thị (Display Levels) & Progressive Disclosure

Mọi thành phần giao diện thuộc đúng **1 trong 5 tầng** dưới đây; cùng một tầng ở mọi trang phải dùng chung một chuẩn hình khối và tương tác:

1. **L1 — App Shell & Điều hướng chính (`ExplorePage` Sidebar, `TripHeader`, `Navbar`, `MobileNotchedTabBar`)**
   - Sidebar trái: `200px` mở rộng / `68px` thu gọn; tự ẩn ở `/planner` để nhường toàn bộ không gian làm việc.
   - Mục điều hướng: `h-[43px] rounded-full`, active dùng nền `#F2F2F2` + icon đen `#1D1D1F`, **không gắn badge số đếm** ở menu chính.
   - Icon hệ thống: Chuẩn hóa `lucide-react` (`strokeWidth={1.8–2.2}`), tránh trộn emoji thô trong nhãn/nút.
   - Top Bar (`/planner`, `/chat`): `h-[60px]`, frosted glass, bố cục 3 phần ổn định (`Identity | Mode Switcher | Actions`).

2. **L2 — Tiêu đề trang & Bộ lọc cục bộ (`AppSectionHeader`, `AppSegmentedTrack`, `AppPillButton`)**
   - `AppSectionHeader`: dùng cho mọi đầu trang (`/home`, `/saved`, `/trips`, `/profile`).
   - Tab chuyển chế độ: dùng **`AppSegmentedTrack`** (`variant="elevated"` hoặc `"dark"`, capsule trượt `240ms`), thay thế tab gạch chân cứng.
   - Nút pill: dùng **`AppPillButton`** (`sm: h-8`, `md: h-9`, `primary` / `brand` / `secondary` / `tinted` / `ghost`).
   - Ô tìm kiếm: chuẩn pill `h-[42px]–[46px] rounded-full bg-[#F3F4F6]` đồng bộ giữa `/explore` và `/saved`.

3. **L3 — Thẻ nội dung trên nền `#F5F5F7` (Cards & List Items)**
   - **Thẻ địa điểm POI dạng lưới** (`ExplorePoiCard`, `SavedPlacesView`, `RecommendationPoiCard`, `PlannerAddIdeasModal`, `ItineraryAddPlacesModal`, `PoiCardSkeleton`):
     - Khung ảnh **hình vuông (`aspect-square`)**, bo góc `rounded-[16px]–[18px]`, `ring-1 ring-black/[0.045]`.
     - Chỉ hiện thao tác phụ khi hover/focus; không làm nhảy chiều cao thẻ (Zero-Shift).
   - **Thẻ Bộ sưu tập (`/saved`)**: `aspect-square rounded-[18px]`.
   - **Thẻ Gói hành trình (`/home` `TripPackagesSection`) & Thẻ Chuyến đi nổi bật (`TripCoverCard`)**: `aspect-[16/9]` / `aspect-[16/10]` cho thẻ editorial ngang; `aspect-[4/3]` cho thẻ chuyến đi compact.
   - **Thẻ xem trước tối ưu đường đi (`OptimizationPreviewModal`)**: Phân màu pastel nhẹ, tách biệt rõ theo loại địa điểm (`sky` Di tích/Bảo tàng, `emerald` Cảnh quan/Biển, `amber` Ẩm thực, `violet` Chùa/Nhà thờ, `indigo` Lưu trú, `rose` Nghỉ ngơi).

4. **L4 — Bề mặt Bản đồ & Trợ lý AI (`PoiMap`, `ItineraryMapPanel`, `ItineraryRouteMap`, `IdeationChatView`)**
   - Bản đồ cột phải đặt trong thẻ nổi cách viền `rounded-[22px] ring-1 ring-black/[0.045]` trên nền `#F5F5F7`.
   - Ở `/explore`: Di chuyển/zoom bản đồ tự động lọc theo vùng đang xem dựa trên danh mục và bộ lọc hiện tại (không cần nút `Tìm trong khu vực này` / `Bỏ lọc vùng`).
   - Ở `/planner`: Khi có lịch trình nhiều tỉnh (`Đà Nẵng` & `Huế`), gom cụm theo tỉnh ở zoom tổng quan (`< 11.5`); nút tối ưu đường đi hiển thị nổi bật góc trên trái bản đồ khi phát hiện rút ngắn được quãng đường.
   - Giữ mount bản đồ (`isVisible` + `invalidateSize()`) khi chuyển tab để không mất trạng thái camera.

5. **L5 — Luồng phụ (`AppModalShell` & Drawers)**
   - Mọi hộp thoại (`TripParameterModals`, `TripBudgetModal`, `TripDayEditorModal`, `FeasibilityWarningDialog`, `SaveToCollectionModal`, `OptimizationPreviewModal`, `PlannerAddIdeasModal`, `ItineraryAddPlacesModal`, `EcoPackingChecklistModal`, `AddToTripModal`) chuẩn hóa theo **`AppModalShell`**:
     - `rounded-[28px]`, backdrop `bg-neutral-950/40 backdrop-blur-md`, `ring-1 ring-black/[0.06]`.
     - Tiêu đề căn trái, nút đóng tròn phải `h-9 w-9 bg-black/[0.05]`, footer `Hủy` + CTA `#1D1D1F` `rounded-full`.
   - Ngôn ngữ hiển thị (Microcopy): Ngắn gọn, tự nhiên tiếng Việt; không lộ thuật ngữ kỹ thuật nội bộ (`B_max`, `opening_hours`, `Độ phủ thời lượng`, `PB09`, `PB11`).

---

## 2. Luật Zero-Shift & Quy chuẩn kích thước (4px / 8px Grid)

- **Top Bar Height:** `60px` (`h-[60px]`).
- **Workspace Padding:** Desktop `16px 24px`, Mobile `12px`.
- **Split-Pane Gap:** `16px` nền `#F5F5F7` giữa danh sách trái và bản đồ phải.
- **Border Radius đồng tâm:** Modal `28px` > Panel/Map `22px` > Card `18px` > Ảnh/Input `16px` > Pill `9999px`.
- **Zero-Shift:** Hover/focus chỉ đổi `opacity`, không thêm/bớt dòng hay thay đổi chiều cao phần tử; chuyển tab giữa `Danh sách` ↔ `Lịch giờ` giữ nguyên tọa độ cột và trạng thái mở/đóng bản đồ.

---

## 3. Bản đồ 7 Luồng người dùng & Điểm đồng bộ

| Luồng | Route | Mục tiêu | Điểm vào / chuyển tiếp chính |
| :--- | :--- | :--- | :--- |
| **1. Landing** | `/` | Giới thiệu & dẫn vào mẫu / AI | `HeroSearchPill` -> `SampleItineraryModal` -> `/planner` hoặc `/chat` |
| **2. Trang chủ** | `/home` | Khám phá gói mẫu & hỏi AI nhanh | Tìm kiếm -> `/explore`; chọn gói -> `/planner`; thanh chat đáy -> `/chat` |
| **3. Khám phá** | `/explore` | Tìm kiếm, lọc sâu & xem bản đồ | Di chuyển bản đồ tự lọc theo vùng; thả tim -> `/saved`; `+` -> `/planner` |
| **4. AI Chat** | `/chat` | Lên ý tưởng cùng AI | Chọn POI gợi ý -> `Tạo lịch trình từ ý tưởng này` -> `/planner` |
| **5. Đã lưu** | `/saved` | Quản lý bộ sưu tập & xếp lịch | Tập trung luồng **`Xếp lịch từ bộ sưu tập`** -> `/planner` |
| **6. Lập lịch** | `/trips` → `/planner` | Quản lý chuyến đi & lịch chi tiết | `/trips` giữ 1 CTA **`+ Tạo chuyến đi`**; click card mở `/planner` toàn khung |
| **7. Tài khoản** | `/login`, `/profile` | Xác thực & hồ sơ cá nhân | Modal kính mờ đồng bộ -> hoàn tất quay lại đúng luồng đang thực hiện |
