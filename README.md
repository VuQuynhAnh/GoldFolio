# GoldFolio

Sổ tài sản vàng bạc cá nhân. Ghi từng lần mua (thương hiệu, sản phẩm, khối lượng, ngày giờ mua, giá mua) và so với giá **mua vào** hiện tại của cửa hàng để thấy lãi/lỗ. Thương hiệu mặc định là Phú Quý, giá lấy tự động từ trang của Phú Quý.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `shared/` | Quy đổi khối lượng, tính tiền và lãi/lỗ, định dạng số và ngày giờ VN (dùng chung server + web) |
| `server/` | Express + PostgreSQL (`pg`), API `/api/*`, adapter giá Phú Quý, lịch lấy giá |
| `web/` | Vite + React + Tailwind 4 + Recharts, giao diện tối mobile-first (màu theo token trong `web/src/index.css`, font Be Vietnam Pro đóng gói sẵn): 3 tab dưới (Tổng quan / Biểu đồ / Chi tiết), nút + để thêm, form toàn màn hình |
| `android/` | App Android: GoldFolio trong app (webview) và widget màn hình chính (Kotlin, SDK chuẩn, không thư viện ngoài). GitHub Actions build APK khi `android/` đổi |

## Chạy

Cần Node 22 (`.nvmrc`).

```bash
npm install
cp server/.env.example server/.env   # tuỳ chỉnh nếu cần
npm run dev                           # server :4000 + web :5173 (proxy /api)
```

| Việc | Lệnh |
|---|---|
| Test (shared + server + web; server chạy trên PGlite, không cần Postgres thật) | `npm test` |
| Test một file | `cd server && npx vitest run test/api.test.ts` · `cd web && npx vitest run test/shell.test.tsx` |
| Kiểm tra kiểu | `npm run lint` |
| Build web | `npm run build` |
| Đồng bộ danh mục sản phẩm | `npm run seed` (chỉ thêm/cập nhật, không xoá) |
| Xoá sạch dữ liệu (**mất mọi tài khoản và lần mua**) | Trong SQL Editor của Supabase: `TRUNCATE users, purchases, sessions RESTART IDENTITY CASCADE;` |

### Biến môi trường (`server/.env`)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | 4000 | Cổng API |
| `DATABASE_URL` | (trống) | Chuỗi kết nối PostgreSQL. Trống thì `pg` đọc `PGHOST`/`PGUSER`/… |
| `DB_SSL_CA` | (trống) | Tuỳ chọn. Đường dẫn file CA của Supabase để bật SSL có kiểm chứng chỉ; trống = không SSL |
| `PRICE_INTERVAL_MIN` | 15 | Chu kỳ lấy giá hiện tại (phút) |
| `GEMINI_API_KEY` | (trống) | Tuỳ chọn. API key Google AI Studio (gói miễn phí, tạo ở aistudio.google.com → Get API key) để bật **AI nhận định xu hướng**. Trống = tắt, app vẫn chạy |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Tuỳ chọn. Đổi model Gemini chính |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Tuỳ chọn. Model dự phòng, tự dùng khi model chính quá tải (503 "high demand") hoặc hết lượt (429) |
| `PRICE_FETCH_ENABLED` | 1 | Đặt 0 để tắt lấy giá |

### Cơ sở dữ liệu (Supabase free)

Dữ liệu nằm trên PostgreSQL ở Supabase, nên chạy server ở máy nào cũng dùng chung một DB.

1. Tạo tài khoản và project tại supabase.com (gói Free). Ghi lại mật khẩu database khi tạo.
2. Nút **Connect** của project → **Connection string** → chọn **Session pooler** (chạy được cả mạng chỉ có IPv4). Copy chuỗi, thay mật khẩu, dán vào `DATABASE_URL` trong `server/.env`.
3. *(Tuỳ chọn)* Mã hoá đường truyền tới Supabase: **Project Settings → Database → SSL Configuration → Download certificate**, lưu file và điền đường dẫn vào `DB_SSL_CA`. Để trống thì kết nối không SSL (giống SmartClocking) — vẫn chạy, nhưng dữ liệu đi trên mạng không mã hoá.
4. `npm run dev`: server tự tạo bảng và danh mục sản phẩm lần đầu chạy.

Gói Free tạm dừng project sau 7 ngày không có truy cập; vào dashboard bấm **Restore** là chạy lại, dữ liệu còn nguyên. Không kết nối được thì server in "Không kết nối được PostgreSQL" và thoát.

### Mạng công ty có chứng chỉ riêng

