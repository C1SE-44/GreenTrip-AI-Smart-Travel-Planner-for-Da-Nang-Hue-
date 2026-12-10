# GreenTrip UI/UX System Specification

Cập nhật 09/12/2026. Phạm vi: frontend, kế thừa Planner/Explore đã được duyệt. Không đổi Map engine, hợp đồng API, dữ liệu hay tính năng nghiệp vụ. Desktop 1280px là phạm vi nghiệm thu lần này.

## 1. Luồng sản phẩm

| Route | Mục tiêu | Thành phần chính |
| --- | --- | --- |
| / | Giới thiệu, dẫn tới lịch mẫu hoặc AI | LandingPage, HeroSearchPill; giữ bố cục editorial riêng |
| /home | Chọn gói mẫu, địa điểm, hỏi AI | HomeDashboardView, TripPackagesSection, composer nổi; nội dung rộng tối đa 1360px |
| /explore | Tìm/lọc địa điểm và đối chiếu Map | ExplorePage, ExplorePoiCard, PoiMap |
| /chat | Thảo luận ý tưởng trước khi tạo chuyến | IdeationChatView, luồng chat và Map bên phải |
| /saved | Quản lý bộ sưu tập/địa điểm | SavedPlacesView; chi tiết bộ sưu tập chia danh sách/Map |
| /trips | Chọn/tạo/quản lý chuyến | Danh sách TripCoverCard, không lồng workspace chi tiết |
| /planner | Lập lịch và xem tuyến | TripItineraryView, TripCalendarView, ItineraryMapPanel; quay lại /trips |
| /profile | Hồ sơ, bảo mật | ProfileSettingsPage; giữ guest/auth guards |
| /login | Xác thực | LoginModal; không đổi email/password/OTP/Google logic |

## 2. Năm tầng hiển thị

1. Shell/navigation: identity, chuyển chế độ, actions ổn định. Sidebar 200px mở/68px gọn theo cấu hình hiện có; Planner toàn khung. Header workspace mục tiêu 60px. Không thêm header danh sách bên trên workspace chi tiết.
2. Scope/filter: một hàng gọn. AppSegmentedTrack dùng cho chuyển chế độ; category tabs và các bộ lọc độc lập không bị ép thành mode switcher. Nhiều lựa chọn được cuộn hoặc mở qua popover, không cắt nhãn.
3. Nội dung: canvas --gt-canvas, thẻ trắng --gt-surface, phân cấp bằng khoảng cách và bóng/hairline nhẹ. Không dùng blur trên thẻ văn bản. Thao tác phụ giữ chỗ bằng opacity, hiện khi hover/focus; thiết bị không hover vẫn thấy thao tác.
4. Map: .gt-floating-map-shell bao canvas/padding, .gt-floating-map-surface bao thẻ và cô lập stacking context. Chỉ đổi wrapper; giữ nguyên props, refs, providers, dữ liệu, zoom và routing.
5. Overlay: AppModalShell portal tới document.body, backdrop cố định, Escape/backdrop/close hiện có. Login giữ flow riêng nhưng dùng cùng bán kính/material. Không ép các flow xác thực/đặc thù sang API mới chỉ để đổi hình thức.

## 3. Token và kích thước

Nguồn chuẩn: src/styles/greentrip-tokens.css; styles dùng chung: workspace-surfaces.css; đặc thù Planner: plannerVisual.css.

