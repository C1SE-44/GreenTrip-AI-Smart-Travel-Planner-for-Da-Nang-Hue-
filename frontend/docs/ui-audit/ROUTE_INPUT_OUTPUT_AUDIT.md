# GreenTrip — Route & Input–Output Audit

> Cập nhật tiếp theo ngày 09/12/2026: đã thực hiện kiểm tra BE, sửa auth return/save mẫu/va chạm ID và nghiệm thu khách → đăng nhập → F5. Xem [BE_INPUT_OUTPUT_ACCEPTANCE.md](BE_INPUT_OUTPUT_ACCEPTANCE.md). Các mục PARTIAL và “backend chỉ đọc” bên dưới mô tả đợt trước; không dùng thay cho kết quả mới.

Ngày kiểm tra: 09/12/2026. Phạm vi sửa: `D:\ĐỒ ÁN\repo-develop\frontend`. Trình duyệt thật tại `localhost:5175`, desktop 1280×800. Không kiểm tra tablet/mobile theo yêu cầu hiện tại của người dùng. Backend chỉ đọc đối chiếu, không sửa. Không thay Map provider, tile source, routing engine hoặc hợp đồng API; không chạy Git mutation.

## Kết quả chính

Đã sửa đường truyền Home → Explore; ẩn điểm đã xếp khỏi cả hai nhóm gợi ý; mở rộng cụm hai thành phố cho Map dùng chung; giữ trip/tab trong URL để tải lại Planner; sửa số liệu khi xem một chặng; đồng nhất số xem trước bộ lọc Explore với kết quả áp dụng.

Không tuyên bố toàn bộ E2E đều PASS. Các ca đã thực hiện, giới hạn và phần chỉ có kiểm tra tự động được tách dưới đây. Các tiêu chí audit GreenTrip được áp dụng: phạm vi dữ liệu, đồng bộ nhiều panel, trạng thái lưu/lỗi, progressive disclosure, overlay và khả năng khôi phục. Đây là kiểm toán chức năng theo route; không chấm điểm thiết kế tổng thể hoặc xác nhận WCAG toàn sản phẩm.

## Các thay đổi

| Vấn đề | Sửa ở đâu | Hành vi sau sửa |
| --- | --- | --- |
| Home bỏ rơi city/query khi sang Explore | `HomeDashboardView.tsx`, `exploreNavigation.ts`, `ExplorePage.tsx` | Enter và nút Khám phá dùng cùng handler; city, q, category được mã hóa trong URL; F5 giữ input |
| Gợi ý lặp lại POI đã xếp | `TripItineraryView.tsx` | Cả PB09 và nhóm liên quan loại điểm thuộc `scheduledPoiIds`; ý tưởng chưa xếp vẫn hiện; có trạng thái hết kết quả |
| URL mất chuyến/tab khi tải lại | `exploreNavigation.ts`, `ExplorePage.tsx` | Link chứa trip ID và itinerary/ideas/calendar; chờ danh sách chuyến của chủ tài khoản tải xong mới phục hồi; không reset tab mỗi lần metadata đổi |
| Mixed-city Map chưa gom tỉnh ngoài Planner | `plannerMapScope.ts`, `PoiMap.tsx` | Tự phát hiện hai thành phố; zoom <11.5 nhóm theo tỉnh, đếm tất cả POI được truyền vào; bấm tỉnh vào zoom ≥12; hover không kích camera effect trong scope này |
| Xem một chặng vẫn hiện số liệu cả ngày theo mode mặc định | `ItineraryRouteMap.tsx`, `FocusedTransportSummary.tsx`, `transportPresentation.ts` | Dùng cặp stop ID có thứ tự để lấy lựa chọn đã xác nhận; hiện km/phút/CO₂ có sẵn từ option; không bịa CO₂ khi thiếu; chú thích đường bộ tham khảo nếu chọn tàu |
| Sao bị bỏ qua ở category all | `ExplorePage.tsx` | minRating áp dụng cho mọi danh mục |
| Modal lọc báo 167 nhưng kết quả Huế có 119 | `ExploreFilterModal.tsx`, `ExplorePage.tsx` | Preview và Apply dùng cùng draft và selector trong scope city/search/map; bỏ thuật toán đếm riêng; browser xác nhận 119/119 |

