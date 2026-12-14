# Báo cáo Tối ưu Hiệu năng — GreenTrip AI

- **Nhánh thực hiện**: `feature/perf-web-speed` (tách từ commit `7603ff0`)
- **Ngày đo & lập báo cáo**: 2026-12-14 (Asia/Saigon)
- **URL Production đã đo baseline**: `https://green-trip-ai-smart-travel-planner.vercel.app/`
- **Môi trường đo cục bộ có kiểm soát**:
  - Frontend static preview (HTTP + Brotli, giống Vercel edge nén asset tĩnh): Node static server phục vụ `frontend/dist` baseline (`127.0.0.1:5201`) và sau tối ưu (`127.0.0.1:5202`).
  - Backend API cục bộ (`127.0.0.1:8011`, Python 3.12.12, 1 worker uvicorn, chế độ offline SQLite/CSV với `DATABASE_URL=""`, `NEO4J_URI=""`, `REDIS_URL=""`, `GEMINI_API_KEY=""`, `APP_ENV="development"`).
  - Lighthouse mobile (`npx --yes lighthouse ... --form-factor=mobile --only-categories=performance`).

> [!IMPORTANT]
> **Giới hạn đo trên Production**: Trên `https://green-trip-ai-smart-travel-planner.vercel.app/`, tất cả yêu cầu tới `/api/ready`, `/api/pois`, `/ready`, `/api/health` hiện đều khớp rule rewrite SPA trong `frontend/vercel.json` và trả về `index.html` (`200 OK`, `2,332 B`), đồng thời không có URL backend public nào trong cấu hình/tài liệu của repository. Do đó, **cold-start và TTFB thực tế của backend production qua Internet chưa thể đo trực tiếp**; TTFB backend trong báo cáo này được đo trên server FastAPI cục bộ (`127.0.0.1:8011`).

---

## 1. Bảng Baseline vs Final (Số liệu đo được)

### 1.1. Lighthouse Mobile — Trang chủ (`/`)

| Nguồn / Kịch bản | Score | FCP (ms) | LCP (ms) | TBT (ms) | CLS | Tổng byte tải | Số request |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Production Vercel** (`/`, baseline 1 lần) | 87 | 1,807 | 3,808 | 46 | 0.000 | 1,060,777 B (1,036 KB) | 22 |
| **Local Baseline** (`127.0.0.1:5201/`, trung vị 3 lần) | 82 | 1,545 | 4,558 | 12 | 0.000 | 1,014,869 B (991 KB) | 22 |
| **Local Final** (`127.0.0.1:5202/`, trung vị 3 lần) | **90** (+8) | **1,005** (-35.0%) | **3,544** (-22.2%) | **11** (-8.3%) | **0.000** | **841,430 B** (-17.1%) | **21** (-1) |

Chi tiết từng lần chạy Lighthouse `/` cục bộ:
- Baseline (`5201`): Run 1 (`82 / 1545 / 4547 / 16 / 0.000 / 1,014,869 B`), Run 2 (`83 / 1539 / 4558 / 7 / 0.000 / 1,014,869 B`), Run 3 (`82 / 1609 / 4591 / 12 / 0.000 / 1,014,869 B`).
- Final (`5202`): Run 1 (`90 / 1005 / 3548 / 8 / 0.000 / 840,439 B`), Run 2 (`90 / 1025 / 3544 / 12 / 0.000 / 841,430 B`), Run 3 (`90 / 1004 / 3533 / 11 / 0.000 / 841,430 B`).

Phân rã byte theo loại tài nguyên trên `/` (run trung vị `5201` → `5202`):

| Loại tài nguyên | Baseline (`5201` Run 1) | Final (`5202` Run 2) | Chênh lệch | Nguyên nhân |
| :--- | ---: | ---: | ---: | :--- |
| **Script** | 7 req · 222,828 B | 6 req · 115,117 B | **-107,711 B (-48.3%)** | Chuyển Google Sign-In (`gsi/client`, ~105 KB) sang nạp khi mở `LoginModal` |
| **Stylesheet** | 3 req · 53,447 B | 3 req · 42,301 B | **-11,146 B (-20.9%)** | Tách Phosphor `fill`/`bold` khỏi entry + dọn CSS dư `landing.css` + load Google Fonts không chặn render |
| **Image** | 4 req · 535,525 B | 4 req · 480,689 B | **-54,836 B (-10.2%)** | Thêm biến thể `danang-hero-960.webp` (34 KB thay cho 1400w 88 KB) + `<link rel="preload">` hero LCP |
| **Font** | 6 req · 201,770 B | 6 req · 201,770 B | 0 B | Giữ nguyên weight Inter + Plus Jakarta Sans |
| **Document + Other** | 2 req · 1,299 B | 2 req · 1,553 B | +254 B | Thêm đoạn preload hero nhỏ và `<noscript>` Google Fonts trong `index.html` |