| Thuộc tính | Giá trị/luật |
| --- | --- |
| Canvas / surface | #F5F5F7 / #FFFFFF |
| Accent | --gt-accent cho hành động chính/chọn; không phủ nền màu đậm diện rộng |
| Spacing | Grid 4/8px; outer workspace 16px 24px; danh sách gap 8–12px; grid gap 16–20px |
| Map padding desktop | 12px 24px 16px 8px; dưới breakpoint desktop giữ padding 12px |
| Card padding | Nhỏ 10px 14px; nội dung dài/form 20–24px |
| Nút | AppPillButton sm 32px, md 36px; CTA/form được nâng min-height rõ ràng lên 44–48px |
| Bán kính đồng tâm | Modal 28px; panel/Map 22px; card/popover 18px; ảnh/input 14–16px; pill 9999px |
| Scrollbar | 5px; thumb rgba(15,23,42,.13); track trong suốt; Firefox giữ bề rộng ổn định cả khi ẩn thumb |
| Typography | Heading tracking -0.02em; body tracking bình thường; số tiền/giờ/khoảng cách tabular-nums |
| Motion | Hover translateY(-2px), ảnh scale(1.03) theo component; 180ms --gt-ease; press scale(.97); reduced-motion tắt transform/transition |

AppPillButton secondary/tinted dùng nền đen .045, hover .08 và viền trong suốt. Tinted giữ chữ xanh, primary/brand/active vẫn có phân cấp. Variant photo dùng nền trắng opaque cho nút đặt trên ảnh để giữ contrast. CTA có min-height tùy ngữ cảnh không bị ép nhỏ.

## 4. Zero-Shift

- Danh sách và Lịch giờ khi cùng mở Map dùng cùng planner-list-pane--split và planner-aside--split, min-width Map 360px. Cả hai giữ scrollbar-gutter: stable.
- ItineraryMapPanel luôn mount trong wrapper đổi class hidden; isVisible={rightPaneTab === 'map'} được giữ nguyên. Không thay bằng render điều kiện khi mở AI/Di chuyển.
- hideRightPaneInCalendar là lựa chọn riêng được giữ qua chuyển mode; mặc định Lịch giờ đóng Map, người dùng mở/đóng thì quay lại giữ lựa chọn đó.
- Hover/focus không thêm dòng hay padding; dùng opacity/visibility, không display none làm đổi chiều cao.
- Modal fixed/portal không nằm trong ancestor transform hoặc đẩy/co cột nền. Menu không ảnh hưởng document flow.
- Không ép 0px cho hành động có chủ đích đổi không gian (bật/tắt/fullscreen Map). Zero-Shift đo khi đổi mode trong cùng trạng thái bố cục hoặc mở overlay, không phải khi người dùng yêu cầu đổi bố cục.
- Nghiệm thu bằng DOM bounding boxes trước/sau: header, cột trái, Map; kiểm tra node Map giữ nguyên và lựa chọn ngày/phạm vi còn nguyên. Không suy ra 0px từ build PASS.

## 5. Thành phần dùng chung

| Nhu cầu | Nguồn chuẩn | Nơi áp dụng |
| --- | --- | --- |
| Mode tabs | AppSegmentedTrack | Planner, Saved, ItineraryAddPlacesModal, PlannerAddIdeasModal; tránh thay category filters một cách máy móc |
| Pill buttons | AppPillButton | Header/toolbar/modal; gt-soft-pill cho legacy đang chuyển tiếp |
| Modal | AppModalShell | Gói, thêm điểm, giải thích, modal Home/Saved/Chat; auth wrapper đặc thù cùng material |
| Map shell | .gt-floating-map-shell + .gt-floating-map-surface | Explore, Saved, Chat, Planner; không đổi Map engines |
| Popover | .gt-apple-menu | HomeCityPicker, Saved collection menu; tương thích menu chuyên dụng của Planner |
| POI presentation | .gt-poi-card + tokens | ExplorePoiCard, RecommendationPoiCard, thẻ kết quả Chat; giữ carousel, reason, favorite/add handlers riêng |
| Scroll | index.css + .auto-hide-scrollbar | Toàn app; Planner chỉ bổ sung selector chuyên dụng |

Không gom 3 POI component thành một component nghiệp vụ lớn: chúng có hành động/dữ liệu khác nhau; thống nhất material và chuyển động ở tầng CSS. Không nhân bản dịch vụ hoặc state.

## 6. Glass, accessibility và lớp phủ

Glass chỉ dành cho toolbar Map, sticky chrome, composer, menu. Dùng --gt-glass-bg và blur(22px) saturate(185%). Overlay backdrop blur12px; nội dung modal opaque để dễ đọc. Login giữ bề mặt white95% hiện có.

