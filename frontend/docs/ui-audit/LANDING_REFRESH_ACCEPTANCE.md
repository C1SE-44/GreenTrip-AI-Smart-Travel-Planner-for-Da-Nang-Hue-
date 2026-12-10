# Landing refresh — kiểm chứng 10/12/2026

## Phạm vi đã sửa

- Logo ở header, footer và sidebar ứng dụng là liên kết về `/`. Nút thu gọn sidebar được tách riêng khỏi logo.
- Header landing có “Trang chủ” đi `/home`. Từ tablet trở xuống dùng menu thu gọn, nền trắng rõ chữ.
- Thay đúng ba ảnh hero người dùng chỉ định, giữ hai ảnh địa phương còn lại. Không thay ảnh trong dữ liệu POI.
- Hero dùng chữ trắng, một lớp nền tối để đọc chữ; bỏ nền viên thuốc quanh đoạn giới thiệu, hình người trang trí và hiệu ứng quét ảnh.
- Carousel đổi ảnh mỗi 7 giây, có dừng/tiếp tục và trước/sau; tự dừng khi rời hero, ẩn tab, mở lịch mẫu hoặc bật reduced motion. Chỉ mount ảnh hiện tại, ảnh kế tiếp và hai ảnh cần cho chuyển cảnh.
- Nội dung còn: hero, ba bước sử dụng, ba thẻ hướng đi, giới thiệu dự án, FAQ, footer.
- Gỡ khối so sánh, các tình huống dạng lời chứng thực, CTA ảnh lớn cuối trang, CTA thử lịch lặp ở phần hướng dẫn và ba liên kết lịch lặp ở footer. Chức năng khám phá, AI, Planner, Saved, CO₂ và xuất lịch vẫn truy cập qua ứng dụng.
- Ba thẻ hướng đi dùng ảnh local; landing không gọi toàn bộ catalogue chỉ để dựng thẻ giới thiệu. Lịch mẫu vẫn lazy load khi bấm.

## Ảnh người dùng cung cấp

| File trong Downloads | Asset local | Nội dung dùng |
| --- | --- | --- |
| pexels-trung-tuan-le-643359230-38252896.jpg | hue-citadel-{640,1280,2048}.webp | Cửa thành Huế, thay Hải Vân Quan |
| pexels-tuanminhdigi-20408244.jpg | danang-coast-{640,1280,2048}.webp | Biển và núi Đà Nẵng, thay Cầu Vàng |
| pexels-kirandeepsingh-19927758.jpg | han-river-{640,1280,2048}.webp | Sông Hàn buổi sáng, thay Cầu Rồng đêm |

Chỉ resize/cắt khung/nén WebP, không tạo lại nội dung ảnh. Ảnh Huế được cắt để giữ đủ mái tháp. Có `srcSet`, `sizes`, kích thước ảnh thẻ và lazy loading cho ảnh dưới màn hình đầu. Tổng ba bản 2048px: **1.048.844 byte**, so với **8.129.716 byte** của ba ảnh gốc (giảm khoảng 87%). Tổng ba bản 640px: **120.682 byte**. Đây là dung lượng file, không phải kết quả đo tốc độ mạng hoặc Core Web Vitals.

## Kiểm tra trực tiếp trên trình duyệt

Bản local: `http://127.0.0.1:5180/`.

| Kiểm tra | Quan sát |
| --- | --- |
| Desktop 1536×864, laptop 1280×800 | Header đầy đủ; hero đọc rõ; không tràn ngang |
| Tablet 768×1024 | Menu thu gọn, nền trắng; không còn nav xuống hai dòng |
| Mobile 390×844 và 320×800 | Composer xếp dọc, CTA còn đủ chữ, không tràn ngang |
| “Trang chủ” → `/home` | Hiện đúng trang ứng dụng, dữ liệu địa điểm hiển thị |
| Logo sidebar mở rộng → `/` | Quay lại landing |
| Thu gọn sidebar rồi bấm logo → `/` | Quay lại landing; nút mở rộng vẫn tách riêng |
| Mở/đóng menu | Có “Trang chủ” và các luồng cũ; menu che nội dung đúng lớp |
| Chọn điểm đến trên điện thoại | Chọn Huế, đóng picker và cập nhật lựa chọn |
| Đổi tab AI / lịch tham khảo | Đúng panel, không tràn ngang |
| Dừng carousel | Nút đổi thành tiếp tục, trạng thái paused đúng; ảnh giữ nguyên qua các lần kiểm tra |
| Reload bản cuối | Không có console error mới sau mốc reload |

## Phần cần kiểm tra tiếp

- Nút “Thử lịch mẫu” mở đúng hộp thoại và đóng được. Trong phiên kiểm tra, hộp thoại vẫn chờ catalogue tại “Đang lấy địa điểm GreenTrip…”. Chưa xác minh việc dựng/lưu lịch mẫu đầy đủ, API production hoặc thời gian hoàn thành truy vấn. Không coi loading là kết quả thành công.
- Các fallback reduced motion, reduced transparency và contrast cao đã có trong CSS; chưa chạy giả lập tùy chọn hệ điều hành hoặc chứng nhận WCAG đầy đủ.
- Không gọi AI thật, tạo tài khoản, ghi dữ liệu tài khoản hay thử lại toàn bộ các luồng Planner trong lần chỉnh giao diện này.
- Không commit, push hoặc deploy. Bản public cần được build/deploy từ thay đổi này trước khi kiểm tra lại.

## Kiểm tra mã

- `npm run typecheck`
- `npm run lint:ci`
- `npm run test:unit`
- `npm run build`
- `git diff --check -- frontend`

Kết quả cuối: typecheck PASS; lint:ci PASS (0 error, 88 warning trong toàn frontend); unit tests PASS 269/269; build PASS; git diff --check PASS. Đã kiểm tra lại ba ảnh thẻ cùng hàng bắt đầu ở cùng tọa độ dọc sau khi đổi sang flex. Không thay backend, hợp đồng API hoặc phân quyền.
