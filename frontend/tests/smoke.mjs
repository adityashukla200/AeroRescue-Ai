// Use disposable QA accounts and non-sensitive fixtures only.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const {
  QA_URL = "http://127.0.0.1:5173",
  QA_ACCOUNT,
  QA_IMAGE,
  QA_VIDEO,
  QA_OUTPUT,
} = process.env;
const account = JSON.parse(readFileSync(QA_ACCOUNT, "utf-8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 930 } });
page.setDefaultTimeout(45000);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
page.on("response", (r) => {
  if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
});
const shot = async (name) => {
  if (QA_OUTPUT)
    await page.screenshot({
      path: QA_OUTPUT + "/" + name + ".jpg",
      quality: 80,
    });
};
const click = async (name) =>
  page.getByText(name, { exact: true }).first().click();
const fill = async (name, value) =>
  page.locator('[name="' + name + '"]').fill(value);
const visible = async (text) =>
  page.getByText(text, { exact: true }).first().waitFor();
const mobile = async (name) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(700);
  await shot(name);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    name + " overflow",
  );
  await page.setViewportSize({ width: 1440, height: 930 });
};
try {
  await page.goto(QA_URL);
  await visible("Launch dashboard");
  await page.waitForTimeout(1100);
  await shot("desktop");
  await mobile("mobile");
  await click("Sign in");
  await fill("email", account.email);
  await fill("password", account.password);
  await page
    .locator("dialog button[type=submit],dialog form button")
    .last()
    .click();
  await visible("Total missions");
  console.log("signed in");
  await page.reload();
  await visible("Total missions");
  await mobile("dashboard-mobile");
  await click("New mission");
  const name = "QA " + Date.now();
  await fill("name", name);
  await fill("area", "Manual test fixture");
  await fill("lat", "10");
  await fill("lng", "12");
  await click("Save mission");
  await visible("Mission timeline");
  await click("+ Add team");
  await fill("name", "Unit " + name);
  await click("Save team");
  await click("Assign");
  await visible("Team assigned");
  await page.waitForTimeout(400);
  await click("Analyze footage");
  await page.locator("input[type=file]").setInputFiles(QA_IMAGE);
  await click("Run detection");
  await visible("Download annotated image");
  await shot("analysis");
  const annotated = page.waitForEvent("download");
  await click("Download annotated image");
  assert.equal(
    readFileSync(await (await annotated).path()).readUInt16BE(0),
    0xffd8,
  );
  await click("Save to mission");
  await visible("Saved");
  console.log("saved image");
  await page.locator("button.row").first().click();
  await page.locator("[name=review]").last().selectOption("Verified");
  await click("Update review");
  await visible("Review updated");
  await page.locator("input[type=file]").setInputFiles(QA_VIDEO);
  await click("Run detection");
  await page.getByTestId("live-scan").waitFor();
  await page.getByText("5 frames analyzed.", { exact: false }).waitFor();
  await page.getByText(/Estimated tracks · [0-9]+/).waitFor();
  await mobile("video-mobile");
  await page.getByLabel("Inspect frame").selectOption("3");
  await visible("Annotated · frame 4");
  const timeline = page.getByLabel("Video timeline");
  assert.equal(await timeline.inputValue(), "3");
  await page.getByAltText("Original video frame").waitFor();
  await page.getByRole("button",{name:"Play", exact:true}).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Video timeline"]').value !== "3");
  await page.getByRole("button",{name:"Pause",exact:true}).click();
  await page.getByLabel("Inspect frame").selectOption("3");
  assert(
    await page
      .getByAltText("Annotated thermal scan")
      .evaluate((img) => img.naturalWidth > 0),
  );
  await click("Save to mission");
  await visible("Saved");
  await click("Rescue map");
  await page.locator(".leaflet-container").waitFor();
  await page.getByLabel("Disaster filter").selectOption("Avalanche");
  await page
    .getByText("No coordinates in this view.", { exact: false })
    .waitFor();
  await page.getByLabel("Disaster filter").selectOption("Flood");
  await page.locator(".leaflet-interactive").first().waitFor();
  await click("Missions");
  await page.locator("button.row").filter({ hasText: name }).first().click();
  await click("Edit mission");
  await page.locator("[name=priority]").selectOption("Critical");
  await click("Save mission");
  await visible("Mission saved");
  await click("Complete mission");
  await visible("Mission completed");
  await click("Rescue teams");
  await click("Edit");
  await fill("specialty", "QA ground search");
  await click("Save team");
  await visible("Team saved");
  await click("Command center");
  await visible("Total missions");
  await page.waitForTimeout(1200);
  await shot("dashboard");
  await click("Analytics & reports");
  await visible("Mission status");
  await mobile("analytics-mobile");
  for (const format of ["PDF", "CSV"]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: format, exact: true }).click();
    const bytes = readFileSync(await (await download).path());
    console.log(format, bytes.length);
    assert(bytes.includes(Buffer.from(name)));
  }
  await click("Settings");
  await fill("name", "QA operator");
  await click("Save preferences");
  await visible("Preferences updated");
  await visible("QA operator");
  await click("Sign out");
  await visible("Sign in");
  assert.deepEqual(errors, []);
  console.log("Browser passed");
} catch (e) {
  await shot("failure");
  console.log(
    (await page.locator("body").innerText())
      .slice(-550)
      .replaceAll(account.email, "QA"),
  );
  throw e;
} finally {
  await browser.close();
}
