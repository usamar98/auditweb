import { expect, test } from "@playwright/test";

test("the Google map frame can load in the homepage and report an unavailable provider", async ({
  page,
}) => {
  await page.route(
    /^https:\/\/maps\.googleapis\.com\/maps\/api\/js\?/,
    (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "window.gm_authFailure()",
      }),
  );
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  const frameResponse = await page.request.get("/maps/google");
  expect(frameResponse.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(frameResponse.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'self'",
  );

  // Exercise the frame's real script loader without billing or a live browser key.
  await page.evaluate(() => {
    const source = "pitchaudit-google-map";
    const frame = document.createElement("iframe");
    frame.src = "/maps/google";
    frame.title = "Map provider test";
    window.addEventListener("message", function receive(event) {
      if (
        event.source !== frame.contentWindow ||
        event.origin !== location.origin ||
        event.data?.source !== source
      )
        return;
      frame.dataset.providerStatus = event.data.type;
      window.removeEventListener("message", receive);
    });
    frame.onload = () =>
      frame.contentWindow?.postMessage(
        {
          source,
          type: "initialize",
          key: "browser-test-fixture",
          locations: [{ name: "Sample business", lat: 30.27, lng: -97.74 }],
          index: 0,
        },
        location.origin,
      );
    document.body.append(frame);
  });
  await expect(
    page.locator('iframe[title="Map provider test"]'),
  ).toHaveAttribute("data-provider-status", "unavailable");
});
