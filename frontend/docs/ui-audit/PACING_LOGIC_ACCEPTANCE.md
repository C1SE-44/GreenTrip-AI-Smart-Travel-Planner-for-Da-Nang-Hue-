# Nhịp độ Planner — 17/12/2026

- Xếp thêm: xét điểm trong lịch và Ý tưởng chưa xếp, loại trùng; chỉ thêm vào ngày còn chỗ, giữ lịch cũ. Nhịp độ là 2/3/5 điểm mỗi ngày.
- Điều kiện tối thiểu: Thong thả = 2 × số ngày; Cân bằng = 3 × số ngày − (số ngày − 1); Dày đặc = 5 × số ngày − 2 × (số ngày − 1). Ví dụ 3 ngày: 6/7/11 điểm; 4 ngày: 8/9/14 điểm. Đây là ngưỡng chấp nhận thiếu điểm, không tự tạo địa điểm.
- Tùy chỉnh: chỉ dùng điểm đã xếp. Chuyển điểm vượt mục tiêu sang ngày ít điểm cùng thành phố hoặc ngày trống; giữ mọi stop ID, ghi chú và khoảng nghỉ. Ngày thay đổi được tính lại giờ, có cảnh báo giờ mở cửa ở bản xem trước. Không tự thêm Ý tưởng hay gợi ý mới.
- Ví dụ 4–3–1–1 ở Cân bằng thành 3–3–2–1. Dày đặc với 9 điểm/4 ngày không đủ điều kiện.
- Trường hợp thiếu điểm, không còn điểm mới, lịch không thay đổi hoặc không phân bố được mà vẫn giữ mọi điểm: làm mờ và giải thích bằng title/nhãn hỗ trợ đọc màn hình. Chưa lưu dữ liệu trước khi xác nhận bản xem trước.
- Chưa kiểm chứng thao tác trên trình duyệt: công cụ trình duyệt local không khả dụng trong chat hiện tại. Cần kiểm tra hover, focus, bản xem trước, hủy và lưu trên trip thử nghiệm trước khi deploy.
