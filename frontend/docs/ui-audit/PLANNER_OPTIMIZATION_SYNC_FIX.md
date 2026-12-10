# Planner — sửa tối ưu và trạng thái bản nháp

Ngày 09/12/2026. Phạm vi: ba phương án trong Tùy chỉnh, tối ưu thứ tự và cơ chế lưu. Giữ nguyên toàn bộ engine/provider Map, BE và các thay đổi đang có. Tiếp nối [đợt phương tiện và hành trang](PLANNER_ROUTE_PACKING_ACCEPTANCE.md).

## Phát hiện và cách xử lý

1. **“Nhanh nhất” không có cơ sở giao thông thời gian thực.** Thuật toán hiện có là nearest-neighbor + 2-opt theo khoảng cách tọa độ có hệ số đường vòng. Đổi nhãn thành **Gọn tuyến**, nêu giới hạn và không khẳng định nghiệm tối ưu toàn cục. Khi không tìm được phương án phù hợp, báo không tìm thấy cải thiện thay vì khẳng định lịch đã tối ưu.
2. **Tiết kiệm/Xanh tự chọn buýt dù không có giá vé hoặc tuyến được xác minh.** Bỏ tự đổi mode; giữ mặc định và lựa chọn từng chặng. **Giảm chi phí** chỉ xét điểm cùng loại, có giá tham khảo hợp lệ thấp hơn; giá chưa biết không bị coi là miễn phí. **Bản địa ít đông** yêu cầu hồ sơ bản địa/cộng đồng và không phải hotspot, không sử dụng dữ liệu độ đông trực tiếp.
3. **Xếp giờ luôn cộng 15 phút và có thể dồn giờ vào cuối ngày.** Dùng thời gian di chuyển mô hình theo mode mặc định; giữ khoảng nghỉ; từ chối thứ tự gây vượt 23h hoặc lệch giờ mở cửa đã biết. Điểm thay thế phải phù hợp khung giờ và khoảng di chuyển lân cận theo mô hình. Chưa có bộ giải ràng buộc theo giao thông thực tế/phương tiện hỗn hợp.
4. **Hộp `window.confirm` dài, hiển thị cả ngày trống và raw `transit`.** Thay bằng AppModalShell + AppPillButton, so sánh hiện tại/đề xuất theo ngày thực sự thay đổi. Hủy/Esc không lưu; chỉ Áp dụng và lưu mới đổi lịch. Có chặn áp dụng khi lịch đã đổi trong lúc xem; kiểm tra vòng focus bằng bàn phím. Một ngày riêng cũng đi qua cùng modal và có Hoàn tác.
5. **Header đỏ “Chưa lưu” chỉ vì còn thông báo bản nháp cũ.** Trước đây `saveError` nhận mọi `errorMessage`. Nay chỉ lỗi lưu hiện hành mới đi vào header; thông báo bản sửa lịch sử không bị coi là lỗi lưu của bản đang xem.
6. **POST lịch và PATCH thông tin dùng cùng revision nhưng trước đây có hàng đợi riêng.** Dùng một hàng đợi theo tài khoản/chuyến cho hai thao tác trong cùng tab. Mốc revision được lấy khi thực thi; caller không chụp mốc quá sớm. Phản hồi timestamp cũ không được làm lùi revision đã xác nhận, gồm độ chính xác microsecond.
7. **Máy chủ đã lưu nhưng mất phản hồi → lần thử lại 409 → bản nháp kéo dài.** Khi gặp 409, đọc bản thuộc tài khoản và chỉ xác nhận thành công nếu toàn bộ nội dung tương đương (bỏ timestamp/điều kiện ghi, chuẩn hóa nullable). Nội dung khác vẫn giữ nguyên bảo vệ xung đột. Bản sao xung đột lịch sử trùng hoàn toàn với bản máy chủ được hòa giải khi tải.
8. **Sau lưu thành công, React vẫn có thể giữ `expected_updated_at` cũ/`__missing__`.** `saveSnapshot` trước đây chỉ cập nhật `updated_at`. Nay xóa điều kiện ghi cũ khỏi state/ref và các chỉnh sửa mới đang chờ sau khi chính thao tác ghi đó được máy chủ xác nhận. Không dùng cách này sau lỗi ghi; xung đột thật vẫn được bảo vệ.

## Ba lựa chọn thực sự làm gì

| Lựa chọn | Hành vi | Không khẳng định |
| --- | --- | --- |
| Gọn tuyến | Sắp xếp lại điểm trong ngày, giữ địa điểm, xét giờ/nghỉ theo mô hình | Nhanh nhất theo giao thông trực tiếp |
| Giảm chi phí | Gom tuyến và có thể đề xuất đổi điểm cùng loại có giá thấp hơn | Buýt luôn rẻ hơn hoặc đây là tổng giá chuyến đi |
| Bản địa ít đông | Gom tuyến và có thể đổi hotspot sang điểm bản địa theo hồ sơ | Độ đông hiện tại hoặc chắc chắn giảm CO₂ thực tế |

Modal ghi rõ chi phí địa điểm tham khảo cho nhóm, chưa gồm vé xe. Số liệu CO₂ theo mode mặc định không còn được dùng làm lời hứa giảm phần trăm sau áp dụng khi người dùng có lựa chọn hỗn hợp theo chặng.

## Kiểm tra desktop thực tế

Trình duyệt CUA, viewport mặc định **1280×720**, tài khoản kiểm thử được cho phép. Chuyến QA `7ba0add5-c455-4d12-8959-3add2ae0978d`, 2 ngày/8 POI/2 khoảng nghỉ.