Mức giá vẫn bám `budget_tier` của dữ liệu/API. Không đổi taxonomy giá, search ranking, logic xanh hoặc scheduler chỉ để làm kết quả trông phù hợp hơn.

## Bản đồ route và state

| Route | Input → chủ sở hữu state → output |
| --- | --- |
| `/` | Hero city/days → lịch mẫu → SampleItineraryModal; AI prompt → Chat |
| `/login`, `/register`, `/onboarding` | Navbar/LoginModal → auth session và return intent; các nhánh OTP/OAuth không kiểm tra lần này |
| `/home` → `/explore` | Home city/query/category → URL → ExplorePage filter state → danh sách và PoiMap |
| `/chat` → `/planner` | Chat stream, selected IDs, history/outline → ideationDraft/CreateTripCopilotModal → trip metadata/ideas → Planner |
| `/saved` → `/planner` | SavedPlacesContext/collection → BuildTripFromCollectionModal → itinerary + trip metadata → account save hoặc local pending draft |
| `/trips`, `/planner`, `/my-trips` | ExplorePage chọn chuyến, URL phục hồi workspace; `/my-trips` là redirect; TripItineraryView sở hữu plan, Calendar và Map nhận cùng plan |
| `/profile` | ProfileSettingsPage local form → validation → profile API; ảnh local preview/crop tách khỏi nút upload |
| `/verify-email`, `/admin`, `/demo-qr` | Giữ nguyên; không thực hiện xác thực token/quản trị lần này |

## Ma trận kiểm thử thực tế

### 1. Landing và đăng nhập — PARTIAL

- PASS: chọn Huế, 3 ngày, mở đúng lịch mẫu và có Ngày 3; Escape đóng modal.
- PASS: đăng nhập lại bằng tài khoản được cho phép trong luồng khôi phục lỗi phiên; kết thúc vẫn giữ đăng nhập.
- Chưa chạy đủ tích tất cả city × 1–4 ngày; chưa kiểm tra Landing AI prompt transfer, email sai, OTP, Verify Email hoặc Google OAuth.
- Khi đăng nhập lại từ thông báo lỗi, đã tới Explore thay vì tự mở đúng chuyến đang lưu. Chưa xác định nguyên nhân returnTo; người dùng có thể mở lại chuyến từ danh sách, dữ liệu thử không mất. Không đánh dấu toàn bộ auth handoff PASS.

### 2. Home → Explore — PASS các ca đã chọn

- Enter: Huế + `bún bò` → URL giữ city/q; Explore điền đúng; F5 vẫn giữ.
- Click: Huế + `Thiên Mụ` + Di tích & Di sản → URL có `tab=di-tich`, `city=Huế`, `q=Thiên Mụ`; đúng tab và ô tìm kiếm.
- PASS: áp dụng `$` tại Huế; preview và output cùng 119 sau sửa. Chi tiết Angarden mở đúng tên, địa chỉ, ảnh và Map.
- PASS: Map mixed có Huế 7 / Đà Nẵng 32; bấm Huế vào đúng bản đồ Huế.
- Chưa thao tác hover bằng browser; chống camera nhảy được đối chiếu source. Không khẳng định mọi ghim luôn bằng số thẻ: curated view có thể bổ sung điểm yêu thích; zoom chi tiết vẫn có cơ chế giới hạn ghim cũ. Không thay đổi hành vi này.
- Search dùng chuẩn hóa dấu và AND các từ qua nhiều trường, gồm mô tả. Kết quả tên không chứa từ khóa chưa đủ chứng minh search sai.