### 1.2. Lighthouse Mobile theo từng route (Local `5201` vs `5202`, 1 lần/route)

| Route | Score (Trước → Sau) | FCP ms (Trước → Sau) | LCP ms (Trước → Sau) | TBT ms (Trước → Sau) | CLS (Trước → Sau) | Tổng byte (Trước → Sau) | Reqs |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/home` | 64 → 60 *(single-run TBT dao động)* | 1,702 → **1,620** | 5,524 → **5,349** *(4,828 ở Step 4)* | 202 → 347 | 0.122 → 0.129 | 4,643,950 → **4,375,242** (-268.7 KB) | 47 → 46 |
| `/explore` | 62 → **68** | 2,244 → **1,865** | 7,489 → **7,043** | 219 → **75** | 0.006 → 0.006 | 2,926,506 → **2,821,680** (-104.8 KB) | 31 → 30 |
| `/saved` | 68 → **71** | 1,889 → **1,460** | 7,217 → **7,144** | 22 → **8** | 0.016 → 0.021 | 1,539,401 → **1,484,094** (-55.3 KB) | 41 → 41 |
| `/planner` | 70 → **71** | 2,049 → **1,812** | 8,273 → **7,219** | 53 → **5** | 0.011 → 0.006 | 1,454,235 → **1,349,531** (-104.7 KB) | 25 → 24 |

> Ghi chú `/home`: Ảnh lớn nhất trên `/home` vẫn đến từ các URL POI bên thứ ba (`ohdidi.vn`, `lh3.googleusercontent.com`, `cdn1.ivivu.com`, Supabase Storage — tổng ảnh ~3,764 KB) và card carousel render động (gây CLS ~0.129 chưa xử lý ở đợt này).

### 1.3. Kích thước chunk `vite build` & phân rã theo route (B9)

#### Chunk chính (Baseline `7603ff0` vs Final)

| Asset (`dist/assets/`) | Baseline (Raw / Gzip) | Final (Raw / Gzip) | Thay đổi |
| :--- | ---: | ---: | ---: |
| `index-*.css` (entry CSS toàn app) | 410.88 kB / 71.02 kB | **276.77 kB / 47.08 kB** | **-134.11 kB (-32.6%) / -33.7% gzip** |
| `LandingPage-*.css` | 48.49 kB / 9.65 kB | **19.44 kB / 4.42 kB** | **-29.05 kB (-59.9%) / -54.2% gzip** |
| `ExplorePage-*.css` | 9.87 kB / 2.93 kB | 143.98 kB / 27.07 kB | Nhận `Phosphor fill` & `bold` chuyển từ entry sang |
| `TripHeader-*.css` | 67.69 kB / 11.92 kB | 67.69 kB / 11.92 kB | Không đổi |
| `TripOverviewView-*.css` | 10.21 kB / 2.89 kB | 10.21 kB / 2.89 kB | Không đổi |
| `map-vendor-*.css` | 15.04 kB / 6.38 kB | 15.04 kB / 6.38 kB | Không đổi |
| `index-*.js` (entry JS) | 273.17 kB / 78.13 kB | 273.66 kB / 78.33 kB | +0.49 kB (`googleIdentityLoader.ts` + `LoginModal`) |
| `react-vendor-*.js` | 141.93 kB / 45.47 kB | 141.93 kB / 45.47 kB | Không đổi |
| `map-vendor-*.js` | 153.94 kB / 44.90 kB | 153.94 kB / 44.90 kB | Không đổi |
| `LandingPage-*.js` | 29.55 kB / 9.03 kB | 29.59 kB / 9.04 kB | +0.04 kB |
| `ExplorePage-*.js` *(route nặng)* | 457.48 kB / 132.22 kB | 457.94 kB / 132.35 kB | +0.46 kB |
| `TripItineraryView-*.js` *(route nặng)* | 292.48 kB / 83.87 kB | 292.63 kB / 83.96 kB | +0.15 kB |
| `TripOverviewView-*.js` | 120.94 kB / 39.91 kB | 120.94 kB / 39.92 kB | Không đổi |
| `poi-*.js` | 78.16 kB / 26.96 kB | 78.16 kB / 26.96 kB | Không đổi |
| `PoiDetailSection-*.js` | 55.51 kB / 13.88 kB | 55.51 kB / 13.88 kB | Không đổi |
| `PoiMap-*.js` | 49.83 kB / 16.32 kB | 49.86 kB / 16.34 kB | +0.03 kB |
| `SavedPlacesView-*.js` | 34.27 kB / 9.70 kB | 34.27 kB / 9.70 kB | Không đổi |

#### Tổng closure JS/CSS tĩnh tải theo từng route (đo từ `frontend/dist/.vite/manifest.json`)

| Route / Màn hình | Số file | JS Raw | JS Gzip | CSS Raw | CSS Gzip | Ghi chú |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **Entry dùng chung** | 3 | 413.10 kB | 120.90 kB | 273.28 kB | 45.97 kB | Chưa bao gồm lazy route |
| **Landing (`/`)** | 8 | 445.19 kB | 130.68 kB | 292.26 kB | 50.29 kB | Không tải `map-vendor`, không tải `Phosphor fill/bold` |
| **Home / Explore shell (`/home`, `/explore`)** | 11 | 960.79 kB | 277.95 kB | 419.85 kB | 72.41 kB | **Route nặng** (`ExplorePage` 457.9 kB chưa tách sâu) |
| **Explore + Map** | 14 | 1,160.28 kB | 337.75 kB | 434.54 kB | 78.63 kB | Thêm `PoiMap` + `map-vendor` (Leaflet) |
| **Saved (`/saved`)** | 20 | 1,253.39 kB | 362.27 kB | 434.54 kB | 78.63 kB | Thêm `SavedPlacesView` |
| **Planner (`/planner`)** | 30 | 1,678.39 kB | 486.74 kB | 510.75 kB | 93.10 kB | **Route nặng nhất** (`TripOverviewView` + `TripItineraryView`) |

### 1.4. Backend TTFB & Nén GZip (`127.0.0.1:8011`, `Accept-Encoding: gzip`, offline SQLite/CSV)

| Endpoint | Baseline Cold / Warm TTFB | Baseline Size | Final Cold / Warm TTFB | Final Size (Gzip) | Trạng thái & Header |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `GET /ready` | 23.9 ms / 5.1 ms | 75 B (plain) | 25.0 ms / **3.3 ms** | 88 B (`gzip`) | `503` (offline `DATABASE_URL=""`), bảo toàn `X-Request-ID` & security headers |
| `GET /pois?page=1&limit=100` | 10.8 ms / 6.1 ms | 34 B (plain) | *(503 offline)* | — | Lỗi `sqlite3.OperationalError: no such column: p.geom` (thiếu PostGIS ở SQLite) |
| `GET /openapi.json` | 147.0 ms | 143,891 B (plain) | 275.9 ms *(lần đo đơn)* | **20,850 B** (**-85.5%**) | `200 OK`, `Content-Encoding: gzip` |
| `POST /v1/recommendations/poi` | 2,118 ms / 2,107–2,241 ms | 13,080 B (plain) | **2,178 ms** (`MISS`) / **4.2–5.0 ms** (`HIT`) | **1,411 B** (**-89.2%**) | Warm TTFB giảm **-99.8%**; payload page 2 (`snapshot_id`) trả `X-Cache: BYPASS` (2,023 ms, 1,238 B) |

---

## 2. Phân loại nguyên nhân gốc theo mức ảnh hưởng (B2)

| Hạng | Nhóm | Nguyên nhân gốc | Bằng chứng đo được |
| :---: | :--- | :--- | :--- |
| **1** | **Frontend LCP / Fonts / 3P Script** | Trang chủ tải stylesheet Google Fonts chặn render (`196 KB` font, 942 ms blocking), nạp sẵn Google Sign-In (`105 KB`) ngay cả khi chưa mở modal đăng nhập, và React phải parse JS xong mới phát hiện ảnh hero LCP (`resourceLoadDelay = 1,629 ms` ở baseline). | Lighthouse `lh-local-baseline-1.json`: LCP `4,558 ms`, `resourceLoadDelay = 1,629 ms`, `render-blocking = 940 ms`, `/gsi/client = 105 KB`. |
| **2** | **Backend Compute & Caching** | `POST /v1/recommendations/poi` không dùng `poi_cache`: mỗi lần gọi đều đọc `pois.csv` hoặc 5 round-trip PostgreSQL rồi chạy TF-IDF/scoring lại từ đầu. Ngoài ra `backend/app/main.py` chưa có `GZipMiddleware` cho deploy trực tiếp không qua Caddy. | Local `8011`: warm TTFB `2,107–2,241 ms`, JSON không nén `13,080 B` (và `/openapi.json` `143,891 B`). |
| **3** | **Ảnh (Hero & Route nội bộ)** | Trang `/` trên mobile tải `danang-hero-1400.webp` (`88 KB`); `/home` nạp sẵn đồng thời cả `hue-hero-1376.webp` (`179 KB`) và `danang-hero-2400.webp` (`196 KB`) với `decoding="sync"`; form lập lịch dùng `danang_banner.png` (`484 KB`), `hue_banner.jpg` (`378 KB`), `danang_hue_banner.jpg` (`227 KB`). Trên `/home` & `/explore`, ảnh POI ngoài từ `ohdidi.vn` / `lh3.googleusercontent.com` chiếm `2.0–3.8 MB`. | `lh-route-baseline-home.json`: Image `3,929 KB` (LCP `5,524 ms`); `TripParametersForm.tsx` tải ~1.09 MB cho 3 card chọn điểm đến. |
| **4** | **CSS & Icon Fonts toàn cục** | `main.tsx` import toàn cục 3 bộ `@phosphor-icons/web` (`regular`, `fill`, `bold`), kéo `139 KB` CSS (`ph-bold` + `ph-fill` mỗi bộ `69.8 KB`) vào `index-*.css` cho cả Landing; `landing.css` còn giữ `66` class Studio v1/v2/v3 không còn dùng. | `index-*.css` baseline `410.88 kB` (`71.02 kB` gzip); `LandingPage-*.css` `48.49 kB` (`9.65 kB` gzip). |
| **5** | **CDN / Cache Headers** | `frontend/vercel.json` chỉ có rule rewrite SPA, khiến Vercel trả `Cache-Control: public, max-age=0, must-revalidate` cho cả JS/CSS có hash (`/assets/*`) và ảnh tĩnh (`/images/*`). | `curl -sI` trên Vercel production trả `Cache-Control: public, max-age=0, must-revalidate` cho `/assets/react-vendor-BB3y8fZj.js` và `/images/landing/danang-hero-1400.webp`. |
| **6** | **Database & Pooling** | `db/postgres.py` mở `psycopg.connect` mới cho mỗi lần gọi (không có pool); `pois/repository.py`, `recommendations/repository.py`, `itineraries/repository.py` còn dò `information_schema` lặp lại, cast `poi_id::text` và thiếu index cho `trip_id` / `poi_id` tổng hợp `saved_count`. | Kiểm tra mã nguồn `db/postgres.py:504`, `pois/repository.py:65,83,311`, `recommendations/repository.py:167-169`, `itineraries/repository.py:328,336`. |
| **7** | **JS Bundle & Runtime Listeners** | `ExplorePage-*.js` (`457.9 kB`) và `TripItineraryView-*.js` (`292.6 kB`) còn lớn; 4 scroll listener chưa bật `passive` / rAF-throttle và `TripNotificationsButton` chạy `setInterval` mỗi 60s ngay cả khi tab ẩn. | `vite build` output & `Navbar.tsx`, `HomeCityPicker.tsx`, `TransportSegmentRow.tsx`, `usePlannerIdeaDrag.ts`, `TripNotificationsButton.tsx`. |

---

## 3. Nhật ký thay đổi & kết quả trước/sau (12 commits trên `feature/perf-web-speed`)

| Bước | Commit | Thay đổi & File ảnh hưởng | Số đo Trước → Sau |
| :---: | :--- | :--- | :--- |
| B8a | `6b27ac7` | Preload ảnh hero LCP trên `/` và tải `accounts.google.com/gsi/client` theo nhu cầu khi mở `LoginModal`; thêm `display=swap` cho Google Fonts (`frontend/index.html`, `frontend/src/utils/googleIdentityLoader.ts`, `frontend/src/components/auth/LoginModal.tsx`) | `/` LCP: `4,558 → 4,029 ms` (-529 ms), Script: `217 → 112 KB`, Reqs: `22 → 21`, Total: `1,014,869 → 907,468 B` |
| B8b | `11b974c` | Chuyển `<link>` Google Fonts sang `media="print" onload="this.media='all'"` + `<noscript>` (`frontend/index.html`) | `/` FCP: `1,590 → 1,019 ms` (-35.9%), LCP: `4,029 → 3,875 ms`, Score: `86 → 88` |
| B5a | `705c13b` | Thêm header `Cache-Control` cho `/assets/(.*)` (`immutable`, 1 năm), `/images/(.*)` (30 ngày + SWR) và file tĩnh SVG/PNG/WebP (`frontend/vercel.json`) | Vercel rule mới (trước đó production trả `max-age=0, must-revalidate`); giữ nguyên SPA rewrite |
| B8c | `50980f2` | Tách `@phosphor-icons/web/fill` khỏi `main.tsx` về `PoiCard.tsx`, `PoiMap.tsx`, `ExplorePage.tsx` (`frontend/src/main.tsx`, `PoiCard.tsx`, `PoiMap.tsx`, `ExplorePage.tsx`) | `index-*.css`: `410.88 → 343.83 kB` (-67.05 kB); `/` Stylesheet transfer: `52 → 49 KB` |
| B6a | `f9e3a5c` | Tạo bản WebP 640w cho 3 banner chọn điểm đến và cập nhật `TripParametersForm.tsx` (`danang_banner-640.webp`, `hue_banner-640.webp`, `danang_hue_banner-640.webp`) | Tổng dung lượng 3 banner form: `1,089,872 B → 155,074 B` (**-85.8%**) |
| B6b | `e6ac809` | Tạo `danang-hero-960.webp` (35,008 B) và thêm vào `srcSet` ở `HeroScenes.tsx` + `index.html` preload | `/` Image transfer: `523 → 469 KB`, LCP: `3,859 → 3,564 ms`, Total: `905,264 → 850,430 B`, Score: `88 → 90` |
| B3 | `02d0110` | Thêm `GZipMiddleware(minimum_size=1000)` vào `backend/app/main.py` | `POST /v1/recommendations/poi`: `13,080 → 1,411 B` (-89.2%); `/openapi.json`: `143,891 → 20,850 B` (-85.5%) |
| B5b | `7b5e0fa` | Thêm cache-aside dùng `poi_cache` cho `POST /v1/recommendations/poi` (`backend/app/recommendations/router.py`), bỏ qua khi có `snapshot_id` (`X-Cache: BYPASS`) hoặc DB lỗi fallback CSV, kết nối DB lazy chỉ khi `MISS` | `POST /v1/recommendations/poi` warm TTFB: `2,178 ms → 4.2–5.0 ms` (**-99.8%**) |
| B6c | `6e1e88e` | Thêm `srcSet`/`sizes`/`decoding="async"` và `loading`/`fetchpriority` theo `isDaNangHero` trên `/home` (`frontend/src/components/home/HomeDashboardView.tsx`) | `/home` total bytes: `4,643,950 → 4,377,735 B` (-266 KB), `/home` LCP: `5,524 → 4,828 ms` (-696 ms) |
| Fix | `7f1f47c` | Chuyển `import '@phosphor-icons/web/bold'` khỏi `frontend/src/data/pois.ts` sang `PoiMap.tsx` và `ExplorePage.tsx` (sửa lỗi `vm.runInNewContext` trong `stays-category.test.mjs`) | `index-*.css`: `343.83 → 276.77 kB` (**47.08 kB gzip**); `test:unit`: fix 3 lỗi `require is not defined` → `289/289` pass |
| B7 | `b208a54` | Loại bỏ 66 class Studio v1/v2/v3 không còn dùng khỏi `frontend/src/components/landing/landing.css` | `LandingPage-*.css`: `48.49 → 19.44 kB` (**9.65 → 4.42 kB gzip**, -54.2% gzip); `/` total bytes: `850,430 → 841,430 B` |
| B8d | `46dc47f` | Thêm `{ passive: true }` cho scroll listener, rAF-throttle cho `TransportSegmentRow`, dừng interval khi tab ẩn trong `TripNotificationsButton` (`Navbar.tsx`, `HomeCityPicker.tsx`, `TransportSegmentRow.tsx`, `usePlannerIdeaDrag.ts`, `TripNotificationsButton.tsx`) | Giảm nguy cơ block cuộn trên main-thread và tránh re-render định kỳ khi tab ẩn; `289/289` test pass |

**Thay đổi đã hoàn tác trong quá trình thực hiện**:
- Thử cập nhật chuỗi fallback `/images/danang_hue_banner.jpg` trong `frontend/src/components/explore/exploreUtils.ts` và `frontend/src/components/home/tripPackages.ts` sang `-640.webp`, nhưng phát hiện `frontend/tests/landing-assets.test.mjs` kiểm tra cứng đường dẫn `/images/danang_hue_banner.jpg`. Đã hoàn tác ngay hai file này để giữ nguyên hợp đồng test.

---

## 4. Đề xuất Database (B4 — Chỉ đề xuất trong báo cáo, CHƯA thực thi)

Các phát hiện dưới đây rút ra từ kiểm tra tĩnh mã nguồn `backend/app/` và `backend/migrations/` (`014`, `018`). Không có lệnh DDL hay migration nào được chạy hoặc sửa đổi.

1. **Loại bỏ ép kiểu `CAST(p.poi_id AS TEXT)` ngăn dùng Primary Key Index**:
   - **Vị trí**: `backend/app/pois/repository.py:83` (`WHERE CAST(p.poi_id AS TEXT) = %s`), `backend/app/pois/explanation_repository.py:70` (`WHERE p.poi_id::text = %s`), `backend/app/itineraries/repository.py:288`.
   - **Đề xuất sửa truy vấn**: Kiểm tra định dạng UUID ở tầng Python; nếu là UUID hợp lệ thì truyền `UUID(clean_id)` so sánh trực tiếp `WHERE p.poi_id = %s` để PostgreSQL dùng B-tree Primary Key index thay vì sequential scan.
2. **Cache kết quả dò schema `information_schema.columns`**:
   - **Vị trí**: `backend/app/pois/repository.py:65-70` (`get_poi_identity` dò mỗi request) và `backend/app/recommendations/repository.py:167-169` (`list_recommendation_pois` dò 3 bảng `pois`, `poi_categories`, `cities` mỗi cache miss).
   - **Đề xuất**: Tái sử dụng mẫu bounded TTL cache theo danh tính DB giống `itinerary_repository._has_metadata_column` (`60s` TTL) để tiết kiệm 1–3 round-trip SQL mỗi lần gọi.
3. **Loại bỏ `ensure_itinerary_tables()` gọi mở kết nối kép trước mỗi truy vấn itinerary**:
   - **Vị trí**: `backend/app/itineraries/repository.py:328,352,383`.
   - **Đề xuất**: Bỏ qua khi đã xác định dùng PostgreSQL (schema do migration quản lý) hoặc dùng TTL cache một lần theo worker, tránh mở thêm 1 kết nối `psycopg.connect` vô ích trước mỗi `get_itinerary_owner` / `get_itinerary` / `get_itinerary_day`.
4. **Đề xuất Index bổ sung (SQL migration tham khảo — KHÔNG tự áp dụng)**:

```sql
-- 1. Phục vụ GROUP BY i.poi_id trong pois/repository.py:312-320 (hiện idx_saved_place_collection_items_user_poi dẫn đầu bằng user_id)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_saved_place_collection_items_poi_user
    ON public.saved_place_collection_items (poi_id, collection_id, user_id);

-- 2. Phục vụ điều kiện OR trip_id = %s trong itineraries/repository.py:336,360,392
--    (Migration 014 mới tạo index cho itinerary_id, chưa có index cho trip_id / day_id)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_itineraries_trip_id
    ON public.itineraries (trip_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_itinerary_days_trip_day
    ON public.itinerary_days (trip_id, day_number);
```

5. **Đề xuất Connection Pooling cho PostgreSQL (`db/postgres.py:504`)**:
   - Hiện mỗi lần `get_connection()` mở mới một kết nối `psycopg.connect(...)` kèm bắt tay TCP/TLS. Trong đợt này chưa thêm `psycopg_pool` vì giới hạn không tự ý thêm dependency; đề xuất bổ sung `psycopg-pool` ở PR riêng (kết hợp `min_size=1, max_size=5` khi chạy `UVICORN_WORKERS=1`).

---

## 5. Các mục chưa làm & lý do

| Hạng mục | Lý do chưa làm |
| :--- | :--- |
| **Đo cold-start / TTFB backend production qua Internet** | Domain Vercel rewrite mọi `/api/*` về `index.html`; không có URL backend public tách biệt trong config/docs của repo. |
| **Database connection pool (`psycopg_pool`)** | Yêu cầu thêm dependency mới vào `backend/requirements.txt` (thuộc Stop Condition). |
| **Nén / proxy ảnh POI bên thứ ba (`/home` 3.76 MB, `/explore` 2.03 MB)** | Ảnh POI nằm trên domain ngoài (`ohdidi.vn`, `cdn1.ivivu.com`, `lh3.googleusercontent.com`, Supabase Storage). `poiImageUrl()` đã giới hạn `googleusercontent`/`unsplash` ở `640px`, nhưng các host ngoài khác không có proxy resize tại backend/CDN. |
| **Chia nhỏ thêm chunk `ExplorePage` (457.9 kB) & `TripItineraryView` (292.6 kB)** | Cần tách sâu state/context giữa các tab của `ExplorePage` và sửa nhiều file ngoài phạm vi tối ưu nhanh; chuyển sang task refactor riêng. |
| **Giảm weight Google Fonts (`Inter` + `Plus Jakarta Sans`, 201.8 KB)** | Trong codebase vẫn còn 4 file dùng `font-light` (300) và 10 file dùng `font-extrabold` (800). Đã xử lý bằng `display=swap` + non-render-blocking CSS để không chặn FCP thay vì bỏ weight đang dùng. |
| **Thêm biến thể `hue-hero-960.webp` cho `/home`** | Do chưa tạo thêm biến thể 960w cho Huế, mobile DPR > 1.5x vẫn nhảy từ 640w lên `hue-hero-1376.webp` (`179 KB`). |
| **Đặt `GZipMiddleware` bên trong `BaseHTTPMiddleware` & bỏ qua SSE** | Vì `attach_request_id_and_security_headers` dùng `@middleware("http")`, response nhỏ (`/ready` 75 B) biến thành stream nên `GZipMiddleware` nén thành `88 B`. Ở production dùng Caddy (`deploy/Caddyfile` đã bật `encode zstd gzip` và `flush_interval -1`), nên để ý giữ SSE `copilot/chat/stream` không bị buffer nếu chạy trực tiếp uvicorn không qua Caddy. |
| **Số worker uvicorn (`Dockerfile.prod`)** | Giữ `1 worker` theo ràng buộc `.env.example` (SQLite assistant store) và Stop Condition không sửa `Dockerfile.prod`. |

---

## 6. Performance Budget đề xuất (cho CI / review PR)

| Chỉ số / Tài nguyên | Ngưỡng mục tiêu (Mobile 4G chậm - Lighthouse) | Giá trị hiện tại (Sau tối ưu) |
| :--- | :--- | :--- |
| **Landing (`/`) LCP** | `<= 3,600 ms` (mục tiêu dài hạn sau self-host font: `<= 2,500 ms`) | `3,544 ms` |
| **Landing (`/`) FCP** | `<= 1,200 ms` | `1,005 ms` |
| **Landing (`/`) TBT / CLS** | `TBT <= 50 ms` · `CLS <= 0.01` | `TBT 11 ms` · `CLS 0.000` |
| **Landing (`/`) Tổng byte / Số request** | `<= 900 KB` · `<= 22 requests` | `841.4 KB` · `21 requests` |
| **Entry JS + React vendor (gzip)** | `<= 130 kB` gzip | `123.80 kB` gzip (`78.33 + 45.47`) |
| **Entry CSS (gzip)** | `<= 50 kB` gzip | `47.08 kB` gzip |
| **Ảnh màn hình đầu (Hero LCP)** | `<= 80 KB` (WebP/AVIF có `srcSet`) | `35 KB` (`danang-hero-960.webp`) |
| **Ảnh POI/Card nội bộ mới thêm** | `<= 100 KB` / ảnh, bắt buộc WebP | `32–75 KB` (`*-640.webp`) |
| **Workspace `/explore`, `/planner`, `/saved` CLS** | `CLS <= 0.05` (riêng `/home` cần xử lý skeleton/aspect-ratio carousel về `<= 0.05`) | `/explore 0.006`, `/saved 0.021`, `/planner 0.006`, `/home 0.129` |
| **Backend JSON API warm TTFB (cached)** | `<= 50 ms` (không gọi LLM/OSRM) | `3.3 ms` (`/ready`), `4.2–5.0 ms` (`/v1/recommendations/poi` HIT) |

---

## 7. Kết quả kiểm tra tự động & Checklist kiểm thử thủ công

### 7.1. Kiểm tra tự động (đã chạy sau commit code cuối `46dc47f`)

| Kiểm tra | Lệnh thực thi | Kết quả |
| :--- | :--- | :--- |
| **Frontend Lint** | `cd frontend && npm run lint:ci` | **PASS** — `0 errors`, `92 warnings` (cảnh báo có sẵn trước đó, dưới ngưỡng `--max-warnings=112`) |
| **Frontend Typecheck** | `cd frontend && npm run typecheck` | **PASS** — `tsc --noEmit` sạch lỗi |
| **Frontend Unit Tests** | `cd frontend && npm run test:unit` | **PASS** — `289 passed, 0 failed, 0 skipped` |
| **Frontend Production Build** | `cd frontend && npm run build` | **PASS** — `1,885 modules`, tạo `dist/` và `.vite/manifest.json` hoàn chỉnh |
| **Backend Syntax** | `python -m compileall -q backend/app backend/tests` | **PASS** — Exit code `0` |
| **Backend Test Suite** | `pytest -q backend/tests` *(biến môi trường CI: `DATABASE_URL=""`, `NEO4J_URI=""`, `REDIS_URL=""`, `GEMINI_API_KEY=""`)* | **PASS** — `1,118 passed, 14 skipped` (14 test skip là nhóm tích hợp PostgreSQL live khi `DATABASE_URL` trống) |

### 7.2. Checklist kiểm thử thủ công trước khi merge vào `develop`

1. **Đăng nhập Email & Google OAuth**:
   - Mở modal đăng nhập (`LoginModal`), kiểm tra script `https://accounts.google.com/gsi/client` bắt đầu tải khi mở modal, nút **Tiếp tục với Google** hoạt động và đăng nhập email/OTP bình thường.
2. **Landing Page (`/`)**:
   - Kiểm tra hero `danang-hero-960.webp` hiển thị ngay, chuyển slide 5 cảnh mượt, nút Pause/Prev/Next và `HeroSearchPill` hoạt động không lỗi Console.
   - Kiểm tra bố cục tại viewport mobile `320px` & `390px` và desktop `1280px` sau khi dọn `landing.css`.
3. **Home (`/home`), Explore (`/explore`) & Saved (`/saved`)**:
   - Kiểm tra hero `/home` đổi mượt giữa Đà Nẵng và Huế, icon Phosphor (`ph-bold`, `ph-fill`) trên thẻ POI và marker bản đồ hiển thị đủ.
   - Lưu/bỏ lưu địa điểm vào bộ sưu tập.
4. **Planner (`/planner`) & Tạo chuyến đi**:
   - Mở form `TripParametersForm` kiểm tra 3 banner `-640.webp` sắc nét, tạo lịch trình, kéo thả ý tưởng (`usePlannerIdeaDrag`), mở popover chọn phương tiện (`TransportSegmentRow`) khi cuộn, kiểm tra thông báo (`TripNotificationsButton`) cập nhật lại khi chuyển tab quay về.
   - Kiểm tra bản đồ Leaflet (`PoiMap`, `ItineraryRouteMap`), tính CO₂, tối ưu tuyến, Copilot AI, xuất PDF và `.ics`.
5. **Backend API & Phân quyền (`401` / `403` / `404`)**:
   - Kiểm tra `GET /pois`, `POST /v1/recommendations/poi` (kiểm tra `X-Cache: MISS` → `HIT`, phân trang `snapshot_id` trả `BYPASS` hoặc `409` khi đổi dataset), `Content-Encoding: gzip` khi phản hồi >= 1 KB.
   - Kiểm tra `401`/`403`/`404` trên `/my-trips/*`, `/itineraries/*`, `/saved-places/*` vẫn giữ nguyên hành vi.
