# Database Migrations (`backend/migrations/`)

Danh sách và thứ tự chạy tuần tự các SQL migration cho PostgreSQL / Supabase của **GreenTrip AI**.

## Thứ tự file (`001` → `022`) — cần baseline đã xác minh

Không chạy chuỗi này trên database trắng: baseline trong repo chưa đầy đủ. Đối chiếu checklist staging bên dưới và history theo filename/checksum trước; chỉ áp dụng file chưa chạy sau khi dependency đã được xác minh.

| Thứ tự | File | Mô tả ngắn |
|---|---|---|
| 001 | `001_create_pois.sql` | Tạo bảng `public.pois` nền tảng |
| 002 | `002_secure_email_otps.sql` | Cấu hình bảng & bảo mật `public.email_otps` |
| 003 | `003_allow_null_password_hash_for_oauth.sql` | Cho phép `password_hash` NULL với tài khoản Google OAuth |
| 004 | `004_add_image_and_gallery_to_pois.sql` | Bổ sung `image_url`, `gallery_urls` cho `public.pois` |
| 005 | `005_upgrade_pois_taxonomy_v2.sql` | Bổ sung taxonomy V2 (`sub_category`, `cuisine`, `budget_tier`, `vibes`, `best_time`, `eco_features`, `ai_metadata`) |
| 006 | `006_add_contact_and_hours_to_pois.sql` | Bổ sung thông tin liên hệ & giờ mở cửa (`phone_number`, `website_url`, `social_links`, `opening_hours`, `email`) |
| 007 | `007_add_recommendation_columns.sql` | Bổ sung các cột phục vụ gợi ý & chấm điểm |
| 008 | `008_create_itineraries_and_routes.sql` | Tạo các bảng lịch trình `itineraries`, `itinerary_days`, `itinerary_stops` (schema ban đầu) |
| 009 | `009_saved_place_collections.sql` | Tạo bảng `saved_place_collections` & `saved_place_collection_items` (PB16) |
| 010 | `010_saved_place_items_poi_fk.sql` | Gắn khóa ngoại `poi_id` từ `saved_place_collection_items` tới `public.pois` |
| 011 | `011_remove_legacy_saved_places.sql` | Chuyển nốt dữ liệu & gỡ bảng cũ `public.saved_places` |
| 012 | `012_create_itinerary_days_and_stops.sql` | Chuẩn hóa/nâng cấp bảng `itineraries`, `itinerary_days`, `itinerary_stops` (bản thay thế cho file `008_create_itinerary_days_and_stops.sql` cũ) |
| 013 | `013_add_itinerary_stop_address.sql` | Bổ sung cột `address` cho `public.itinerary_stops` |
| 014 | `014_unify_itinerary_schema_and_indexes.sql` | Hợp nhất cột giữa schema `008` và `012`, đồng thời bổ sung secondary indexes |
| 015 | `015_add_itinerary_day_note.sql` | Bổ sung cột `note` cho `public.itinerary_days` (chạy sau `014`) |
| 015b | `015_community_green_reviews.sql` | Tạo bảng environmental review; chạy sau `015_add_itinerary_day_note.sql`, trước `016`; không bỏ qua dù experimental feature đang tắt |
| 016 | `016_add_user_avatar_path.sql` | Bổ sung cột `avatar_path` cho `public.users` |
| 017 | `017_create_poi_images_bucket.sql` | Tạo bucket công khai `poi-images` (5MB, JPEG/PNG/WebP) trên Supabase Storage |
| 018 | `018_db_3nf_fk_indexes_and_audit.sql` | Bật `pg_trgm`, đánh GIN/Composite Index, ràng buộc `CHECK`, khóa ngoại `owner_user_id`/`poi_uuid`, tạo bảng `admin_audit_logs` |
| 019 | `019_add_segment_transport_mode.sql` | Bổ sung phương tiện cho từng chặng và cấu hình phương tiện tùy chỉnh theo ngày |
| 020 | `020_fix_my_trips_itinerary_upsert.sql` | Bổ sung unique index cho `itineraries.trip_id` để API `/my-trips` upsert được trên schema cũ; cho phép điểm nghỉ/địa điểm tự thêm có `poi_id = NULL` |
| 021 | `021_widen_itinerary_ids_and_metadata.sql` | Mở rộng các cột ID legacy `VARCHAR(64)` (`itinerary_id`, `user_id`, `itinerary_day_id`, `itinerary_stop_id`, `poi_id`) sang `TEXT` và bổ sung `itineraries.metadata_json` làm SSOT cho metadata chuyến đi |

