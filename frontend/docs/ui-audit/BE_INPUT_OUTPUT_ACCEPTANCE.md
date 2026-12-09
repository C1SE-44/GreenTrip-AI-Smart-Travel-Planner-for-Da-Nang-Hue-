# GreenTrip — Kiểm tra logic BE và nghiệm thu luồng tạo lịch → đăng nhập

> Bổ sung tiếp ngày 09/12/2026: đã mở rộng lưu phương tiện theo chặng, cộng CO₂ đã xác nhận và hoàn thiện hành trang/nhắc trong ứng dụng. Xem [PLANNER_ROUTE_PACKING_ACCEPTANCE.md](PLANNER_ROUTE_PACKING_ACCEPTANCE.md). Nhận định “chưa tổng hợp CO₂ từng chặng” bên dưới là trạng thái của đợt trước.

Ngày: 09/12/2026. Workspace: `D:\ĐỒ ÁN\repo-develop`. Frontend thật `localhost:5175`, API thật `localhost:8000`. Desktop 1280×800; đã trả viewport về mặc định sau kiểm tra. Tài khoản kiểm thử được giữ đăng nhập theo yêu cầu.

## Kết luận có bằng chứng

**PASS đối với luồng chính được yêu cầu:** khách mới chọn lịch mẫu → đăng nhập bằng email/mật khẩu → lưu lên tài khoản → tự mở đúng `/planner?trip=...&tab=itinerary` → F5 vẫn giữ đúng chuyến, số ngày và điểm dừng. Đã kiểm tra thêm nhánh tự tạo Planner ở chế độ khách → thêm điểm → F5 → đăng nhập để đồng bộ → mở lại đúng nháp → F5 khi đã đăng nhập.

Không chỉ dựa vào giao diện hoặc cache: một phiên xác thực API độc lập đã đọc lại bốn chuyến từ `GET /my-trips/{id}` và kiểm tra chính xác số ngày/điểm. Token và mật khẩu không ghi vào báo cáo hoặc artifact.

| Ca trình duyệt thực tế | Kết quả sau đăng nhập và F5 | API máy chủ độc lập |
| --- | --- | --- |
| Landing Đà Nẵng, 1 ngày | Đúng chuyến, 4 điểm | 1 ngày / 4 điểm, PASS |
| Lưu cùng lịch mẫu thành chuyến thứ hai | Trước sửa gặp 503; thử lại đúng nháp sau sửa thành công | 1 ngày / 4 điểm, PASS |
| Landing Huế, 2 ngày | Đúng thứ tự 8 điểm; Calendar giữ khung 09:00–10:00 | 2 ngày / 8 điểm, PASS |
| Planner khách, Huế 2 ngày; thêm Hồ Tịnh Tâm | F5 ở chế độ khách giữ điểm; đăng nhập quay lại đúng URL; F5 khi có tài khoản vẫn giữ | 2 ngày / 1 điểm, tên chính xác, PASS |

Khi tải lại có khoảng chờ hydration trước khi dữ liệu hiện đầy đủ. Các kết luận trên được ghi sau khi chờ điểm dừng thực sự xuất hiện, không lấy màn hình tạm trống làm kết quả cuối.

## Lỗi đã tái hiện và sửa