Map surface tạo isolate z-0; z400–1250 của pane/control nằm bên trong. Shell/sticky controls z20–50; menu phải nằm trên content của container của nó. AppModalShell mặc định z1000 tại body; các caller có zIndexClass đặc thù giữ thứ tự lồng hiện có; Explanation/confirm z9999. Không sao chép z1250 của Map ra body để đè modal. Khi thêm overlay mới, kiểm tra với menu và Map đang mở thay vì dựa duy nhất vào một số z-index.

Keyboard focus rõ, nhãn ARIA giữ nguyên, Escape đóng, contrast preference dùng nền trắng + outline #737373, reduced-transparency tắt blur, reduced-motion tắt chuyển động. Giữ cảnh báo lỗi/validation có màu semantic và không xóa border cảnh báo hoặc đường grid thời gian cần thiết.

## 7. Bảo toàn và kiểm tra

- Không đổi backend, API, guest/auth, lưu trữ trip, ý tưởng vs lịch, transport/pacing/route, budget/CO₂, AI và export.
- Không sửa tests/planner-sync-logic.test.mjs. Chạy typecheck → test:unit → lint:ci → build.
- Desktop: /, /home, /explore, /chat, /saved, /trips, /planner, /profile, /login. Ghi rõ populated/empty/guest, console errors và blocker API. Không tuyên bố mọi route 0 lỗi khi backend không chạy.
- Báo cáo bằng chứng và số đo nằm ở docs/UIUX_SYSTEM_VERIFICATION.md. Tablet/mobile không nằm trong lượt nghiệm thu này theo yêu cầu người dùng.


## Bổ sung 10/12/2026: tải ưu tiên và Khách / tài khoản

- Header desktop 60px, đệm ngang 24px; nút header 36px, toolbar phụ 32px; chữ điều khiển 12px semibold. AppSegmentedTrack sm/md dùng 32/36px cho cả hai variant. Card POI dùng ảnh 4:3, bo 18px, tiêu đề 14px; heading trang 24px, heading mục 18px. Không ép các nút zoom/bản đồ theo nút toolbar.
- Khách mới có 0 planner. Bản dùng thử giới hạn 1 trip trên thiết bị. Mở tạo thêm sẽ gọi LoginModal; guard kiểm tra lại trước khi commit trip. Lịch tham khảo từ Landing cũng có thể lưu thành bản Khách đầu tiên.
- Danh sách tài khoản lấy từ server theo user_id; cache chỉ dự phòng theo tài khoản. Nhận bản Khách cần xác nhận, gán owner trước mạng, giữ backup nếu lỗi, dọn đúng bản sau server xác nhận. Không tự chuyển bản chưa xác nhận sang tài khoản mới. Logout/auth-change/storage đổi token reset state riêng tư.
- Saved cho Khách mở đăng nhập, không tạo yêu thích giả. Giữ luồng yêu thích/collection đã xác thực và request scope hiện có.
- Hiện trước preview công khai 24 POI từ website/CDN; cập nhật dần khi API trả từng trang, tối đa 2 request phân trang đồng thời. Preview và danh mục đầy đủ có namespace riêng; không dùng preview làm bằng chứng tải đủ. Khi API lỗi sau trang đầu, giữ nội dung đã hiện và báo dữ liệu chưa đầy đủ.
- Preview `public/catalogue-preview.json` lấy từ API POI công khai ngày 10/12/2026, cần cập nhật cùng các lần phát hành dữ liệu; không chứa token hay dữ liệu tài khoản. Giá/độ khả dụng chỉ là tham khảo đến khi API cập nhật.
- Lazy load domain không đang xem, giữ Suspense cục bộ để tải modal/bản đồ không làm mất giao diện nền.

- Leaflet CSS đóng gói từ dependency hiện có, tải cùng map chunk; bỏ stylesheet unpkg chặn render toàn trang.