| 022 | `022_allow_locked_disabled_user_status.sql` | Mở rộng đúng CHECK legacy đã biết cho LOCKED/DISABLED; giữ bốn trạng thái cũ, không cập nhật user; dừng nếu constraint thiếu/khác dự kiến |

## Thư mục `manual/` (Chạy thủ công khi cần, không thuộc chuỗi migrate tự động)

- `manual/008_realign_poi_taxonomy_groups.sql`: Cập nhật dữ liệu phân nhóm taxonomy cho các POI cụ thể đã seed sẵn.
- `manual/008_rollback_realign_poi_taxonomy_groups.sql`: Rollback tương ứng cho thao tác chỉnh nhóm POI ở trên.

## Quy ước đánh số mới

- Mỗi migration mới tiếp theo phải dùng số thứ tự duy nhất tăng dần (`023_<short_snake_description>.sql`, `024_...`), không đặt trùng số.
- Các script data-patch / rollback chạy tay theo từng đợt dữ liệu đặt trong `manual/`.

## G5.3 — staging gate (source review, chưa chạy PostgreSQL)

Baseline: **INCOMPLETE**. Migration 021: **BLOCKED** tới khi có catalog/baseline QA;
không coi static checks hoặc SQLite PASS là PostgreSQL migration PASS.
Không có báo cáo G5.1 riêng trong repo; bằng chứng có tại commit `940255a`,
`deploy/README.md` và `test_g51_private_storage.py`.

### Artifact cần nhóm cung cấp từ dev/staging đã được xác nhận

1. Schema-only export của database dev chuẩn, PostgreSQL/PostGIS version và extension list.
   Lấy `pg_dump --schema-only --no-owner --no-privileges --file=team-schema.sql`
   bằng kết nối dev được xác nhận, qua secret manager/PGSERVICE, không dán URI/password.
   Không lấy dump production, không `--data-only`, không copy dữ liệu người dùng.
   Owner phải review/redact function bodies, comments, foreign-server/user-mapping options,
   ownership và environment-specific URLs trước chia sẻ; schema-only không tự đảm bảo hết secrets.
   Không restore toàn bộ managed schemas của Supabase vào PostgreSQL thường.
2. Định nghĩa chính thức `public.users` (UUID `user_id`, auth/role/status/password columns),
   `email_otps`, `cities`, `poi_categories`, và schema `pois` hiện tại (UUID `poi_id`,
   `geom` với SRID/type đúng, city/category FK và các cột ứng dụng truy vấn).
   `001` chỉ tạo `id BIGINT`/lat/lng; không có migration trong repo chuyển nó thành schema này.
3. Cho replay lịch sử: schema legacy `saved_places` với unique `(user_id, poi_id)` và FK
   tương thích UUID trước `009`; `009` copy membership, `010` chuyển FK trực tiếp tới POI,
   `011` mới xóa legacy table. Snapshot hiện đại sau `011` không nên được ép chạy lại `009`.
4. Role/grant manifest không chứa passwords: `002` giả định `anon`, `authenticated`;
   `009` còn cần `service_role`. Xác nhận DB role của Backend và grants/RLS, không tự tạo
   role cloud giả. `017` chỉ thao tác bucket/policy nếu schema `storage` tồn tại.
5. Applied migration history **đầy đủ filename + checksum**, gồm cả hai file `015`,
   và catalog CHECK/FK/index/column types. Xác định snapshot ở mốc nào và file nào thực sự còn pending.

### Manifest và thứ tự dependency

`manifest.json` bao phủ 23 SQL files ở thư mục gốc, theo filename; SHA-256 chuẩn hóa
CRLF thành LF để khớp Git blobs trên Windows/Linux. Không sửa SQL lịch sử hay đổi tên hai `015`.
Lưu checksum đúng thuật toán đó trong history staging; khi runner hiện có dùng raw bytes,
đối chiếu cả raw checksum và Git LF checksum, không ghi đè lịch sử cũ. Manifest không phải runner.

