# Planner — Tuyến từng chặng, phương tiện, Tùy chỉnh và Hành trang

> Cập nhật sau phản hồi ảnh ngày 09/12/2026: sửa tiếp mô tả/logic ba phương án, thay native confirm bằng bảng so sánh và xử lý nguyên nhân bản nháp lặp. Xem [PLANNER_OPTIMIZATION_SYNC_FIX.md](PLANNER_OPTIMIZATION_SYNC_FIX.md). Các kiểm tra native confirm và tự đề xuất mode bên dưới là bằng chứng của phiên bản trước.

Ngày 09/12/2026. Đối chiếu tài liệu người dùng `1babbd8f-f39e-4566-9ff7-c51d4371f12f/Pasted text.txt`, đặc biệt bốn hạng mục mới tại mục 6. Người dùng đã cho phép mở rộng BE để lưu đủ phương tiện. Giữ nguyên các sửa lỗi và bằng chứng của [đợt BE trước](BE_INPUT_OUTPUT_ACCEPTANCE.md).

## Kết quả

- Map dùng lại geometry/provider hiện có, chia đường thành từng chặng theo thứ tự, gán màu và nét theo phương tiện đã lưu. Không thay engine Map.
- Bộ chọn dạng card có ô tô, xe máy, buýt, đi bộ và giữ lựa chọn tàu/ô tô liên tỉnh từ API. Xe máy, buýt và đi bộ lưu thật qua workspace API; guard tài khoản, owner, revision và fingerprint vẫn hoạt động.
- Tùy chỉnh mở trực tiếp từ header. Nhịp độ, ẩn/hiện chặng, ưu tiên địa phương, phương tiện mặc định và tối ưu giữ đường truyền vào logic thật.
- Hành trang dùng AppModalShell/AppSegmentedTrack, có món cá nhân, tiến độ, mốc nhắc và thông báo trong ứng dụng. Không còn hộp vàng an toàn biển trong modal này; các cảnh báo chuyến đi hiện có vẫn giữ nguyên ở thông báo.

## Những lỗi phát hiện thêm trong quá trình làm

1. **ETA không đổi dù đã chọn đi bộ:** Map ưu tiên `total_trip_duration_seconds` cũ hơn phép tính theo mode. Đã dùng duration hiện hành cho nhãn và callback. Browser xác minh 18,5 km đi bộ hiển thị khoảng 4 giờ 6 phút thay vì 46 phút.
2. **Mặc định không truyền tới tổng hỗn hợp:** nay số liệu các chặng đã xác nhận được cộng riêng theo nhóm khách; thiếu dữ liệu vẫn báo thiếu, không lấy 0 thay thế. Khi chưa có lựa chọn, giữ nhãn dự báo theo mặc định/mỗi khách.
3. **Mốc ưu tiên trong Drawer không đi tới route request:** thêm prop xuyên TripItineraryView → ItineraryMapPanel → ItineraryRouteMap, ánh xạ fast/budget/green_local tới profile API tương ứng. Cache vẫn phân biệt profile.
4. **Chờ workspace nhưng đã hiện các nút lựa chọn:** nay chờ khôi phục bản lưu trước khi hiện lựa chọn và có thử tải lại khi lỗi. Không coi màn hình thoáng chưa hydrate là mất dữ liệu.
5. **Lệch mô hình buýt FE/BE:** dự báo FE trước dùng 40 g/km, BE mô hình buýt điện dùng 25 g/khách-km. Đã đồng nhất dự báo Buýt xanh sang 25 theo cấu hình BE hiện có; cập nhật test giá trị cụ thể. Đây là mô hình của dự án, không phải đo đạc phát thải thực tế.
6. **Tổng khách nhưng thiếu phân loại độ tuổi:** preview nhận `human_count` để tính mô hình cho nhóm mà không tự đoán tuổi để tính vé. Nếu khai báo cả tổng và đủ độ tuổi thì phải khớp. Trường optional mới để null không đổi fingerprint cũ của payload phân loại tuổi.
7. **Lưu hành trang khi storage bị từ chối:** không cập nhật như đã lưu thành công; hiện lỗi để thử lại. Hành trang tải lại khi mở, đổi tài khoản hoặc storage đổi từ tab khác.

## Browser thật — desktop 1280×800

Tài khoản được cho phép; dùng chuyến QA Huế 2 ngày `7ba0add5-c455-4d12-8959-3add2ae0978d`. Các kiểm tra sau đã thao tác thật:

| Ca | Quan sát / kết quả |
| --- | --- |
| Nút Tùy chỉnh trên header | Mở Drawer trực tiếp, đóng được, overlay nằm trên Map |
| Thong thả | Nhãn mục tiêu đổi từ 3 xuống 2 điểm/ngày; không tự xóa điểm người dùng đã xếp |
| Hiện chặng di chuyển | Tắt: không còn nút đổi phương tiện của ba chặng; bật: hiện lại |
| Ưu tiên bản địa | Công tắc đổi trạng thái; test callback production xác nhận input PB09 thêm `local`, giữ nguyên sở thích đã chọn |
| Mặc định Đi bộ | Link Google Maps toàn tuyến có `travelmode=walking`; ETA cập nhật. Mặc định trong phiên không ghi đè mode đã xác nhận |
| Lưu ba phương tiện khác nhau | Chặng 1 đi bộ, chặng 2 buýt, chặng 3 xe máy. API GET độc lập xác nhận cả ba mode trong workspace revision 6 |
| Phân biệt đường Map | SVG thực: xanh `#047857`, dash `3, 7`, nét 4; xanh dương `#0284C7`, dash `10, 6`, nét 4,5; cam `#D97706`, nét liền 4 |
| Tổng ngày hỗn hợp | 18,5 km · 1 giờ 43 phút · khoảng 1,15 kg CO₂ cho nhóm; không còn báo thiếu khi đủ ba chặng này |
| Xem tuyến buýt | Summary đúng buýt/9,8 km/37 phút; link chặng có `travelmode=transit` |
| Tối ưu Tiết kiệm | Có bước xem trước/xác nhận; áp dụng thay đổi thật và hiện feedback. Hoàn tác phục hồi các điểm ban đầu |
| Hoàn tác rồi F5 | Khôi phục đúng mode đã lưu; API đọc lại vẫn 2 ngày/8 điểm, không mất điểm |
| Thêm đồ cá nhân và tick | Thêm `QA Áo dự phòng`; tick và mốc nhắc còn sau F5 |
| Chuông nhắc | Khi còn thiếu: hiện 11 món và nút mở hành trang. Tick đủ: tiến độ 100%, thông báo hành trang biến mất |
| Đóng modal | Nút đóng và Esc hoạt động; Map không tràn lên modal |
| Console cuối | `[]` error tại điểm kiểm tra cuối; không tuyên bố mọi trạng thái mạng đều không có warning |

Không chạy lại tablet/mobile theo yêu cầu desktop của người dùng. Một lần kích thước cửa sổ mặc định thay đổi được phát hiện; bằng chứng cuối đặt rõ 1280×800 và đã reset viewport khi xong.

## Ranh giới của số liệu

- Xe máy, buýt và đi bộ là **mô hình trên hành lang đường bộ tham khảo**. Không quảng cáo đã xác minh tuyến buýt, lịch chạy, lối đi hoặc hạn chế lưu thông theo phương tiện. Popover và summary chặng nêu rõ giới hạn này.
- Nguồn route/geometry không thay. Native provider capabilities vẫn ghi đúng OSRM driving; các mode mới là option mô hình, không làm giả khả năng của provider.
- Khi API route lỗi, tính Haversine ×1,25 và duration mô hình trên điểm thật; có nhãn ước tính, đường tham khảo và Thử lại. Không cache kết quả lỗi. Hai điểm đồng vị trí hợp lệ vẫn có khoảng cách 0.
- Tổng CO₂ chặng đã chọn là số của nhóm. Khi thiếu số khách hoặc nguồn CO₂ của một option, báo thiếu; không cộng dự báo mặc định vào tổng đã xác nhận. Dự báo mặc định ghi riêng `/khách`.
- Google Maps toàn tuyến dùng một phương tiện mặc định và có nhãn giải thích. Dùng Xem tuyến của từng chặng để mở mode tương ứng; không mô tả một link toàn tuyến là hỗ trợ đa phương tiện hỗn hợp.
- Nhắc hành trang hoạt động trong chuông khi mở ứng dụng/đến mốc, kiểm tra lại mỗi phút và khi mở thông báo. Không gửi email/push hoặc thông báo hệ điều hành khi đóng web. Mốc dùng giờ Việt Nam; ngày linh hoạt nhắc khi mở thông báo. Chọn Không cần nhắc hoặc chuẩn bị đủ sẽ ngừng nhắc.
- Hành trang/món cá nhân lưu theo tài khoản + ID chuyến trên thiết bị; không hứa đồng bộ sang thiết bị khác. Không nhập dữ liệu legacy chưa có owner.

## Kiểm tra tự động

| Kiểm tra | Kết quả |
| --- | --- |
| BE `backend/tests` | **1.111 PASS, 14 SKIP, 0 FAIL** |
| Chín nhóm isolated chạy riêng | **288 PASS, 0 FAIL**; 9 trong 14 mục skip ở lệnh tổng được chạy tại đây |
| Tổng BE | **1.399 PASS**, còn 5 ca live PostgreSQL chưa chạy |
| FE unit chính | **238/238 PASS** |
| FE toàn bộ test logic không dùng launcher Chromium riêng | **577/577 PASS** |
| TypeScript | PASS |
| Lint CI | PASS, 0 lỗi / 90 warnings |
| Production build | PASS; còn cảnh báo bundle >500 kB |
| Python compileall app/tests | PASS |