Nếu log in `self-signed certificate in certificate chain` thì Node chưa tin CA của mạng. Xuất CA gốc của công ty ra file PEM, rồi đặt biến môi trường **hệ thống** trước khi chạy (biến này không đọc từ `.env`):

```powershell
setx NODE_EXTRA_CA_CERTS "C:\duong-dan\ca-cong-ty.pem"
```

Đừng tắt kiểm tra TLS (`NODE_TLS_REJECT_UNAUTHORIZED=0`).

## Deploy lên Render (một Web Service)

Server trả luôn giao diện web đã build (`web/dist`), nên chỉ cần một service.

| Mục | Giá trị |
|---|---|
| Branch | `main` |
| Language | Node (phiên bản lấy từ `.nvmrc`) |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start` |
| Region | gần region của Supabase (vd Supabase Paris → Render Frankfurt) |
| Biến môi trường | `DATABASE_URL`, `NODE_ENV=production` (cookie chỉ gửi qua HTTPS); `DB_SSL_CA` bỏ trống; `GEMINI_API_KEY` nếu muốn bật AI nhận định. **Không** đặt `PORT`, Render tự cấp |

- `--include=dev` là bắt buộc: có `NODE_ENV=production` thì `npm ci` bỏ qua devDependencies (vite, tailwind…) và build web hỏng.
- Gói Free ngủ sau 15 phút không có truy cập: lần mở đầu chậm khoảng 1 phút, lúc ngủ không lấy giá 15 phút/lần. Widget hỏi lúc giá đã cũ thì server lấy giá mới trước khi trả.

### Đánh thức server mỗi giờ (miễn phí)

App Android đã tự gọi server (mục Widget Android), nên phần này là **dự phòng, không bắt buộc**: dùng khi điện thoại chặn app chạy nền hoặc tắt lâu ngày. Để giá được kiểm đều và Supabase Free không tạm dừng DB sau khoảng 7 ngày không dùng, tạo một lịch ở [cron-job.org](https://cron-job.org) (miễn phí):

1. Đăng ký tài khoản → **Create cronjob**.
2. URL: `https://<địa chỉ GoldFolio>/api/health`.
3. Lịch tuỳ chỉnh (Custom), múi giờ `Asia/Ho_Chi_Minh`: giờ **6 đến 22**, phút **0 và 2**, mọi ngày. Dạng crontab: `0,2 6-22 * * *`.
4. Thông báo: bật báo khi lịch bị tự tắt. Báo khi lỗi thì chỉ bật nếu đặt được "sau 3 lần lỗi liên tiếp".

- **Vì sao gọi hai lượt:** lượt phút 0 đánh thức server và **thường báo timeout, đó là bình thường** (cron-job.org chỉ chờ 30 giây); lượt phút 2 phải thành công. Chỉ gọi một lượt thì lịch lỗi liên tục và bị tự tắt.
- **Chi phí:** 34 lượt/ngày, server thức khoảng 150 giờ/tháng (chưa tính lúc bạn mở web và widget), trong hạn mức 750 giờ. Hết giờ thì Render tạm dừng service tới đầu tháng sau chứ không tính tiền. Vượt băng thông hoặc phút build mà workspace **có gắn thẻ** thì Render tính thêm tiền; muốn chắc chắn 0 đồng thì đừng gắn thẻ.

## API

Mọi API trừ `/api/auth/*`, `GET /api/health` và `GET /api/widget` cần đăng nhập (cookie `sid`). Lỗi trả `{ error, fields? }`, thông báo tiếng Việt.

