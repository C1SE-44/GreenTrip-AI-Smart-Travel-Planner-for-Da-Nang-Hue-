# Home desktop — đưa gói hành trình lên màn đầu

Ngày 06/12/2026. Phạm vi theo yêu cầu mới: giao diện desktop; không kiểm tra hoặc tối ưu iPad/điện thoại trong đợt này. Bản này thay thế phần bố cục Home desktop trong `HOME_SAVED_UX_AUDIT.md`; Đã lưu giữ nguyên.

## Phân tích và xử lý

| Vấn đề cũ | Thay đổi |
|---|---|
| Trang chủ mở bằng lưu trú, giống một trang tìm khách sạn | Đưa gói hành trình thành nội dung chính ngay sau H1 |
| Gói nằm sau nhiều hàng POI, shortcut và khảo sát | Ba gói cùng nút xem xuất hiện trong màn đầu |
| Thẻ dài, lặp thông tin liên hệ/mùa/ghi chú | Ảnh, ngày, số điểm, điểm ghé nổi bật, nơi ở/giá và một nút xem; thông tin đầy đủ vẫn trong hộp chi tiết |
| Tìm kiếm/khảo sát/AI tranh sự chú ý với nội dung chính | Khu tự chọn điểm đến nằm sau gói; khảo sát giữ ở shortcut; thanh AI chuyển về luồng trang, không nổi che nội dung |
| Home thiếu ưu tiên hành động | Một nút `Tự lên kế hoạch` ở header, ba nút `Xem hành trình` ở các gói |

Áp dụng Taste Skill về ảnh thật, cùng mép căn, nội dung cụ thể, phân cấp; Apple skill về bề mặt nội dung đặc, kiểm soát màu, khoảng cách, hình học và chuyển động nhẹ. Theo `GREENTRIP_UNIFIED_UI_SYSTEM.md`, không áp dụng template/gate marketing, shader hay quy tắc bỏ caption lên sản phẩm du lịch. Không cài thư viện/skill mới.

## Kiểm chứng thực tế

- Chromium, Vite `:5180`, dữ liệu danh mục thật; desktop 1536×864 và cửa sổ laptop desktop 1280×800.
- 1536px: ba thẻ bắt đầu y=231, kết thúc y≈724; cả ba nút xem nằm trong màn đầu.
- 1280px: ba thẻ bắt đầu y≈229, kết thúc y≈676; không tràn ngang trang.
- Mở và đóng hộp chi tiết gói đầu tiên bằng UI thật. Không tạo/sửa chuyến đi, không kiểm thử lại luồng AI/API dài.
- TypeScript PASS; unit 218/218 PASS; lint PASS (0 lỗi, 91 warnings sẵn có); build PASS, còn cảnh báo bundle >500kB.
- Không chứng nhận mobile, toàn bộ hành vi backend hoặc WCAG đầy đủ trong đợt này. Số liệu giá/mùa tiếp tục là tham khảo; điều kiện gói còn nguyên.

## Tệp và bảo toàn

- Sửa `frontend/src/components/home/HomeDashboardView.tsx` — thứ tự nội dung và vị trí điều khiển.
- Sửa `frontend/src/components/home/TripPackagesSection.tsx` — trình bày thẻ, bộ lọc và ghi chú.
- Thêm `frontend/src/styles/home-presentation.css` — toàn bộ quy tắc mới giới hạn trong Home.
- Giữ nguyên dữ liệu/resolver gói, callbacks, Saved, Planner, Explore, Maps, backend, hợp đồng API và dependencies. Không commit/reset/stash.

Ảnh thực tế: [1536×864](home-desktop-priority-evidence/home-desktop-1536.jpg), [1280×800](home-desktop-priority-evidence/home-desktop-1280.jpg).

## Điều chỉnh tỷ lệ sau phản hồi quá lớn
Chỉ sửa CSS desktop (min-width 1024px): ảnh gói 136px, padding thẻ 14px, tiêu đề 15/20px; danh sách điểm ghé giữ trong hộp chi tiết, nút xem gọn. Kiểm tra Chromium 1536×864: thẻ giảm từ khoảng 493px xuống 313px (khoảng 37%); phần tự chọn điểm đến bắt đầu y≈642 và không tràn ngang. Không chạy lại ma trận mobile hay luồng chức năng. Ảnh: [Home gọn](home-desktop-priority-evidence/home-compact-desktop.jpg).

## Đồng bộ bằng component dùng chung
Home bỏ bản POI card riêng và dùng trực tiếp ExplorePoiCard; giữ thao tác yêu thích/chi tiết, ẩn riêng nút thêm chuyến đi ở Home qua prop mặc định true nên các caller cũ giữ hành vi. Thẻ gói bỏ khung bao, ảnh bo 20px, caption theo thứ tự tên → metadata → nơi ở/giá và liên kết xem; header/nút dùng AppSectionHeader và AppPillButton. CSS home-presentation được viết lại thành một bộ quy tắc, bỏ các override chồng. Test Home cập nhật để kiểm tra shared card vẫn dùng PoiImage, không bỏ kiểm tra ảnh fallback. Typecheck, 218 tests và build PASS. Chromium desktop: phần gói kết thúc y≈463, phần tự chọn bắt đầu y≈522, không tràn ngang. Danh mục hiện trả HTTP 500 sau một lần Retry; đã xem trạng thái lỗi thật, chưa xác nhận được POI list có dữ liệu trong lượt này. Không chỉnh backend hay che lỗi. Ảnh: [Home đồng bộ](home-desktop-priority-evidence/home-unified-desktop.jpg).
