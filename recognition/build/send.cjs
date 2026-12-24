// Shared checks for the e-mail step after an export (createSend in consent.js).
const assert = require("node:assert/strict");

const address = "s.celles+inkcommons@gmail.com";

// The step offers the mailto link: right address, subject and body.
async function checkMailto(page, { kind, file, count, uses, credit }) {
  await page.locator("#send-mail").waitFor();
  assert(await page.isHidden("#send-personal"));
  assert.equal(await page.innerText("#send-address"), address);
  assert.equal(await page.getAttribute("#send-address", "href"), "mailto:" + address);
  const date = await page.evaluate(() => {
    const d = new Date(), pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const href = await page.getAttribute("#send-mail", "href");
  const [target, query] = href.split("?");
  assert.equal(target, "mailto:" + address);
  const params = Object.fromEntries(query.split("&").map(p => p.split("=")).map(([k, v]) => [k, decodeURIComponent(v)]));
  assert.deepEqual(Object.keys(params), ["subject", "body"]);
  assert.equal(params.subject, `[InkCommons] Contribution – ${kind} – ${date}`);
  const lines = params.body.split("\n");
  const english = await page.evaluate(() => document.documentElement.lang === "en");
  if (english) {
    assert.equal(lines[2], `Here is my InkCommons contribution: ${file}, ${count} samples.`);
    assert.match(params.body, /Reminder: attach the ZIP you downloaded\./);
    assert(lines.includes("Licence: CC BY 4.0, any use including commercial, with credit"));
    assert(lines.includes("Uses: " + uses));
    assert(lines.includes("Credit: " + credit));
    assert(lines.includes("Notice: version 1.2"));
    assert(lines.includes("I am at least 18, legally an adult where I live, and this is my own handwriting."));
    assert.match(params.body, /withdraw by replying to this address/);
    for (const text of ["the InkCommons maintainer", "under the CC BY 4.0 licence", "never published",
      "reply to the same address", "Gmail", "at least 18"]) {
      assert.match(await page.innerText("#send"), new RegExp(text));
    }
  }
  return params;
}

// Without a use or the licence, the step only says the ZIP is personal.
async function checkPersonal(page) {
  await page.locator("#send-personal").waitFor();
  assert(await page.isHidden("#send-mail"));
  assert(await page.isHidden("#send-address"));
  assert.match(await page.innerText("#send"), /This ZIP is a personal export: keep it\./);
}

// The old "not open yet" banner is gone; the consent block explains how to send.
async function checkNoBanner(page) {
  const text = await page.innerText("body");
  assert.doesNotMatch(text, /not open yet|don’t send it to anyone|pas encore ouverte|ne l’envoyez à personne/);
}

module.exports = { address, checkMailto, checkPersonal, checkNoBanner };
