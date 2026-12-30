import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { PriceService } from "../src/prices/service";
import type { Db } from "../src/db";
import { FakeSource, goldSection, testDb } from "./helpers";

const NOW = new Date("2026-11-02T03:00:00.000Z");

let db: Db;
let source: FakeSource;
let prices: PriceService;

beforeEach(async () => {
  db = await testDb();
  source = new FakeSource();
  source.live = [goldSection("2026-11-02", "09:00", 13_550_000, 13_850_000)];
  prices = new PriceService(db, [source], () => NOW);
});

describe("API cho lịch gọi từ ngoài đánh thức server (PRICE-BR-009)", () => {
  it("không cần đăng nhập, báo lần kiểm giá gần nhất, không tự gọi nguồn giá", async () => {
    const app = createApp({ db, prices, now: () => NOW, priceMaxAgeMin: 15 });
    const before = await request(app).get("/api/health").expect(200);
    expect(before.body).toEqual({ ok: true, priceCheckedAt: null });
    expect(before.headers["cache-control"]).toBe("no-store");
    expect(source.liveCalls).toBe(0);

    await prices.refreshLive("phuquy");
    const after = await request(app).get("/api/health").expect(200);
    expect(after.body).toEqual({ ok: true, priceCheckedAt: NOW.toISOString() });
  });

  it("có truy vấn DB thật; DB lỗi thì 503 và không lộ chi tiết lỗi", async () => {
    const broken: Db = { ...db, query: () => Promise.reject(new Error("bí mật nội bộ")), one: () => Promise.reject(new Error("bí mật nội bộ")) };
    const res = await request(createApp({ db: broken, prices })).get("/api/health").expect(503);
    expect(res.body).toEqual({ error: "Không kết nối được cơ sở dữ liệu" });
  });
});