Dependency gate cho replay (chỉ sau khi có baseline đúng mốc):

- PostGIS và UUID function `gen_random_uuid()` phải sẵn có; xác minh namespace/version thực tế,
  không mặc định cài pgcrypto nếu server đã cung cấp hàm. Baseline tạo POI UUID/geom và auth/taxonomy.
- `001–007` cần đối chiếu baseline hiện đại; `002–003` cần auth tables/roles đã nêu.
- `008` tạo itinerary legacy; `009–011` cần users/POI UUID và legacy membership baseline.
- `012–014` hợp nhất itinerary; `015_add_itinerary_day_note.sql` rồi
  `015_community_green_reviews.sql`, tiếp `016`, `017`, `018`, `019`, `020`, `021`, `022`.
- `018` cần `pg_trgm`, các cột taxonomy/cost/visit trên POI, UUID users/POI và quyền tạo extension/FK/index.
  Không tuyên bố thứ tự số là đủ: schema snapshot có thể đã áp dụng một phần các thay đổi này.

### Preflight / Backup (staging được phê duyệt, chưa thực hiện)

1. Xác nhận host/database/project độc lập production, không chứa dữ liệu người thật; ghi
   server version, extension versions, migration history và quyền DDL. Dừng nếu chưa rõ môi trường.
2. Backup staging và thử restore vào nơi cô lập theo quy trình team; lưu schema, constraints,
   indexes và số hàng/hashes theo từng bảng. Dừng writes khi cần snapshot nhất quán; không xuất PII vào report.
3. Đọc catalog: `SELECT conname, contype, convalidated, pg_get_constraintdef(oid)
   FROM pg_constraint WHERE conrelid = 'public.users'::regclass;` kiểm tra mọi CHECK liên quan status,
   cả domain/enum nếu có. `022` chỉ chấp nhận đúng `chk_users_status` dạng text/varchar của `018`
   hoặc chính `022`; tên thiếu, predicate khác, enum/domain lạ đều cần review riêng.
4. Chốt pending-file list bằng checksum, không chạy lại toàn bộ chain trên snapshot hiện đại.
   Các SQL có BEGIN/COMMIT riêng: không giả định runner có một transaction bao trùm tất cả files.
   Chạy bằng client stop-on-error; dừng ngay file lỗi, kiểm tra history trước khi retry.

### Migration 021 — kiểm tra trước/sau

- Phải có `itineraries`, `itinerary_days`, `itinerary_stops` và toàn bộ cột unified từ `014/020`.
  Catalog trước chạy: ghi types/lengths/defaults/nullability, PK/unique/FK/index/view dependencies.
- Vòng lặp chỉ đổi VARCHAR có giới hạn **<128**, không riêng 64: `itineraries.itinerary_id,user_id`;
  `itinerary_days.itinerary_day_id,itinerary_id`; `itinerary_stops.itinerary_stop_id,itinerary_day_id,poi_id`.
  Không tự đổi UUID hoặc các cột TEXT; không sửa `trip_id/day_id/stop_id` TEXT aliases.
  Kiểm tra cả hai đầu FK legacy và object phụ thuộc trước khi ALTER TYPE; nếu PostgreSQL chặn thì dừng,
  không tự DROP CASCADE hay bỏ FK để ép chạy. Không cam kết tương thích khi chưa thử catalog thực.
- `metadata_json` được thêm JSONB NOT NULL DEFAULT `{}` chỉ khi chưa tồn tại. Nếu cột đã tồn tại
  sai type/default/nullability, IF NOT EXISTS **không sửa** nó: đó là blocker cần migration riêng.
- Trên staging, bọc riêng `021` (không có BEGIN/COMMIT nội bộ) trong transaction, đặt lock/statement timeout
  phù hợp maintenance window; rollback toàn file nếu lỗi. Các file khác có transaction riêng phải chạy riêng.
