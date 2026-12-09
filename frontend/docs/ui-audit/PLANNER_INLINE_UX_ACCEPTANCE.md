# Planner — nghiệm thu chỉnh sửa tại chỗ, chú thích và di chuyển

Ngày: 09/12/2026. Phạm vi: frontend trong `D:\ĐỒ ÁN\repo-develop\frontend`, theo đặc tả người dùng gửi. Không sửa backend, bản tham chiếu `D:\ĐỒ ÁN\repo`, không commit/reset/stash hay đổi nhánh.

## 1. Bản xem trước tuyến

- `OptimizationPreviewModal.tsx` giữ `draftAfter` riêng. Sửa giờ và đổi địa điểm diễn ra inline ở thẻ Hiện tại, cập nhật bản Đề xuất tương ứng mà không đóng modal. Có thể chỉnh nhiều điểm trước một lần Áp dụng và lưu.
- Cột Hiện tại vẫn phản ánh lịch trước khi mở. Hủy đóng modal mà không ghi bản đề xuất vào lịch. Khi còn editor chưa lưu, nút áp dụng bị khóa.
- Hai cột cùng sáng theo hover/focus/lựa chọn. Ghép bằng `stop_id`, có dự phòng `poi_id`; thay điểm vẫn giữ định danh để không mất liên kết. Hiển thị nhãn đổi vị trí/ngày khi có.
- Bộ chọn dùng gợi ý thay thế sẵn có và tìm tên trong thành phố; loại điểm đã có trong đề xuất. Sửa giờ kiểm tra định dạng, thời lượng tối thiểu 15 phút và giờ kết thúc sau bắt đầu.
- `TripItineraryView.tsx` nhận chính các ngày đã chỉnh, giữ kiểm tra bản xem trước lỗi thời, hàng đợi lưu và hoàn tác hiện có. Điểm thay thế được bổ sung vào Ý tưởng qua helper hiện có.
- Thống kê quãng đường, chi phí và số điểm tính lại từ bản nháp. Giải thích dài chuyển vào nút Info; cảnh báo giờ mở cửa và giá thiếu vẫn được báo ngắn gọn.

## 2. Drawer Tùy chỉnh

- Nhịp độ, Ưu tiên bản địa ít đông và Phương tiện mặc định có nút Info riêng; không còn các đoạn giải thích dài ở trạng thái nghỉ.
- Nền `#F5F5F7`, nhóm trắng bo 18px, viền nhẹ. Không thay thuật toán nhịp độ, gợi ý hay điều khiển phương tiện mặc định.
- `InfoDisclosure.tsx` đóng bằng Escape hoặc bấm ngoài. Escape trả focus về nút và không đóng luôn drawer/modal. Popover được căn trong viewport và vùng cuộn chứa nó để tránh cắt chữ ở mép.

## 3. Bảng di chuyển

- `TransportOptionsPanel.tsx` luôn trình bày bốn pill Ô tô, Xe máy, Buýt xanh, Đi bộ cho mỗi chặng; có thêm Tàu hỏa ở chặng liên tỉnh. Thẻ trắng bo 18px trên nền trung tính; ghi chú nằm trong Info.
- `transportEstimates.ts` bổ sung ước tính hiển thị khi chưa có lựa chọn máy chủ: khoảng cách tọa độ × 1,25, tốc độ mô hình theo phương tiện và hệ số CO₂ hiện có. Không bịa giá vé, lịch buýt, giao thông hay lịch tàu.
- Thiếu tọa độ: vẫn hiện các pill, nhưng khóa lựa chọn và giữ số liệu chưa biết là `null`. Tàu cần dữ liệu ga/lịch tàu thực, không suy ra từ khoảng cách đường bộ.
- Lựa chọn tọa độ chỉ dùng so sánh. Không tạo fingerprint giả, không đưa dữ liệu này vào Map/tổng CO₂ đã xác nhận hoặc payload lưu. Khi tải lại thành công, chỉ chuyển lựa chọn sang chặng máy chủ có cùng hai đầu và phương tiện được API cho phép.
- Giữ luồng xác nhận, quyền tài khoản, phiên bản workspace và chống lưu nhầm lịch/tài khoản hiện có.

## 4. Kiểm tra tự động

Đã chạy tuần tự trên bản cuối:

| Lệnh | Kết quả |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run test:unit` | PASS — 260/260, không bỏ qua test |
| `npm run lint:ci` | PASS — 0 lỗi, còn 90 warnings |
| `npm run build` | PASS — còn cảnh báo chunk Explore khoảng 838 kB |

Test cập nhật trong `tests/planner-followup.test.mjs`: sửa liên tiếp giữ nguyên lịch gốc/định danh/ghi chú; tìm cặp sau đổi thứ tự/ngày; chặn giờ sai và điểm trùng; đủ bốn phương tiện; giữ dữ liệu canonical; thiếu tọa độ; tàu chưa xác minh; chỉ hòa giải lựa chọn hợp lệ. Các test lưu phương tiện, nhịp độ và chống bản xem trước lỗi thời tiếp tục đạt.

Log: `C:\Users\ngoho\Documents\Codex\planner-inline-2026-12-09\{typecheck,test-unit,lint-ci,build}.log`.

## 5. Kiểm tra trình duyệt thực tế

Kiểm tra desktop ở bản production preview `http://127.0.0.1:5190`, dữ liệu mẫu khách riêng trên origin kiểm thử; không đăng xuất hay thay tài khoản ở trình duyệt người dùng.

- Đổi hai địa điểm liên tiếp trong cùng modal; modal không đóng, cột gốc giữ nguyên, cột đề xuất cập nhật và cặp thẻ sáng đồng bộ.
- Sửa giờ bằng bàn phím native thành 10:00–11:00; áp dụng một lần, danh sách cập nhật cả hai địa điểm và giờ. Tải lại trang vẫn giữ kết quả trong bản nháp khách.
- Mở đề xuất mới, sửa thêm rồi hủy: lịch ngoài vẫn giữ 10:00, không áp dụng bản vừa hủy.
- Drawer ở trạng thái nghỉ không dày chữ. Các Info mở được; Escape đóng riêng chú thích và giữ drawer. Đã sửa lỗi chú thích bản địa tràn mép: sau sửa, khung note nằm trong vùng cuộn drawer.
- Bảng di chuyển khách có đủ bốn pill; chọn Xe máy/Buýt xanh/Đi bộ cập nhật thông số tham khảo. Chặng thiếu tọa độ hiện lựa chọn khóa và dữ liệu chưa biết. Nút lưu không cho xác nhận ước tính chưa được máy chủ kiểm tra.
- Info ở bảng di chuyển nằm trong khung cuộn; console không ghi nhận lỗi trong các lượt kiểm tra này.

Ảnh bằng chứng đã xem lại:

- [Drawer gọn](C:/Users/ngoho/Documents/Codex/planner-inline-2026-12-09/drawer.png)
- [Chỉnh nhiều điểm và ghép sáng hai cột](C:/Users/ngoho/Documents/Codex/planner-inline-2026-12-09/multiple-edits.png)
- [Bốn phương tiện khi dùng ước tính](C:/Users/ngoho/Documents/Codex/planner-inline-2026-12-09/transport-fallback.png)
- [Chú thích nằm trong drawer](C:/Users/ngoho/Documents/Codex/planner-inline-2026-12-09/info-contained.png)
- [Chú thích phương tiện](C:/Users/ngoho/Documents/Codex/planner-inline-2026-12-09/transport-info.png)

## 6. Giới hạn nghiệm thu

- Đã kiểm tra trình duyệt luồng khách và lưu nháp cục bộ. Chưa kiểm tra lại vòng lưu tài khoản thật/backend trong đợt frontend này.
- Trường hợp API lỗi/trả thiếu lựa chọn và hòa giải lựa chọn sau khi tải lại được kiểm tra qua helper/unit test; không tuyên bố đã gây lỗi API thật trên trình duyệt. Trình duyệt đã xác minh giao diện dự phòng ở chế độ khách.
- Không kiểm tra iPad/mobile theo phạm vi desktop của người dùng. Không tuyên bố mọi route trong dự án đều đã kiểm thử lại.
- Không thay engine/provider bản đồ, API backend, thuật toán tối ưu/nhịp độ hay hợp đồng lưu phương tiện. Tọa độ, giá và giờ mở cửa thiếu vẫn là giới hạn dữ liệu hiện có.

Áp dụng hướng dẫn audit UI của dự án và Apple Taste: thao tác tại chỗ, giảm mật độ chữ bằng progressive disclosure, trạng thái dữ liệu rõ ràng, dùng lại component và luồng lưu hiện có.
