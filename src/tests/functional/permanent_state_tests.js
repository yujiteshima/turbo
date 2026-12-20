import { expect, test } from "@playwright/test"
import { nextBeat, nextEventNamed, readEventLogs } from "../helpers/page"

test.beforeEach(async ({ page }) => {
  await page.goto("/src/tests/fixtures/permanent_state.html")
  await readEventLogs(page)
})

test("keeps an iframe in a permanent element loaded", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  await markIframe(page, "#permanent-iframe")
  await visitDestination(page)

  expect(await iframeMark(page, "#permanent-iframe"), "keeps the iframe's document").toEqual("kept")
})

test("keeps a custom element that can move connected", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  await visitDestination(page)

  expect(await readLog(page, "permanent-movable-element")).not.toContain("permanent-movable-element: disconnected")
  expect(await readLog(page, "permanent-movable-element")).toContain("permanent-movable-element: moved")
})

test("keeps a popover in a permanent element open", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  await page.locator("#permanent-popover").evaluate((popover) => popover.showPopover())
  await visitDestination(page)

  await expect(page.locator("#permanent-popover")).toBeVisible()
})

test("keeps a <turbo-stream-source> in a permanent element connected", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  await page.evaluate(() => (window.eventSourceLog.length = 0))
  await visitDestination(page)

  expect(await page.evaluate(() => window.eventSourceLog)).toEqual([])
})

test("keeps loading a permanent frame without requesting it again", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  const frameRequests = []
  let respondToFrame
  const frameResponse = new Promise((resolve) => (respondToFrame = resolve))
  await page.route("**/__turbo/delayed_response_body", async (route) => {
    frameRequests.push(route.request().url())
    await frameResponse
    await route.continue().catch(() => {})
  })
  await page.goto("/src/tests/fixtures/permanent_state.html")
  await expect.poll(() => frameRequests.length, "the frame starts loading").toEqual(1)

  await visitDestination(page)
  respondToFrame()
  await expect(page.locator("#frame h2")).toHaveText("Frame: Loaded")

  expect(frameRequests, "requests the loading frame once").toHaveLength(1)
})

test("keeps an iframe in a permanent element loaded when a frame navigates", async ({ page }) => {
  test.skip(!(await canMoveElements(page)), "This browser cannot move elements while keeping their state")

  await markIframe(page, "#permanent-iframe-in-frame")
  await page.click("#frame-link")
  await expect(page.locator("#frame-destination")).toBeVisible()
  await nextBeat()

  expect(await iframeMark(page, "#permanent-iframe-in-frame"), "keeps the iframe's document").toEqual("kept")
})

async function canMoveElements(page) {
  return page.evaluate(() => typeof Element.prototype.moveBefore == "function")
}

async function visitDestination(page) {
  await page.evaluate(() => (window.permanentStateLog.length = 0))
  await readEventLogs(page)
  await page.click("#destination-link")
  await expect(page.locator("h1")).toHaveText("Permanent state destination")
  await nextEventNamed(page, "turbo:load")
}

async function readLog(page, id) {
  const log = await page.evaluate(() => window.permanentStateLog)
  return log.filter((entry) => entry.startsWith(`${id}:`))
}

async function markIframe(page, selector) {
  await page.locator(selector).evaluate(async (iframe) => {
    if (iframe.contentDocument?.readyState != "complete" || iframe.contentWindow.location.href == "about:blank") {
      await new Promise((resolve) => iframe.addEventListener("load", resolve, { once: true }))
    }
    iframe.contentWindow.mark = "kept"
  })
}

function iframeMark(page, selector) {
  return page.locator(selector).evaluate((iframe) => iframe.contentWindow.mark ?? null)
}