### 3. Chat → Planner — PASS metadata/selected IDs; PARTIAL lịch tự xếp

- AI stream thật trả về 4 POI; chọn Cơm Hến Bà Cam và An Nhiên Garden Vegetarian.
- Form tạo chuyến nhận đúng Huế, 20–22/12/2026, 3 ngày, 2 khách, 3 triệu và hai điểm đã chọn.
- Chuyến mới hiện CTA tự động xếp 2 điểm. Hai điểm xuất hiện trong lịch sau thao tác xếp.
- Với cùng input có chọn rõ food/culture, top 10 PB09 của chuyến Chat và chuyến tạo form có cùng tên và thứ tự. Đây là parity của gợi ý, không phải chứng minh mọi lịch tự xếp giống tuyệt đối.
- Source giữ history/outline qua ideationDraft; chưa kiểm tra hồi cứu toàn bộ hội thoại trong Planner hay AI inline sửa lịch. Scheduler hiện có có thể thêm mục nghỉ/ý tưởng; chưa đối chiếu toàn bộ output auto-schedule từng ngày.

### 4. Saved → Planner — PASS khôi phục; lần lưu đầu gặp lỗi phiên

- Tạo bộ sưu tập QA riêng; thêm Coffee/Chùa; tìm và lọc; bỏ Chùa khỏi bộ sưu tập thử. Không bỏ tim hoặc xóa điểm của người dùng.
- Collection cuối có đúng 2AM Coffee. Xếp lịch 2 ngày/2 khách tạo đúng điểm này, ghi chú nguồn bộ sưu tập.
- Lần lưu đầu báo phiên không hợp lệ/hết hạn, giữ nháp và hiện đường đăng nhập lại. Sau đăng nhập, chuyến xuất hiện trong danh sách; mở và F5 khôi phục đúng điểm, không còn chỉ báo chờ lưu.
- Ngày khởi hành của ca Saved thực tế để trống; metadata là thời gian linh hoạt. Không coi thao tác thử nhập ngày là thành công.
- Theo source, thao tác ghi là `POST /api/my-trips`, payload itinerary gồm trip_id, days/stops và metadata (title, destination, daysCount, peopleCount, savedPlaces/ideas…), không gửi credentials vào tài liệu này. Nhánh lỗi giao diện tương ứng 401; warning ghi phiên hết hạn. Không lưu bản HTTP request/response đầy đủ, không kết luận đây là bug backend.

### 5. Planner — PASS đồng bộ các ca đã chọn; PARTIAL fault/parity matrix

- Thêm Bún Bò Bà Tuyết/Cơm Hến Bà Cam → biến mất ở cả hai nhóm gợi ý; Danh sách/Lịch/Map cập nhật.
- Xóa Cơm Hến từ Lịch → Danh sách và Map đổi; F5 giữ chuyến/tab/dữ liệu. Thêm lại từ ý tưởng chưa xếp hoạt động.
- Sửa 3 → 4 ngày đi qua preview chưa lưu và xác nhận; Calendar phản ánh 4 ngày.
- Chặng có option Ô tô: lưu lựa chọn, Xem tuyến hiện `Ô tô · 1,8 km · 2 phút`; không còn số mặc định của cả ngày. API ca này không cung cấp CO₂, nên không hiển thị số ước đoán thay thế.
- Chưa chạy browser fault injection offline/timeout/409 hoặc guest F5. Unit có kiểm tra tài khoản, draft pending, conflict và cô lập owner. Không quy đổi unit PASS thành browser PASS.
- Chưa chứng minh đầy đủ parity của lịch giữa cả 4 đầu vào (đặc biệt AI inline và sửa mọi metadata), hoặc độ chính xác thực địa của geometry từng phương tiện.

### 6. Profile — PASS validation/preview; chưa ghi hồ sơ thật