Runtime BE và cách cô lập môi trường giống [báo cáo BE](BE_INPUT_OUTPUT_ACCEPTANCE.md): Python có sẵn, FastAPI/Starlette/HTTPX runtime đặt riêng trong artifact; không sửa môi trường repo tham chiếu, không chạy seed/import lên DB người dùng. Các ca provider được mock theo ranh giới hiện có; không quy đổi thành kiểm chứng thực địa.

Test mới kiểm tra mốc giờ Việt Nam, món cá nhân/owner/trip, CO₂ hỗn hợp và thiếu dữ liệu, geometry có thứ tự, mode đã lưu, input PB09 khi bật local. BE thêm vòng ghi–đọc cho ba mode mới, mô hình theo số khách, bảo toàn fingerprint cũ và chặn tổng khách không nhất quán. Không sửa `planner-sync-logic.test.mjs`; SHA256 vẫn `ECFC64926E831186EEF73F9E77BC38463244700BFB4A06C4284FAED40B62A521`.

Không tuyên bố `npm test` gồm ba launcher Chromium cũ đã PASS. Ba script này vẫn thuộc giới hạn môi trường đã ghi ở đợt trước. Browser thật ở trên được kiểm tra qua CUA. Google OAuth/OTP thật, live PostgreSQL và độ chính xác thực địa của provider vẫn chưa được nghiệm thu.

## Phạm vi file

- BE: `app/transport/{schemas,service,estimation}.py`, `app/assistant/workspaces.py`; tests `test_transport_legs.py`, `test_g43_transport_workspace.py`.
- FE transport: `services/transport.ts`, `services/itineraryService.ts`, `TransportSegmentRow.tsx`, `TransportOptionsPanel.tsx`, `transportPresentation.ts`, `FocusedTransportSummary.tsx`.
- FE Map/Tùy chỉnh: `TripItineraryView.tsx`, `ItineraryMapPanel.tsx`, `ItineraryRouteMap.tsx`, `ItineraryCarbonBudgetPanel.tsx`; mới `routeLegPresentation.ts`, `TransportCarbonSummary.tsx`.
- Hành trang: `EcoPackingChecklistModal.tsx`, `TripNotificationsButton.tsx`, `utils/tripExportAndChecklist.ts`; mới `utils/packingReminders.ts`. Giữ nguyên phần export toolbar của modal và các luồng PDF/ICS hiện có.
- Tests FE: mới `planner-followup.test.mjs` (đã thêm vào test:unit); cập nhật `g43-transport-persistence.test.mjs`, `route-co2-opening-hours.test.mjs`; `package.json` không thêm dependency.
- Tài liệu: bổ sung `PRD.md`, `API_SPEC.md`, báo cáo này và link cập nhật báo cáo BE.

Giữ tất cả uncommitted changes. Không commit, push, reset, stash hoặc đổi branch. Branch đọc được: `feat/unified-ui-liquid-glass`, HEAD `33e8d8c327df2611964ccb383410fc1cebd9ca2c`. Lệnh Git status thông thường báo không ở worktree; không đổi Git config để khắc phục. Có baseline riêng cho các file giao diện chính trước sửa.

## Bằng chứng

Thư mục `C:\Users\ngoho\Documents\Codex\planner-followup-2026-12-09`:

- `browser-results.json`: viewport, SVG thực, text metric, hành trang, console, trạng thái đăng nhập.
- `live-persistence.json`: API GET độc lập xác nhận BUS/MOTORCYCLE/WALKING, revision 6, 2 ngày/8 điểm.
- `backend-final.log`, `backend-results.json`, chín log isolated; các log FE `.final.log`, `frontend-results.json`.
- Ảnh bổ sung: `walking-confirmed.jpg`, `bus-confirmed-after-reload.jpg`, `packing-personal.jpg`, `packing-notification.jpg`, `optimization-preview-applied.jpg`.

QA trip vẫn giữ nguyên 8 điểm sau hoàn tác, có ba mode mới đã lưu. Checklist của chuyến QA còn món `QA Áo dự phòng`, tất cả mục đang tick đủ, nhắc Trước khởi hành 1 ngày. Không xóa dữ liệu thử vĩnh viễn. Kết thúc vẫn đăng nhập tài khoản kiểm thử.

![Ba chặng, ba kiểu phương tiện](C:/Users/ngoho/Documents/Codex/planner-followup-2026-12-09/mixed-modes-final.jpg)

![Hành trang dùng modal và segmented chung](C:/Users/ngoho/Documents/Codex/planner-followup-2026-12-09/packing-final.jpg)
