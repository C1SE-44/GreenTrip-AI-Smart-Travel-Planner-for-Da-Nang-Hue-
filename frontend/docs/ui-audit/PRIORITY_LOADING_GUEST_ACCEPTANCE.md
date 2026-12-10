# Tải ưu tiên và tách Khách / tài khoản — 10/12/2026

## Thay đổi
- Chỉ sửa frontend. Không sửa backend, repo tham chiếu; không commit/push hay đổi nhánh.
- CDN preview 24 POI công khai tại `public/catalogue-preview.json` cho lần mở đầu; API cập nhật từng trang, tối đa 2 trang đồng thời. Danh mục đầy đủ chỉ được cache sau kiểm tra phân trang/ID/tổng số; preview không được coi là danh mục đầy đủ.
- Preview session có namespace riêng, tối đa 100 POI / 24 giờ. Cache danh mục đầy đủ giữ TTL 10 phút. Retry xóa cache; generation guard ngăn request cũ ghi lại snapshot sau invalidation. Lỗi trang sau giữ dữ liệu đang hiện và thông báo chưa tải đủ.
- Tách lazy domain Planner/Overview, Chat, Profile, Saved, POI detail, CreateTrip và map; Suspense cục bộ giữ phần giao diện còn lại. Leaflet CSS đóng gói từ dependency hiện có, bỏ unpkg stylesheet chặn render.
- Không seed ba chuyến mẫu. Khách mặc định 0 trip; tối đa 1 bản local. Storage từ chối thêm/thay thế âm thầm bản đầu bằng ID khác. Tạo thêm mở đăng nhập. Landing cho tạo bản khách đầu tiên; lưu itinerary dùng nhánh guest sẵn có, không gửi server.
- Nhận bản khách cần xác nhận; gán owner trước mạng, giữ backup khi lỗi và dọn sau xác nhận server. Account cache phân vùng user_id; auth-change/storage đổi token dọn state riêng tư. Saved vẫn dùng cơ chế đăng nhập + request scope hiện có.
- Đồng cấp segmented 32/36px, ảnh POI 4:3 / bo 18px; heading Home 24/18px; thẻ Ý tưởng 176x168px (mobile 164x156px). Giữ header desktop 60px, điểm dừng 88px/ảnh 64px theo quy chuẩn đã có.

## Kiểm chứng
- API công khai online `/pois?page=1&limit=24`: HTTP 200, khoảng 2.30 giây, 114136 bytes JSON tại lần đo. Đây là một phép đo khi API sẵn sàng, không phải p95/cold-start.
- Build cuối: ExplorePage 455.41 kB, gzip 131.47 kB. Log bản trước trong chat khoảng 839 kB; giảm kích thước chunk không đồng nghĩa cùng tỷ lệ cải thiện LCP.
- Manifest build: static import closure của Explore không chứa map-vendor/PoiMap; map nằm ngoài đường tải eager của Home.
- typecheck PASS; test:unit 269/269 PASS; lint:ci PASS (0 lỗi, 89 warnings); build PASS. Sau sửa xử lý lỗi storage cuối, typecheck/build và 30 test account/POI/Copilot liên quan được chạy lại PASS.
- Test mới: hiển thị trang đầu trước trang sau chậm; CDN preview có nội dung trước API nhưng không thành canonical cache; khách 0/1 trip, chặn thay ID, không claim thiếu xác nhận, claim đúng tài khoản và giữ tài khoản khác rỗng. Các test ownership/cache cũ vẫn đạt.
- `git diff --check` đạt. Log tại `C:/Users/ngoho/Documents/Codex/perf-complete-*.log`, `perf-review-*.log`, `perf-final-targeted.log`.

## Giới hạn / kiểm tra sau triển khai
- Chưa deploy bản sửa này. Chưa đo LCP/INP/p95 trên production sau sửa.
- IAB không kết nối được localhost:5180 (connection refused), nên chưa xác minh giao diện thực tế, quy trình tạo/sửa/F5 trên browser và đăng nhập User A/B bằng server thật trong lượt này. Không thay thế kiểm thử đó bằng tài khoản/token giả.
- Preview là dữ liệu công khai tham khảo, cần cập nhật khi phát hành danh mục. Khi tải nền chưa xong, bộ lọc/số lượng chỉ phản ánh phần đã hiện và UI có thông báo; backend vẫn kiểm tra dữ liệu/quyền khi lưu.
- Backend hiện dùng Render. Nếu gói Free: https://render.com/docs/free#spinning-down-on-idle mô tả ngủ sau 15 phút không có traffic và bật lại khoảng 1 phút. Chưa kiểm tra gói đang dùng; frontend không loại bỏ được cold-start, DB/network hoặc LLM latency. Không đổi gói/billing/hosting.
- Smoke test khi deploy: mở Home mới/F5, API chậm/lỗi, lọc khi tải nền, mở map/POI detail; guest 0 -> 1 -> Login khi tạo thêm; guest Landing; đổi A -> B -> logout, hủy/nhận guest draft, Saved; responsive card/header trên các màn hình.