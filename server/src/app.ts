import express, { type Express } from "express";
import { join } from "node:path";
import cookieParser from "cookie-parser";
import type { Db } from "./db";
import { asyncHandler, errorHandler, HttpError } from "./http";
import { authRouter, requireUser } from "./auth/auth";
import { purchasesRouter } from "./purchases/routes";
import { brandsRouter, portfolioRouter, pricesRouter } from "./routes";
import type { PriceService } from "./prices/service";
import type { TrendModel } from "./ai/trend";
import { trendsRouter } from "./trends/routes";
import type { ChatModel } from "./ai/chat";
import { chatRouter } from "./chat/routes";
import { widgetRouter } from "./widget/routes";

export interface AppDeps {
  db: Db;
  prices: PriceService;
  /** Đồng hồ, tiêm vào để test "hôm nay" / "hiện tại" */
  now?: () => Date;
  /** AI nhận định xu hướng giá; không có (thiếu API key) thì API trả 503, phần khác vẫn chạy */
  trendModel?: TrendModel;
  /** AI cho chat hỏi đáp; không có thì API chat trả 503 */
  chatModel?: ChatModel;
  /** Thư mục bản build của web (web/dist). Có thì server trả luôn giao diện, để deploy một service duy nhất */
  webDist?: string;
  /** Giá cũ quá số phút này thì widget chờ lấy giá mới (PRICE-BR-010); không có = đang tắt lấy giá tự động */
  priceMaxAgeMin?: number;
}

/** Tạo app Express (không listen) để server và test dùng chung. */
export function createApp({ db, prices, now = () => new Date(), webDist, trendModel, chatModel, priceMaxAgeMin }: AppDeps): Express {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  // Lịch bên ngoài gọi để đánh thức server miễn phí (PRICE-BR-009). Truy vấn bảng thật để DB miễn phí
  // không bị tạm dừng vì lâu không dùng. API công khai nên không gọi nguồn giá ở đây: server thức
  // dậy thì lịch lấy giá tự chạy.
  app.get(
    "/api/health",
    asyncHandler(async (_req, res) => {
      try {
        await db.one("SELECT id FROM brands LIMIT 1");
      } catch (err) {
        console.error("[health] không truy vấn được DB:", (err as Error).message);
        throw new HttpError(503, "Không kết nối được cơ sở dữ liệu");
      }
      res.set("Cache-Control", "no-store");
      res.json({ ok: true, priceCheckedAt: prices.lastCheckedAt() });
    }),
  );
  app.use("/api/auth", authRouter(db));
  const auth = requireUser(db);
  app.use("/api/brands", auth, brandsRouter(db));
  app.use("/api/prices", auth, pricesRouter(db, prices));
  app.use("/api/purchases", auth, purchasesRouter(db, prices, now));
  app.use("/api/portfolio", auth, portfolioRouter(db, prices, now));
  app.use("/api/trends", auth, trendsRouter(db, prices, trendModel, now));
  app.use("/api/chat", auth, chatRouter(db, prices, chatModel, now));
  // Widget tự xác thực: số liệu dùng mã widget, quản lý mã dùng cookie (HOLD-UC02)
  app.use("/api/widget", widgetRouter(db, prices, auth, now, priceMaxAgeMin));
  // /api lạ trả lỗi JSON, không rơi xuống trang web phía dưới
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Không tìm thấy" });
  });

  if (webDist) {
    app.use(express.static(webDist));
    // Web dùng route phía trình duyệt (/lan-mua, /sua/5…): mở thẳng hoặc tải lại trang thì trả index.html
    app.get("*", (_req, res) => {
      res.sendFile(join(webDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
