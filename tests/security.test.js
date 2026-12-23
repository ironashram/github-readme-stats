import { afterEach, describe, expect, it } from "@jest/globals";
import axios from "axios";
import MockAdapter from "axios-mock-adapter";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import wakatime from "../api/wakatime.js";
import { Card } from "../src/common/Card.js";
import { getCardColors, isValidGradient } from "../src/common/color.js";
import { renderError } from "../src/common/render.js";
import { themes } from "../themes/index.js";

const mock = new MockAdapter(axios);
const SCRIPT = "<script>alert(1)</script>";

afterEach(() => {
  mock.reset();
});

describe("Untrusted card parameters", () => {
  it("should not let border_radius inject markup", () => {
    const card = new Card({ border_radius: `5"/>${SCRIPT}<rect rx="5` });
    const svg = card.render("");
    expect(svg).not.toContain("<script");
    expect(svg).toContain('rx="4.5"');
  });

  it("should keep valid border_radius values", () => {
    expect(new Card({ border_radius: "0" }).border_radius).toBe(0);
    expect(new Card({ border_radius: "10.5" }).border_radius).toBe(10.5);
    expect(new Card({ border_radius: "-1" }).border_radius).toBe(4.5);
  });

  it("should not let the gradient angle inject markup", () => {
    const bg_color = `0)"/>${SCRIPT},fff,000`;
    const colors = getCardColors({ bg_color });
    expect(new Card({ colors }).render("")).not.toContain("<script");
    expect(
      renderError({ message: "error", renderOptions: { bg_color } }),
    ).not.toContain("<script");
  });

  it("should keep every gradient theme valid", () => {
    const gradients = Object.values(themes).filter((theme) =>
      theme.bg_color.includes(","),
    );
    expect(gradients.length).toBeGreaterThan(0);
    gradients.forEach((theme) => {
      expect(isValidGradient(theme.bg_color.split(","))).toBe(true);
    });
  });
});

describe("Wakatime endpoint", () => {
  it("should ignore api_domain and only contact wakatime.com", async () => {
    mock.onGet().reply(404);
    await wakatime(
      { query: { username: "user", api_domain: "internal.example" } },
      { setHeader: () => {}, send: () => {} },
    );
    expect(mock.history.get.map((req) => new URL(req.url).host)).toStrictEqual([
      "wakatime.com",
    ]);
  });
});

describe("File cache", () => {
  it("should remove expired entries when writing", async () => {
    const cwd = process.cwd();
    const env = process.env.NODE_ENV;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "readme-stats-"));
    try {
      process.chdir(dir);
      const cache = await import("../src/common/fileCache.js?expiry");
      process.env.NODE_ENV = "production";
      cache.setCachedData("stats", { username: "old" }, {});
      const [expired] = fs.readdirSync(cache.CACHE_DIR);
      const past = new Date(Date.now() - cache.DEFAULT_TTL - 60_000);
      fs.utimesSync(path.join(cache.CACHE_DIR, expired), past, past);

      cache.setCachedData("stats", { username: "new" }, {});

      const files = fs.readdirSync(cache.CACHE_DIR);
      expect(files).toHaveLength(1);
      expect(files).not.toContain(expired);
    } finally {
      process.env.NODE_ENV = env;
      process.chdir(cwd);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
