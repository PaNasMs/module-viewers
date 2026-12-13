import { chromium, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/google/chrome/chrome",
  args: ["--no-sandbox"],
});
const base = process.env.NAS_ORIGIN ?? "http://127.0.0.1:15178";
const entries = ["a.png", "b.png"].map((name) => ({
  name,
  path: "/test/" + name,
  directory: false,
  link: false,
  size: 1024,
  modified: 1,
  revision: "test",
}));
const installed = ["files", "viewers"].map((id) => ({
  id,
  title: id,
  enabled: true,
  version: "test",
  files: { "ui/index.js": "test", "ui/index.css": "test" },
}));
const labels = {
  en: [
    "Zoom in",
    "Pan left",
    "Pan right",
    "Pan up",
    "Pan down",
    "Rotate right",
    "Fit to window",
  ],
  ru: [
    "Увеличить",
    "Показать левую часть",
    "Показать правую часть",
    "Показать верхнюю часть",
    "Показать нижнюю часть",
    "Повернуть вправо",
    "Вписать в окно",
  ],
  uk: [
    "Збільшити",
    "Показати ліву частину",
    "Показати праву частину",
    "Показати верхню частину",
    "Показати нижню частину",
    "Повернути праворуч",
    "Вмістити у вікно",
  ],
};
async function check(language, theme, width) {
  const page = await browser.newPage({ viewport: { width, height: 840 } });
  const png = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 1800;
      c.height = 1400;
      return c.toDataURL().split(",")[1];
    }),
    "base64",
  );
  await page.routeWebSocket("**/api/v1/**", () => {});
  await page.addInitScript(
    ({ language, theme }) => {
      localStorage.setItem("panasms-guest-language", language);
      localStorage.setItem("panasms-guest-theme", theme);
    },
    { language, theme },
  );
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const asset = url.pathname.match(
      /^\/api\/v1\/module-assets\/(files|viewers)\/(index\.css|index\.js|workspace\.js|chunks\/[\w.-]+\.js)$/,
    );
    if (asset)
      return route.fulfill({
        path: fileURLToPath(
          new URL(
            "../../" + asset[1] + "/dist/ui/" + asset[2],
            import.meta.url,
          ),
        ),
      });
    if (url.pathname.endsWith("/files/content"))
      return route.fulfill({ contentType: "image/png", body: png });
    const key = url.searchParams.get("view") ?? url.pathname.split("/").pop();
    const values = {
      session: { username: "test", role: "admin" },
      preferences: { language, theme, taskbar: [], taskbarMobile: [] },
      profile: { groups: [], keys: [] },
      modules: { installed },
      notifications: [],
      connections: [],
      grants: [],
      jobs: [],
      storage: { devices: [], mounts: [], arrays: [] },
      avatar: {},
      wallpaper: {},
      "storage-options": { devices: [] },
      files: { roots: ["/test"], places: [], path: "/test", entries },
    };
    return Object.hasOwn(values, key)
      ? route.fulfill({ json: values[key] })
      : route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });
  await page.goto(base + "/files?path=/test&file=/test/a.png");
  const stage = page.locator(".vw-stage");
  const image = stage.locator("img");
  await expect.poll(() => image.evaluate((el) => el.naturalWidth)).toBe(1800);
  const [zoom, left, right, up, down, rotate, fit] = labels[language];
  const command = async (name) => {
    const tools = page.locator(".vw-tools");
    const button = tools.getByRole("button", { name, exact: true });
    if (await button.isVisible()) await button.click();
    else await tools.locator("select").selectOption({ label: name });
  };
  for (let n = 0; n < 5; n++) await command(zoom);
  const corner = async (x, y) =>
    stage.evaluate(
      (el, [x, y]) => {
        const rect = el.getBoundingClientRect(),
          img = el.querySelector("img").getBoundingClientRect();
        const dx =
          img[x] -
          rect.left -
          el.clientLeft -
          (x === "left" ? 0 : el.clientWidth);
        const dy =
          img[y] -
          rect.top -
          el.clientTop -
          (y === "top" ? 0 : el.clientHeight);
        return Math.abs(dx) < 1 && Math.abs(dy) < 1;
      },
      [x, y],
    );
  for (const keyboard of [true, false]) {
    if (keyboard) await stage.focus();
    else await command(rotate);
    for (const [x, y] of [
      ["left", "top"],
      ["right", "top"],
      ["right", "bottom"],
      ["left", "bottom"],
    ]) {
      for (let i = 0; i < 10 && !(await corner(x, y)); i++) {
        if (keyboard) {
          await stage.press(x === "left" ? "ArrowLeft" : "ArrowRight");
          await stage.press(y === "top" ? "ArrowUp" : "ArrowDown");
        } else {
          await command(x === "left" ? left : right);
          await command(y === "top" ? up : down);
        }
        await expect(image).toHaveAttribute("alt", "a.png");
      }
      assert(
        await corner(x, y),
        [x, y, language, theme, width, keyboard].join(" "),
      );
    }
  }
  await page.locator(".vw-next").click();
  await expect(image).toHaveAttribute("alt", "b.png");
  await stage.press("ArrowLeft");
  await expect(image).toHaveAttribute("alt", "a.png");
  await command(zoom);
  await command(fit);
  await expect
    .poll(() =>
      stage.evaluate(
        (el) =>
          el.querySelector("img").getBoundingClientRect().width <=
          el.clientWidth + 1,
      ),
    )
    .toBe(true);
  await page.close();
  console.log("PASS", language, theme, width);
}
try {
  for (const language of ["en", "ru", "uk"])
    for (const theme of ["light", "dark", "light-glass", "dark-glass"])
      for (const width of [1440, 390]) await check(language, theme, width);
} finally {
  await browser.close();
}
