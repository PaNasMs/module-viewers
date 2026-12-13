import { chromium, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/google/chrome/chrome",
  args: ["--no-sandbox"],
});
const base = process.env.NAS_ORIGIN ?? "http://127.0.0.1:15178";
const entries = ["sample.txt"].map((name) => ({
  name,
  path: "/test/" + name,
  directory: false,
  link: false,
  size: 6,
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
  en: ["Back to folder", "Retry"],
  ru: ["Вернуться в папку", "Повторить"],
  uk: ["Повернутися до теки", "Повторити"],
};
async function check(language, theme, failure, backOnly = false) {
  const page = await browser.newPage({
    viewport: { width: theme.includes("glass") ? 1440 : 320, height: 820 },
  });
  let allowRetry = false;
  let reads = 0,
    workspace = 0,
    renderer = 0;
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

    if (asset?.[2] === "workspace.js") {
      workspace++;
      if (failure === "workspace" && !allowRetry) return route.abort();
    }
    if (asset?.[2].startsWith("chunks/editor")) {
      renderer++;
      if (failure === "editor" && !allowRetry) return route.abort();
      if (failure === "render" && !allowRetry)
        return route.fulfill({
          contentType: "text/javascript",
          body: 'export default function Fail(){throw Error("render failed")}',
        });
    }
    if (asset)
      return route.fulfill({
        path: fileURLToPath(
          new URL(
            "../../" + asset[1] + "/dist/ui/" + asset[2],
            import.meta.url,
          ),
        ),
      });

    if (url.pathname.endsWith("/files/content")) {
      reads++;
      if (failure === "content" && !allowRetry)
        return route.fulfill({ status: 503, body: "Unavailable" });
      return route.fulfill({ contentType: "text/plain", body: "sample" });
    }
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
  await page.goto(base + "/files?path=/test&file=/test/sample.txt");

  const [back, retry] = labels[language];
  console.log("checking", language, theme, failure);
  await expect(page.getByRole("alert").first()).toBeVisible();
  const folder = page.getByRole("button", { name: back, exact: true });
  await expect(folder).toBeVisible();
  await expect(page.getByRole("heading", { name: "sample.txt" })).toBeVisible();
  if (!backOnly) {
    const previousReads = reads;
    allowRetry = true;
    await page.getByRole("button", { name: retry, exact: true }).press("Enter");
    await expect(page.locator(".cm-content")).toContainText("sample");
    assert.equal(workspace, failure === "content" ? 1 : 2);
    assert.equal(renderer, ["editor", "render"].includes(failure) ? 2 : 1);
    assert.ok(reads > previousReads);
  }
  await folder.press("Enter");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("file"))
    .toBeNull();
  assert.equal(new URL(page.url()).searchParams.get("path"), "/test");
  await page.close();
  console.log("PASS", language, theme, failure);
}
try {
  await check("en", "light", "workspace", true);
  for (const language of Object.keys(labels))
    for (const theme of ["light", "dark", "light-glass", "dark-glass"])
      for (const failure of ["workspace", "editor", "render", "content"])
        await check(language, theme, failure);
} finally {
  await browser.close();
}