| Method · path | Việc |
|---|---|
| `POST /api/auth/register` · `login` · `logout`, `GET /api/auth/me` | Tài khoản |
| `GET /api/health` | Cho lịch bên ngoài đánh thức server, không cần đăng nhập: `{ ok, priceCheckedAt }`; DB lỗi thì 503 |
| `GET /api/brands` | Thương hiệu + sản phẩm chọn được |
| `GET /api/prices/suggest?productId&date&time` | Gợi ý đơn giá mua (giá bán ra tại thời điểm mua) |
| `POST /api/purchases/batch` | Thêm tài sản nhiều sản phẩm một lần `{ purchaseDate, purchaseTime, note, items: [...] }`; mỗi dòng một lần mua, một dòng sai thì không lưu dòng nào (lỗi dạng `items.<i>.<ô>`) |
| `GET /api/purchases/:id`, `POST /api/purchases`, `PUT/DELETE /api/purchases/:id` | Lần mua của mình. Để trống `unitPrice` và `totalPrice` thì server tự lấy giá bán ra tại thời điểm mua (`priceSource: "auto"`, `priceNote` ghi nguồn); không tìm được giá thì 400 |
| `GET /api/portfolio` | Tổng quan, nhóm kim loại/sản phẩm, danh sách lần mua kèm lãi/lỗ |
| `GET /api/portfolio/history?productId` | Biểu đồ giá theo các mốc mua |
| `GET /api/trends?metal=gold\|silver` | AI nhận định xu hướng 30 ngày của kim loại (mỗi ngày phân tích một lần, lưu lại) |
| `POST /api/trends/refresh` | "Phân tích lại" `{ metal }`, tối đa 3 lần/ngày |
| `GET /api/chat` | Số câu hỏi AI còn lại hôm nay |
| `POST /api/chat` | Hỏi AI `{ messages: [{ role, content }] }` → `{ reply, questionsLeft }`; tối đa 20 câu/ngày, server không lưu nội dung |
| `GET /api/widget/token`, `POST /api/widget/token`, `DELETE /api/widget/token` | Mã widget của mình: xem đã có chưa, tạo mới (trả mã đúng một lần, mã cũ hết hiệu lực), thu hồi |
| `GET /api/widget` | Số liệu cho widget, xác thực bằng header `Authorization: Bearer <mã widget>` (không dùng cookie). Chỉ đọc; có sẵn chuỗi đã định dạng (`valueText`, `pnlText`, `price.text`, `priceTimeText`) |

## Widget Android

App `android/` hiện tổng tài sản, lãi/lỗ và giá mua vào · bán ra của vàng, bạc trên màn hình chính.

- **Build:** workflow `.github/workflows/android-widget.yml` chạy khi đẩy thay đổi trong `android/` lên `main` (hoặc bấm Run workflow), đính `goldfolio-widget.apk` vào bản phát hành mới nhất (tag `widget-v<số>`).
- **Cài:** trong GoldFolio vào **Widget** → Tạo mã widget → Chép mã kết nối; trên điện thoại tải APK ở Releases, cài, mở app, dán mã, Lưu, rồi thêm widget ra màn hình chính.
- **App = GoldFolio trong app:** sau khi dán mã, mở app (hoặc bấm vào số liệu trên widget) là mở GoldFolio trong app (webview), đăng nhập một lần rồi nhớ. Menu ⋮ có "Cài đặt widget" (dán lại mã) và "Thêm widget".
- **Mã kết nối** = `<địa chỉ GoldFolio>#<mã widget>`. Server chỉ lưu bản băm SHA-256 của mã.
- **Cập nhật:** widget tự làm mới khoảng 30 phút một lần; app còn có lịch riêng mỗi giờ, chạy cả khi không có widget trên màn hình. Bấm dòng giờ trên widget để làm mới ngay. Dòng "Tự cập nhật …" cũ nhiều tiếng thì có thể điện thoại đang chặn app: menu ⋮ → Cài đặt widget → "Cho phép chạy nền". Lỗi mạng hoặc server đang ngủ thì widget giữ số cũ và ghi lỗi.
- **Khoá ký và cập nhật trong app:** Khoá ký cố định: lần build đầu GitHub Actions tự tạo `android/release-key.p12` và lưu vào repo; mật khẩu là Secret `ANDROID_KEYSTORE_PASSWORD` nếu có, không có thì dùng mật khẩu ghi sẵn trong workflow (app cá nhân, chấp nhận khoá công khai, user chốt 2026-11-18). Từ đó bản mới cài đè được bản cũ: app tự hỏi "Có bản mới" mỗi ngày một lần, hoặc menu ⋮ → "Kiểm tra cập nhật". Chuyển từ bản ký khoá debug cũ sang khoá cố định thì phải gỡ app một lần cuối. **Không** đặt hay đổi Secret sau khi khoá đã tạo (mật khẩu khác thì build lỗi); không xoá file khoá (mọi máy phải gỡ app cài lại).

## Nguồn giá

Phú Quý không có API. Adapter đọc HTML của `phuquygroup.vn` (vàng, VNĐ/chỉ), `giabac.phuquygroup.vn` (bạc, VNĐ/lượng hoặc VNĐ/kg) và `phuquygroup.vn/XemLai?date=` (giá theo ngày). Trang đổi cấu trúc thì adapter bỏ cả bảng và giữ giá cũ; test với HTML thật ở `server/test/fixtures/phuquy/`.

Danh mục thương hiệu và sản phẩm nằm ở `server/src/catalog.ts`.

## Giao diện

Dự kiến dùng component trang trí của [React Bits](https://reactbits.dev) (`npx shadcn@latest add @react-bits/<Tên>-TS-TW` trong `web/`, đã có `components.json`). Số tiền và lãi/lỗ luôn hiện thẳng, không hiệu ứng.