1. **Lưu lịch mẫu lần thứ hai trả 503.** `saveLandingSample.ts` trước đây tạo stop ID chỉ từ ngày/POI, trong khi khóa DB là toàn cục. Nay ID chứa trip ID: hai chuyến không va chạm; thử lại cùng chuyến vẫn dùng ID ổn định. Đã tái hiện lỗi thật, sửa và lưu lại chính nháp thất bại.
2. **Auth thành công chạy cả nhánh đóng/hủy.** `LoginModal.tsx` gọi callback hoàn tất mà không gọi cancellation trước nó. Áp dụng nhất quán cho email, signup không OTP, OTP và callback Google. Browser xác minh email/mật khẩu; các nhánh còn lại được đối chiếu source và kiểm tra tự động.
3. **Đăng nhập lại mất chuyến đang xử lý.** Retry save trong `ExplorePage.tsx` và CTA đăng nhập của `TripItineraryView.tsx` giữ trip ID; CTA Planner giữ cả mode đang mở. Không bỏ auth/ownership guard để mở deep link.
4. **BE nhận day/stop ID của chuyến khác dẫn đến lỗi ràng buộc DB.** `itinerary_repository.py` kiểm tra phạm vi ID trước khi thay các hàng hiện có, trả 422 dễ hiểu. Hai test va chạm ngày/điểm xác nhận cả chuyến nguồn và đích không đổi. Kiểm tra ownership và revision vẫn đi trước ghi dữ liệu.
5. **Route API lỗi nhưng bản đồ hiện 0 m / 0 g như kết quả thành công.** `ItineraryRouteMap.tsx` giữ điểm thật, đánh dấu số liệu chưa có, không cache kết quả lỗi và có Thử lại. `transportPresentation.ts` phân biệt không có số liệu với tuyến đồng vị trí hợp lệ có khoảng cách 0. Test chạy callback tải route thật với phản hồi 429; không thay routing engine/provider.
6. **Calendar đổi 60 phút đã lưu thành 90 phút.** `TripCalendarView.tsx` ưu tiên khoảng `start_time`–`end_time`; chỉ dùng duration/default khi thiếu khoảng giờ hợp lệ. Browser xác minh trước/sau và sau F5. Chuyến linh hoạt dùng ngày hiện tại ở Việt Nam làm mốc hiển thị, không gán ngày khởi hành vào dữ liệu.
7. **CLI import không tạo được help trên Python 3.14.** Escape dấu `%` trong help argparse; 73 test importer PASS. Không chạy import vào Neo4j thật.

Không đổi schema, nới constraint, thay Map engine, sửa provider hoặc thay thuật toán xếp hạng để làm test qua.

## Kiểm tra xuyên FE → API → DB

Test mới `backend/tests/test_landing_input_output.py` gọi helper Vite SSR `frontend/tests/helpers/landing-api-payload.mjs`, dùng serializer lịch mẫu thật của FE. Test dùng SQLite tạm và JWT từ API đăng nhập thật trong fixture; không dùng serializer hoặc token giả thay cho luồng này.

- Không đăng nhập ghi chuyến: 401.
- Đăng nhập đúng owner, ghi và thử lại cùng payload: thành công, không nhân bản chuyến.
- Hai lịch mẫu giống nhau có trip ID khác: giữ dữ liệu độc lập, stop ID không trùng.
- Người khác đọc/ghi chuyến: bị từ chối theo ownership guard.
- `GET /my-trips/{id}` và `/trips/{id}/itinerary` trả cùng lịch đã lưu.
- Metadata, ý tưởng, ngày linh hoạt, thứ tự POI và days/stops qua vòng ghi–đọc giữ đúng giá trị đã chuẩn hóa.
- Va chạm ID ngày hoặc điểm với chuyến khác: 422, transaction không phá dữ liệu trước đó.

## Những trường hợp khác trong tài liệu Anti

| Nhóm | Bằng chứng ở đợt này | Phạm vi kết luận |
| --- | --- | --- |
| Auth / OTP / phân quyền / profile | Bộ BE chính và nhóm `isolated_c11` | Logic token, OTP dùng một lần/giới hạn thử, tài khoản bị khóa, kiểm tra field, rollback avatar và ownership; SMTP/Google/Storage được cô lập trong test |
| Lưu, sửa và đồng thời | `test_g2_trip_data_integrity.py`, `test_my_trips_api.py`, test tích hợp mới | Rollback khi chèn lỗi, revision 409, không ghi đè owner, không âm thầm hồi sinh chuyến đã xóa |
| Bộ sưu tập → Planner | BE Saved/ownership, `isolated_t029`, `isolated_t032_t068`; FE `g3-workflows` | Membership và owner, tên bộ sưu tập, giữ POI/metadata/ID ổn định, chỉ mở chuyến sau bước lưu; ca UI Saved đã có ở audit trước |
| Lịch / Danh sách / Map | FE Calendar, planner sync, `g3-workflows`; browser lịch Huế | Không lấy nhầm chuyến A khi đang mở B; đọc cũ không thay B; ngày dân sự không lệch múi giờ; giờ đã lưu hiển thị đúng |
| Phương tiện / đổi thứ tự | `test_g42_segment_transport.py`, `test_g43_transport_workspace.py`, `test_transport_deep_qa.py`, `isolated_t062` và FE G42/G43 | Ghi–đọc lựa chọn, owner/revision, đầu mút chặng, đổi thứ tự và số liệu thiếu; không khẳng định geometry đúng thực địa cho mọi phương tiện |
| Pacing / ngân sách / tối ưu | Trip parameters, scheduler, transport, multi-objective và collection scheduler | Input không hợp lệ, thời lượng/nghỉ, nhiều ngày/hai thành phố, chi phí và ràng buộc được kiểm tra tự động; không thay thuật toán hiện có |
| AI / apply / recovery | `isolated_c62`, `isolated_c62b` | Phiên, quyền, replay/idempotency, khôi phục lỗi và apply có transaction; không quy đổi test giả lập model thành nghiệm thu mọi câu trả lời AI thật |
| POI / xanh / lọc | BE recommendations, POI consistency/weights; FE C21/C22 | Không thêm mẫu khi API lỗi/rỗng, giá theo budget tier thật, local/green và lọc hiện hành; không có đánh giá precision/recall trên bộ nhãn thực địa |
| Export PDF / ICS / checklist | Bộ BE chính và FE export/checklist | Logic hiện hành qua hồi quy; chưa mở và soát từng trang của một PDF mới trong đợt BE này |
| Home → Explore, Chat → Planner, Saved → Planner, Profile UI | Xem `ROUTE_INPUT_OUTPUT_AUDIT.md` | Giữ các bằng chứng browser của đợt trước; đợt này chạy rộng hồi quy logic, không nhận là đã thao tác lại toàn bộ UI |

