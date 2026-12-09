# Planner — tiêu đề ngày, kéo thả và bản đồ Điểm

Ngày 09/12/2026. Thực hiện hai đặc tả đính kèm cùng phần người dùng làm rõ: không lặp Ngày N/city mặc định, có Thêm tiêu đề khi tương tác, thẻ gợi ý chỉ còn một dấu cộng. Chỉ sửa frontend tại `D:\ĐỒ ÁN\repo-develop\frontend`; không sửa backend, không ghi vào `D:\ĐỒ ÁN\repo`, không chạy Git mutating.

## Thay đổi

| Khu vực | Kết quả |
| --- | --- |
| Tiêu đề ngày | Một nhãn Ngày N. Ẩn tiêu đề sinh tự động như Ngày 2 · Huế; giữ tên do người dùng đặt. Thêm tiêu đề hiện khi hover/focus; tên hiện có bấm để sửa qua modal sẵn có. Không xóa thành phố khỏi dữ liệu chuyến/POI. |
| Dấu xổ xuống | Summary số điểm dùng SVG ChevronDown thay ký tự văn bản; căn giữa cùng hàng. |
| Thẻ gợi ý | Bỏ pill + Ngày N và nút thêm thứ hai. Một nút + thêm vào ngày đã chọn ở đầu modal; tên ngày vẫn có trong aria-label/tooltip. Ngữ cảnh không chọn ngày vẫn dùng hành động thêm vào Ý tưởng. |
| Kích thước | Dải Ý tưởng: 164×156, desktop 176×168; đối chiếu bản repo tham chiếu chỉ đọc. Thẻ dừng tối thiểu 88px, ảnh 64×64, bo 18px và ring nhẹ. |
| Kéo thả | Dùng Pointer Events để kéo được từ thẻ ảnh/nút xem. Có nhãn theo con trỏ, khe thả và chuyển động nhường chỗ 76px/200ms. Nhận vị trí đầu/giữa/cuối hoặc ngày trống. Có thể chọn ngày khác qua bộ chọn ngày khi kéo. Escape/pointercancel hủy; nút + vẫn là cách thêm thay thế. |
| Giờ sau chèn | Giữ các hẹn phía trước; điểm mới lấy thời lượng POI và đệm 15 phút. Dời các điểm phía sau khi cần để không chồng giờ, giữ ID/ghi chú/thời lượng. Chặn trùng POI trong ngày và chèn quá nửa đêm; không lưu khi bị chặn. Đây là giờ tham khảo, không phải thời gian giao thông trực tiếp. |
| Dọn giao diện | Bỏ số đen trên ảnh, số đếm trong hai menu chọn ngày, nhãn Chọn lại ngoài connector, banner Đã xếp lịch và hai mục menu trùng. Giữ hoàn tác xếp lịch trong menu; thông báo thao tác dùng phản hồi ngắn tự đóng. PDF/ICS/in lịch và Tùy chỉnh trên header vẫn còn. |
| Bản đồ Điểm | Không truyền đường nối vào PoiMap; ghim có tên trực tiếp, chấm xanh, tên dài rút gọn. Bố trí đổi bên/lệch hàng để giảm chồng tên, không đổi tọa độ POI. Giữ engine/provider, clustering, điều khiển, fit bounds và chế độ Lộ trình. |

## File

- Sửa: `TripItineraryView.tsx`, `ItineraryMapPanel.tsx`, `RecommendationPoiCard.tsx`, `TransportSegmentRow.tsx`, `plannerVisual.css`, `poi/PoiMap.tsx`.
- Thêm: `plannerDayUtils.ts` (nhãn ngày, vị trí chèn, giờ sau chèn), `usePlannerIdeaDrag.ts` (vòng đời thao tác con trỏ).
- Test: `tests/planner-followup.test.mjs`, `tests/planner-sync-logic.test.mjs`. Cập nhật các kỳ vọng giao diện cũ về hai nút thêm/banner theo yêu cầu mới; giữ các kiểm tra đồng bộ, pacing và lưu khác.
- Không sửa `itineraryService.ts`, dịch vụ transport, API contract hoặc shared hydration.

## Kiểm tra tự động trên bản cuối

Đã chạy theo đúng thứ tự:

| Lệnh | Kết quả |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run test:unit` | PASS — 265/265, 0 skipped |
| `npm run lint:ci` | PASS — 0 lỗi, 90 warnings |
| `npm run build` | PASS — còn cảnh báo chunk Explore khoảng 839 kB |

Test bổ sung kiểm tra: nhãn ngày mặc định/tên riêng; khe chèn đầu/giữa/cuối; ngày trống; giữ ID/ghi chú và các hẹn trước; dời giờ sau chèn; chặn trùng/quá nửa đêm; một nút thêm theo ngữ cảnh; pointer drop, Escape và dọn listener; bố trí tên các ghim gần nhau không đổi tọa độ.

Log/bản sao trước sửa: `C:\Users\ngoho\Documents\Codex\planner-drag-2026-12-09`.

## Kiểm tra trình duyệt thực tế

Production preview `http://127.0.0.1:5190`, desktop 1280×800, chuyến mẫu khách trên origin kiểm thử riêng:

1. Thêm Roots Plant-based Cafe vào Ý tưởng, kéo vào giữa Gong Cha và Pizza 4P's. Thứ tự sau thả đúng. Thẻ Roots có 11:15–12:30; Pizza dời thành 12:45–13:45, các điểm sau không chồng giờ.
2. Tải lại: điểm vừa chèn và giờ mới vẫn có trong lịch.
3. Tạo một ngày trống, chọn ngày 2, kéo Nhất Lâm Thủy Trang Trà vào: nhận điểm lúc 08:00–09:45.
4. Chuyển Lịch giờ: thấy điểm Nhất Lâm Thủy Trang Trà, dùng cùng lịch với danh sách.
5. Tiêu đề Ngày 1 · Huế chỉ hiện một nhãn Ngày 1 và nút Thêm tiêu đề. Kiểm tra focus bằng bàn phím: nút có opacity 1. Đặt tên riêng, tải lại vẫn giữ tên; đặt tên ngày 2 qua modal cũng hoạt động.
6. Menu chọn ngày không còn số đếm bên phải; menu chuyến không có Lưu & Chia sẻ hay Tùy chỉnh bị lặp, vẫn có các công cụ xuất lịch.
7. Đo DOM: thẻ POI tối thiểu 88px, ảnh 64×64; không có `.planner-stop-number`.
8. Chế độ Điểm trên bản cuối có bốn tên ghim; đo bounding box không có cặp nhãn chồng nhau trong trường hợp kiểm thử. Không có path trong Leaflet overlay pane. Console không ghi nhận lỗi.

Ảnh đã xem lại:

- [Tên ghim và thẻ sau chèn](C:/Users/ngoho/Documents/Codex/planner-drag-2026-12-09/points-final.png)
- [Thêm tiêu đề khi focus](C:/Users/ngoho/Documents/Codex/planner-drag-2026-12-09/add-day-title.png)
- [Thả vào ngày trống](C:/Users/ngoho/Documents/Codex/planner-drag-2026-12-09/empty-day-drop.png)

## Giới hạn / việc chưa nghiệm thu

- Không kiểm tra lại round trip tài khoản/backend, iPad/mobile, hay toàn bộ route của dự án. Không có dữ liệu giao thông trực tiếp mới.
- Escape hủy kéo và tình huống chèn quá nửa đêm được kiểm tra tự động; không ghi video từng frame của hiệu ứng trượt. Chưa nghiệm thu kéo sắp xếp các thẻ đã có trong cùng ngày; nút di chuyển lên/xuống hiện có vẫn giữ nguyên.
- Quan sát trong chuyến mẫu khách: một Ý tưởng chưa xếp vừa thêm từ chi tiết có lúc không xuất hiện lại trong dải sau tải lại. Các điểm đã thả vào lịch và tiêu đề đã lưu vẫn giữ được. Luồng lưu/hydrate Ý tưởng chưa xếp không được thay trong đợt UI này; cần kiểm tra riêng trước khi tuyên bố toàn bộ dữ liệu Ý tưởng đã bền vững.
- Bố trí tên ghim vẫn có giới hạn ở mật độ rất cao; clustering/zoom hiện có tiếp tục quản lý phạm vi lớn. Không tuyên bố mọi cấu hình bản đồ đều hết va chạm.

Áp dụng skill UI auditor và Apple Taste của dự án để kiểm tra thao tác tại chỗ, mật độ thông tin, kích thước thực và khả năng đọc; không chấm điểm tổng thể dự án từ những lượt kiểm tra giới hạn này.

## Cập nhật theo phản hồi tiếp theo

- Bỏ hai tile hành động lớn; Thêm/Gợi ý là nút nhỏ cùng hàng tiêu đề. Thêm ở đây mở kho Ý tưởng; Thêm điểm trong ngày vẫn thêm trực tiếp vào ngày.
- Thẻ Ý tưởng còn 150×143px ở desktop (giảm khoảng 15%); có nút trái/phải khi nhiều hơn ba thẻ.
- Kéo sát mép vùng danh sách tự cuộn bằng animation frame; cuộn chuột cũng cập nhật lại vị trí thả. Cho kéo thẻ đã có trong ngày để đổi thứ tự, giữ ID/ghi chú và cập nhật lại giờ qua cơ chế chèn hiện có.
- Trình duyệt đã xác minh thêm Cộng Cà Phê vào Ý tưởng và kéo Roots lên trước Gong Cha. Test con trỏ bổ sung xác minh giữ gần mép dưới vẫn cuộn dù không có pointer move mới.
- Lỗi 503 trong ảnh là lưu máy chủ thất bại. Kiểm tra hiện tại `/health` và `/ready` của backend đều 200; readiness báo PostgreSQL/private storage sẵn sàng. Chưa tái hiện được nguyên nhân lỗi 503 trước đó và chưa nghiệm thu lại lưu tài khoản thật; không coi readiness là bằng chứng lỗi đó đã hết. Không sửa backend hoặc che trạng thái lưu thất bại.