- Mở ba phương án: bảng so sánh đúng các ngày thay đổi; không còn JavaScript confirm.
- Hủy và Esc: tên/thứ tự lịch giữ nguyên; Esc đóng bảng so sánh, giữ Drawer Tùy chỉnh bên dưới.
- Focus: Shift+Tab từ nút đóng quay về Áp dụng và lưu.
- Gọn tuyến: dự báo khoảng cách 23,1 → 16,2 km, chi phí địa điểm 1.110.000 → 1.110.000 ₫. Đây là số liệu tọa độ tham khảo, khác số tuyến provider trên Map có thể cập nhật sau.
- Áp dụng: giờ/thứ tự đổi thật, chờ lưu xong rồi F5 vẫn còn.
- Hoàn tác: phục hồi đúng lịch, chờ lưu xong rồi F5 vẫn đúng. API GET độc lập xác nhận lại toàn bộ stop ID/thứ tự/giờ bằng bản trước kiểm thử; giữ 8 POI và 2 khoảng nghỉ. Các lựa chọn phương tiện đổi ngữ cảnh được hiển thị Chọn lại thay vì gán nhầm.
- Sau F5: không có alert bản nháp, không có Chưa lưu trên header; console error cuối `[]`. Không suy rộng kết quả này thành mọi lỗi mạng đều hết.
- Giữ đăng nhập. Không xóa các bản nháp khác hoặc dữ liệu chuyến khác. Bản sao khác nội dung thật sự vẫn cần người dùng xem lại, không tự ghi đè hoặc xóa.

Các nhánh 409 thật, mất phản hồi, tạo mới, hàng đợi PATCH/POST và chỉnh sửa trong khi lưu được kiểm tra bằng test production-service/callback có mock API. Không cố tạo xung đột trên trình duyệt của người dùng; không tuyên bố đã tái hiện chính xác mọi nguyên nhân trong ảnh Chrome của họ.

## Kiểm tra tự động

Kết quả và log nằm tại `C:\Users\ngoho\Documents\Codex\planner-optimization-fix-2026-12-09`.

- FE unit: **252 PASS** (bao gồm bộ concurrency vừa đưa vào lệnh unit).
- Toàn bộ logic FE trừ ba launcher Chromium riêng: **583 PASS**.
- TypeScript, lint CI, production build: PASS. Lint còn 90 warnings; build còn cảnh báo chunk lớn sẵn có.
- Kiểm tra tập trung cuối: thêm ca production callback xóa create-only baseline; giữ các ca owner isolation, offline, 409 thật, lưu nhanh liên tiếp. Ca tối ưu kiểm tra giá chưa biết, sai loại, đóng cửa, thời gian đi bộ/ô tô và lịch quá muộn.
- Không sửa `planner-sync-logic.test.mjs`. Không thay BE trong đợt này, không tính 1.399 ca BE của đợt trước thành ca vừa chạy lại.
- Một lượt chạy rộng ban đầu vô tình gồm hai launcher cũ và chúng không mở được Chromium debugging endpoint. Lượt logic cuối loại đúng `account-settings.test.mjs`, `explanation.test.mjs`, `saved-places.test.mjs`. Không tuyên bố toàn bộ `npm test` PASS; kiểm tra trình duyệt thật dùng CUA như trên.

## Phạm vi file và bảo toàn

- `src/services/itineraryService.ts`: tối ưu, so sánh nội dung, hàng đợi và hòa giải lưu.
- `src/services/tripService.ts`, `src/pages/ExplorePage.tsx`: nối PATCH vào hàng đợi chung, bỏ snapshot revision sớm.
- `src/components/planner/TripItineraryView.tsx`: preview/apply/undo và trạng thái lưu.
- `src/components/planner/ItineraryCarbonBudgetPanel.tsx`: nhãn và hướng dẫn đúng hành vi.
- Mới `src/components/planner/OptimizationPreviewModal.tsx`.
- `tests/g2-trip-concurrency.test.mjs`, `tests/multi-objective-tradeoff.test.mjs`, `package.json`: hồi quy có ý nghĩa và thêm concurrency vào unit.

Đã chụp baseline các file chính trước sửa. Git status/diff vẫn bị lỗi truy cập worktree từ môi trường hiện tại; không đổi Git config, không reset/stash/commit/push hoặc chép đè bản cũ. Các thay đổi đều là patch vào phạm vi trên.

## Giới hạn còn lại

- Không có dữ liệu giao thông, độ đông hoặc giá vé thời gian thực; chưa phải bộ giải tối ưu toàn chuyến theo phương tiện hỗn hợp đã xác nhận.
- Giá tham khảo chưa đầy đủ được báo thiếu; giờ mở cửa không biết không được quảng cáo đã xác minh.
- Chưa kiểm thử lại tablet/mobile, Google OAuth/OTP thật hoặc live PostgreSQL trong đợt sửa frontend này.
- Bảo vệ xung đột giữa các thiết bị vẫn cần thiết. Hệ thống giữ bản sửa khác thật sự thay vì im lặng ghi đè bản mới trên máy chủ.

![Bảng so sánh thay hộp xác nhận](C:/Users/ngoho/Documents/Codex/planner-optimization-fix-2026-12-09/route-preview-final.jpg)

![Lịch được phục hồi sau hoàn tác và F5](C:/Users/ngoho/Documents/Codex/planner-optimization-fix-2026-12-09/restored-after-reload.jpg)