## Kết quả kiểm tra tự động cuối

| Bộ kiểm tra | Kết quả thực chạy |
| --- | --- |
| BE toàn bộ `backend/tests` | **1.106 PASS, 14 SKIP, 0 FAIL** |
| Chạy riêng 9 nhóm isolated bị skip ở lệnh tổng | **288 PASS, 0 FAIL** |
| Tổng BE thực chạy, không cộng lại test chạy lặp để chữa lỗi | **1.394 PASS**; còn 5 ca live PostgreSQL không chạy |
| FE `npm run test:unit` | **232/232 PASS** |
| FE toàn bộ test không cần launcher Chromium riêng | **571/571 PASS**, 0 skip/fail |
| `npm run typecheck` | PASS |
| `npm run lint:ci` | PASS, 0 lỗi / 90 warnings |
| `npm run build` | PASS; còn cảnh báo bundle >500 kB |
| Compile Python các file thay đổi | PASS |

Các nhóm isolated: c11 37; c22 44; c62 61; c62b 25; c71 23; t029 15; t032_t068 31; t062 37; t067 15.

**Không báo `npm test` toàn bộ PASS:** lần chạy rộng ban đầu có 553 PASS/21 FAIL. Đã sửa harness thiếu globals và các source assertion bám UI cũ; 571 test không dùng launcher đã chạy lại PASS. Ba script `account-settings.test.mjs`, `explanation.test.mjs`, `saved-places.test.mjs` chưa khởi động được browser debugging endpoint trong môi trường này. Không sửa chúng thành skip, không coi chúng đã PASS; browser thật của các ca chính được kiểm tra riêng qua CUA.

Một ca avatar quá 5 MB làm pytest tạo tên test vượt giới hạn biến môi trường Windows. Đã đặt tên ngắn cho 7 tham số kiểm tra ảnh, không bỏ payload quá cỡ; nhóm c11 sau sửa đủ 37 PASS.

Runtime BE: Python 3.14.3 từ interpreter có sẵn. FastAPI 0.115.0, Starlette 0.38.6, HTTPX 0.27.2 và sniffio 1.3.1 được cài cô lập ở artifact runtime; không sửa dependency hay môi trường của repo tham chiếu. Các thư viện khác dùng bản đã cài, không tuyên bố tái tạo trọn requirements. Test chính chạy với `APP_ENV=development`, `DATABASE_URL`/`REDIS_URL` rỗng, SQLite do fixture/pytest guard đưa vào thư mục tạm; `-p no:warnings -p no:cacheprovider -q --tb=line`. Isolated chạy mỗi nhóm trong process riêng với `--confcutdir=tests/<group>`.

`tests/planner-sync-logic.test.mjs` không sửa, SHA256: `ECFC64926E831186EEF73F9E77BC38463244700BFB4A06C4284FAED40B62A521`.

## Giới hạn còn lại được giữ rõ