- Sau chạy: so catalog trước/sau, xác nhận ID đủ 100 ký tự trên cả hai đường lưu bằng dữ liệu QA;
  FK/index còn hợp lệ; số hàng/ID/metadata cũ không đổi; save/reload metadata hoạt động.
  Không shrink TEXT về VARCHAR(64) khi rollback nếu có dữ liệu dài mới.

### Migration 022 / Schema validation / Data preservation

- Dùng transaction, lock timeout 5s, statement timeout 30s; chỉ lock users lúc kiểm tra và thay CHECK.
  Guard predicate dùng rendering PostgreSQL đã biết, không cố suy luận mọi predicate tương đương.
  Chưa kiểm chứng rendering trên PostgreSQL thực; guard có thể dừng an toàn và cần catalog review.
- Chỉ mở rộng bốn giá trị legacy PENDING/ACTIVE/SUSPENDED/INACTIVE thêm LOCKED/DISABLED.
  Không UPDATE status, không unlock, không đổi chính sách ACTIVE-only của Auth.
- Sau áp dụng và rerun staging: CHECK validated, trạng thái/số user giữ nguyên; transaction QA thử
  sáu giá trị được lưu và giá trị lạ bị từ chối, sau đó rollback dữ liệu thử. NULL/case giữ semantics cũ.
  Kiểm tra ACTIVE truy cập được, LOCKED/DISABLED login và JWT cũ bị từ chối.

### Rollback / recovery và bước để tới G5.4

- Nếu `022` lỗi trong transaction: rollback, CHECK cũ vẫn còn; không tự sửa status cho migration chạy qua.
  Sau commit, không restore CHECK cũ khi đã có LOCKED/DISABLED vì sẽ chặn dữ liệu hợp lệ;
  ưu tiên roll-forward sau review, hoặc restore backup staging trong maintenance window.
- Nếu chain cũ lỗi, xác định file/statement đã commit; không coi cả chain tự rollback.
  Restore backup đã thử nghiệm khi không thể phục hồi an toàn; bảo toàn FK/index/metadata.
- Cần đủ năm artifact phía trên + PostgreSQL QA được duyệt, sau đó kiểm thử apply/rerun/recovery
  `021/022`, ID dài, metadata và Auth trên QA. Chỉ sau kết quả thật mới bắt đầu smoke demo G5.4.
  `/ready` không thay thế các kiểm chứng này. Chưa deploy, chưa chạy migration/database thật trong G5.3.

Tham chiếu catalog: [PostgreSQL system information functions](https://www.postgresql.org/docs/current/functions-info.html)
(`pg_get_expr`, `pg_get_constraintdef` tái dựng biểu thức/constraint từ catalog).

### Bằng chứng regression G5.3

- 2026-11-29: 16 PASS = 3 source/manifest checks, 1 transport invalid-index API,
  2 T014 revocation/fail-closed API, 10 Google account-status checks.
- Lệnh mục tiêu: `.venv/Scripts/python.exe -m pytest -q tests/test_g53_migration_readiness.py
  tests/test_transport_deep_qa.py::test_segment_transport_invalid_segment_index
  tests/test_locked_account_token_revocation.py tests/test_g44_google_account_status.py`
  (backend cwd; APP_ENV=test, DATABASE_URL rỗng, TEST_DATABASE_PATH và ASSISTANT_STORE_PATH
  trỏ thư mục tạm; secret test riêng; Google mock; socket ngoài loopback bị chặn).
- Transport test chạy cùng fixture ACTIVE từ công việc G1 chưa commit được bảo toàn;
  commit G5.3 chỉ chứa hunk assertion 422, không chứa fixture cũ. Checkout commit riêng
  cần fixture đã bàn giao đó để tái hiện cùng môi trường, tránh hiểu kết quả này là clean-checkout CI PASS.
- Python compile và git diff --check PASS. Warnings deprecation từ dependencies,
  không có application failure trong tập mục tiêu. Lượt TestClient ban đầu bị treo do
  sandbox đã dừng; lượt sau cấp quyền loopback hoàn tất, không tính lượt treo là PASS.
- Không chạy migrations, không gọi Google/PostgreSQL thật, không Browser E2E/deploy.
  Status CHECK: **FIXED IN SOURCE** với guard; PostgreSQL apply/rerun/rollback: **BLOCKED**.