- Nhập SĐT `abc`, Lưu → báo 9–15 chữ số, không ghi dữ liệu sai.
- Dùng ảnh chụp thử local để chọn ảnh, mở crop, xoay và hủy. Modal render và thao tác đúng, không thay avatar tài khoản.
- Chưa submit tên/SĐT hợp lệ hoặc upload avatar lên API. Không thay mật khẩu.

## Kiểm toán cơ chế lõi theo mã nguồn

- CO₂: FE có hệ số driving 171, motorcycle 72, transit 40, walking 0 g/km; tính từ khoảng cách không âm và so với baseline ô tô. Đây là hệ số đang triển khai, chưa xác minh độc lập độ phù hợp khoa học. Tổng ngày/chuyến vẫn theo mode mặc định, **chưa tổng hợp lựa chọn từng chặng**; nhãn hiện có đã nói rõ giới hạn. Phần sửa chỉ làm summary chặng trung thực với option đã xác nhận.
- Scheduler: giữ nguyên gom thành phố, pacing, thời lượng, nghỉ trưa và các kiểm tra giờ. Unit scheduler/saved collection hiện có được chạy lại. Không coi các nhận định trong tài liệu về tất cả lỗi 422/ràng buộc backend là đã kiểm nghiệm E2E.
- Deep link: phục hồi trip/tab không phụ thuộc duy nhất `location.state.quickLaunchTrip`; chỉ mở ID trong danh sách chuyến của owner hiện tại. Không giải quyết bằng cách bỏ auth guard.
- Green ranking: FE `rankPoisForYou` có ưu tiên isGreen +35 và ecoScore/10. Backend source xác nhận fallback local-business 0.8/khác 0.5 khi thiếu green_score; khi có preference, trọng số preference 0.90. Chưa đánh giá offline precision/recall, không gọi thuật toán “rất tốt” chỉ vì có code.
- Backend feature extractor: source có TfidfVectorizer unigram/bigram, text metadata/vibes/DNA và MinMaxScaler numeric. Chỉ đọc, không sửa hoặc chạy test backend.
- Explore preview đã bỏ logic đếm riêng từng mức giá khác với list; giờ dùng chính selector áp dụng. Quy tắc local-authentic vẫn dựa dữ liệu backend/KG theo hợp đồng cũ.

## Vấn đề còn lại và hướng kiểm tra

| Ưu tiên | Trạng thái | Vấn đề / tác động | Hướng tiếp theo |
| --- | --- | --- | --- |
| P1 | Xác nhận source/UI | Tổng CO₂ mặc định chưa cộng option từng chặng; có thể bị hiểu là tổng đã xác nhận | Thiết kế rõ semantics ước tính/tổng confirmed trước khi đổi tính toán; giữ trạng thái thiếu dữ liệu |
| P2 | Quan sát | Re-login đưa tới Explore, phải tự mở chuyến | Tái hiện riêng returnTo/guest-save intent; chưa sửa auth theo giả định |
| P2 | Giới hạn dữ liệu | Transport ca nội đô chỉ trả Ô tô, CO₂ unavailable | Không thêm lựa chọn hoặc số giả; kiểm tra endpoint với tuyến liên tỉnh trong đợt riêng |
| P2 | Chưa xác minh | Guest/offline/409 browser, AI inline parity, OAuth/OTP | Chạy fixture cô lập và kiểm tra không làm mất draft/chuyển owner |
| P3 | Còn trên build | Main bundle >500 kB | Phân tích bundle rồi tách theo route; không tự đổi cấu trúc ứng dụng trong đợt audit |

Không có cơ sở để lập thêm “top 10 lỗi” chỉ để đủ số lượng. Những trường hợp click/đóng trong lúc đang tải không được ghi là race bug khi chưa tái hiện ổn định.

## Kiểm tra tự động cuối

Chạy tuần tự sau tất cả thay đổi source/test:

| Lệnh | Kết quả |
| --- | --- |
| `npm run typecheck` | PASS, exit 0 |
| `npm run test:unit` | PASS, 227/227, 0 fail/skip |
| `npm run lint:ci` | PASS, 0 errors / 90 warnings |
| `npm run build` | PASS, exit 0; còn cảnh báo chunk >500 kB |

`tests/planner-sync-logic.test.mjs` không sửa; SHA256 trước/sau: `ECFC64926E831186EEF73F9E77BC38463244700BFB4A06C4284FAED40B62A521`.

Console error samples ở các điểm kiểm tra cuối là `[]`; đã có warning thật khi save với phiên hết hạn. Không tuyên bố “không có warning/error ở mọi thời điểm”. Không ghi lại token/password. Git status không đọc được vì Git báo không truy cập được worktree path; không sửa cấu hình Git để né lỗi này. Các file trước sửa được lưu vào baseline riêng.

## Files sửa trong đợt này

- `src/components/home/HomeDashboardView.tsx`
- `src/pages/ExplorePage.tsx`
- `src/components/poi/PoiMap.tsx`, `ExploreFilterModal.tsx`
- `src/components/planner/TripItineraryView.tsx`, `ItineraryRouteMap.tsx`, `plannerMapScope.ts`
- Mới: `src/components/explore/exploreNavigation.ts`, `src/components/planner/FocusedTransportSummary.tsx`, `transportPresentation.ts`
- Tests: `home-dashboard.test.mjs`, `planner-calendar-presentation.test.mjs`, `g43-transport-persistence.test.mjs`
- Báo cáo này. Không đổi source của Home/Planner để redesign lại giao diện.

## Dữ liệu thử còn lại

Không xóa vĩnh viễn dữ liệu khi chưa có xác nhận. Tài khoản vẫn đăng nhập.

- `trip_1796816221611` — QA Route 09-12…; sau kiểm tra là 4 ngày, 2 điểm đang xếp.
- `trip_1796816778198` — QA Route Chat 09-12…; 3 ngày, có các điểm từ Chat.
- `trip-col-086f7271-67ff-4445-a1dc-a6be9516649a` — QA Route Saved 09-12; linh hoạt 2 ngày, 2AM Coffee.
- Bộ sưu tập `QA Route 09-12 · Bộ sưu tập thử`, còn 1 địa điểm. Favorite gốc vẫn 4.
- Một hội thoại QA trong Chat. Không thay profile/avatar thật.

## Bằng chứng

Thư mục: `C:\Users\ngoho\Documents\Codex\route-flow-audit-2026-12-09`.

- `evidence/results.json`: quan sát thực tế theo từng ca, gồm lỗi trước sửa và kết quả sau sửa.
- `baseline/`: bản gốc trước thay đổi của những file đã có.
- `typecheck.final.log`, `test-unit.final.log`, `lint-ci.final.log`, `build.final.log`.
- Ảnh: `home-explore-hue-search.jpg`, `explore-city-clusters.jpg`, `explore-hue-drilldown.jpg`, `landing-hue-3days.jpg`, `suggestions-after-add.jpg`, `calendar-delete-list-sync.jpg`, `confirmed-leg-metrics.jpg`, `metadata-four-days-calendar.jpg`, `chat-to-planner.jpg`, `saved-schedule-api-failure.jpg`, `saved-trip-reloaded.jpg`, `profile-invalid-phone.jpg`, `profile-crop-preview.jpg`, `filter-preview-count-fixed.jpg`, `filter-applied-count-fixed.jpg`.

![Map chia cụm hai thành phố](C:/Users/ngoho/Documents/Codex/route-flow-audit-2026-12-09/evidence/explore-city-clusters.jpg)

![Số liệu chặng đã xác nhận](C:/Users/ngoho/Documents/Codex/route-flow-audit-2026-12-09/evidence/confirmed-leg-metrics.jpg)

![Bộ lọc xem trước đúng 119 điểm](C:/Users/ngoho/Documents/Codex/route-flow-audit-2026-12-09/evidence/filter-preview-count-fixed.jpg)