- Chưa có môi trường PostgreSQL thử riêng để chạy 5 ca live; không đem test import/seed hoặc transaction phá dữ liệu chạy lên DB người dùng.
- Chưa browser-test đăng ký mới có email OTP thật, link Verify Email và Google OAuth thật. Logic endpoint/callback có hồi quy; không nhận là nghiệm thu nhà cung cấp bên ngoài.
- Lịch mẫu đang mở trước đăng nhập nằm trong component ref. F5 ngay ở Landing trước khi lưu/đăng nhập không được nghiệm thu là giữ nguyên tùy chỉnh lịch mẫu. Nhánh nháp Planner sau khi tạo đã được kiểm tra F5 thực tế.
- Tổng CO₂ toàn chuyến vẫn là dự báo theo phương tiện mặc định, **chưa phải tổng các lựa chọn xác nhận từng chặng**; UI có nhãn giới hạn này. Số liệu chặng dùng option thật, không điền CO₂ giả khi API thiếu.
- Route provider có thể trả 429. Đã kiểm tra logic báo thiếu dữ liệu và thử lại, không cam kết dịch vụ ngoài luôn sẵn sàng. Collision đồng thời giữa hai chuyến vẫn có unique constraint/rollback bảo vệ; không tuyên bố đã có khóa tuần tự hóa toàn cục cho mọi tình huống va chạm.
- Hydration có thể thoáng hiện danh sách/Calendar rỗng trước khi lịch tải xong; không thực hiện redesign/loading-state trong đợt BE.

## Phạm vi file sửa

Production BE: `app/trips/itinerary_repository.py`, `scripts/import_pois_to_neo4j.py`.

Production FE: `src/services/saveLandingSample.ts`, `src/components/auth/LoginModal.tsx`, `src/pages/ExplorePage.tsx`, `src/components/planner/TripItineraryView.tsx`, `TripCalendarView.tsx`, `ItineraryRouteMap.tsx`, `transportPresentation.ts`.

Test mới: `backend/tests/test_landing_input_output.py`, `frontend/tests/helpers/landing-api-payload.mjs`. Test cập nhật: auth, ngày/giờ, route failure, isolated avatar IDs và các harness/contract FE đã liệt kê trong `review.diff`. Không thay assertion bảo vệ ownership, rollback, revision hoặc planner-sync để né lỗi.

Không reset/stash/revert, commit/push hay chuyển branch. Git không đọc được status/diff vì không truy cập được worktree path; không tự sửa Git config. Đối chiếu các file sửa với baseline riêng và `review.diff`, giữ nguyên phần việc đã có.

## Bằng chứng và dữ liệu thử

Artifact: `C:\Users\ngoho\Documents\Codex\backend-flow-audit-2026-12-09`.

- `live-api-persistence.json`: bốn chuyến đọc lại từ API thật, không từ cache.
- `guest-login-result.json`, `hue-guest-result.json`, `hue-final-result.json`, `guest-planner-final.json`: kết quả UI thực tế.
- `backend-final.log`, `isolated-results.json`, 9 log `isolated_*.final.log`.
- `frontend-nonbrowser.final.log`, `frontend-contracts.final.log`, `test-unit.final.log`, `typecheck.final.log`, `lint-ci.final.log`, `build.final.log`.
- `row-collision-before.log`: hai ca lỗi trước khi BE guard được sửa; `review.diff` và `baseline/` giữ phần đối chiếu.

Không xóa dữ liệu thử khỏi tài khoản khi chưa được xác nhận. Bốn chuyến của đợt này:

- `ea42ad12-0916-443c-8433-b95623a0c7b1` — mẫu Đà Nẵng 1 ngày.
- `936b52e8-482c-4da1-bcc2-8c37125c1591` — lưu lại lịch mẫu thành chuyến khác.
- `7ba0add5-c455-4d12-8959-3add2ae0978d` — mẫu Huế 2 ngày.
- `trip_1796819968720` — QA Guest F5 09-12, Hồ Tịnh Tâm.

![Khách đăng nhập và F5 giữ đúng chuyến](C:/Users/ngoho/Documents/Codex/backend-flow-audit-2026-12-09/evidence/guest-planner-auth-reload.jpg)

![Lịch Huế sau sửa giờ và F5](C:/Users/ngoho/Documents/Codex/backend-flow-audit-2026-12-09/evidence/calendar-time-after.jpg)
