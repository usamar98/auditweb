import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const origin = "http://delivery.localhost";
const token = "a".repeat(43);
const proposalUrl = "https://sitetopitch.com/p/" + token;
const rotatedUrl = "https://sitetopitch.com/p/" + "b".repeat(43);
const legacyUrl = "https://sitetopitch.com/p/" + "c".repeat(43);
let html: string;

test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
      import { createRoot } from "react-dom/client";
      import { WorkspaceShell } from "./components/workspace/shell";
      import { ProposalEditor } from "./components/workspace/proposal";
      import "./app/workspace.css";
      const workspace = {id:"fixture", userId:"owner", email:"owner@example.test", name:"Agency", plan:"agency", onboarded:true};
      createRoot(document.getElementById("root")).render(<WorkspaceShell workspace={workspace}><ProposalEditor id="proposal-1" /></WorkspaceShell>);
    `,
    },
    bundle: true,
    minify: true,
    write: false,
    jsx: "automatic",
    outdir: "fixture",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "fixture-routing",
        setup(bundler) {
          bundler.onResolve(
            { filter: /^next\/(navigation|link|image)$/ },
            (args) => ({ path: args.path, namespace: "fixture" }),
          );
          bundler.onLoad(
            { filter: /.*/, namespace: "fixture" },
            ({ path }) => ({
              loader: "tsx",
              resolveDir: process.cwd(),
              contents: {
                "next/navigation":
                  "export const usePathname=()=>location.pathname, useRouter=()=>({push: url=>location.assign(url)});",
                "next/link":
                  "export default function Link(props){return <a {...props}/>}",
                "next/image":
                  "export default function Image(props){return <img {...props}/>}",
              }[path],
            }),
          );
        },
      },
    ],
  });
  const css = bundle.outputFiles.find((file) =>
    file.path.endsWith(".css"),
  )!.text;
  const js = bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text;
  html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}${css}</style><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
});

test("owners can restore and reuse a published link across each channel, then revoke it", async ({
  page,
}) => {
  let shareUrl: string | null = null;
  let published = true;
  let telegramStatus = "unlinked";
  const invites = "https://t.me/fixture_bot?start=example";
  const emailRequestIds: string[] = [];
  const telegramActions: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(origin + "/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (path === "/dashboard/proposals/proposal-1")
      return route.fulfill({ contentType: "text/html", body: html });
    if (path === "/api/workspace")
      return ok({
        workspace: { name: "Agency", plan: "agency" },
        credits: { allowance: 3, extra: 0 },
        prospects: [],
      });
    if (path === "/api/workspace/proposals/proposal-1")
      return ok({
        proposal: {
          id: "proposal-1",
          status: published ? "published" : "draft",
          title: "Design & development",
          currency: "USD",
        },
        sections: [],
        shareUrl,
      });
    const body = route.request().postDataJSON();
    if (path === "/api/workspace/restore-share") {
      expect(body).toEqual({ id: "proposal-1", token });
      shareUrl = proposalUrl;
      return ok({ url: shareUrl });
    }
    if (path === "/api/workspace/proposal-email") {
      expect(body).toMatchObject({
        proposalId: "proposal-1",
        shareToken: token,
        consent: true,
        email: "client@example.test",
      });
      emailRequestIds.push(body.requestId);
      if (emailRequestIds.length === 1)
        return route.fulfill({
          status: 503,
          json: { error: "Email service temporarily unavailable." },
        });
      return ok({
        status: "accepted",
        previouslyAccepted: emailRequestIds.length > 2,
      });
    }
    if (path === "/api/workspace/proposal-telegram") {
      expect(body).toMatchObject({
        proposalId: "proposal-1",
        shareToken: token,
      });
      telegramActions.push(body.action);
      if (body.action === "invite") {
        telegramStatus = "pending";
        return ok({ status: telegramStatus, inviteUrl: invites });
      }
      if (body.action === "send") telegramStatus = "accepted";
      return ok({
        status: telegramStatus,
        recipientName:
          telegramStatus === "linked" ? "Fixture client" : undefined,
      });
    }
    if (path === "/api/workspace/revoke") {
      shareUrl = null;
      published = false;
      return ok({});
    }
    if (path === "/api/workspace/proposal-update") return ok({});
    if (path === "/api/workspace/publish") {
      const recoverable = published;
      published = true;
      shareUrl = recoverable ? rotatedUrl : null;
      return ok({ url: shareUrl || legacyUrl, recoverable });
    }
    throw new Error("Unexpected request: " + path);
  });

  await page.goto(origin + "/dashboard/proposals/proposal-1");
  await page
    .getByRole("textbox", { name: "Existing proposal link" })
    .fill(proposalUrl);
  await page.getByRole("button", { name: "Use existing link" }).click();
  await expect(
    page.getByRole("group", { name: "Delivery channel" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Open shared proposal" }),
  ).toHaveAttribute("href", proposalUrl);
  await expect(page.getByRole("button", { name: "Export PDF" })).toBeVisible();
  const sendEmail = page.getByRole("button", { name: "Send email" });
  await page
    .getByRole("textbox", { name: "Recipient email" })
    .fill("client@example.test");
  await expect(sendEmail).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "This recipient requested" })
    .check();
  await sendEmail.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Email service temporarily unavailable.",
  );
  await sendEmail.click();
  await expect(
    page.getByText("Email accepted for delivery to client@example.test."),
  ).toBeVisible();
  expect(emailRequestIds).toHaveLength(2);
  expect(emailRequestIds[0]).toBeTruthy();
  expect(emailRequestIds[0]).toBe(emailRequestIds[1]);
  await expect(sendEmail).toBeDisabled();

  await page.reload();
  await page
    .getByRole("textbox", { name: "Recipient email" })
    .fill("client@example.test");
  await page
    .getByRole("checkbox", { name: "This recipient requested" })
    .check();
  await sendEmail.click();
  await expect(
    page.getByText(
      "This proposal was already accepted for delivery to client@example.test.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "WhatsApp", exact: true }).click();
  const wa = page.getByRole("link", { name: "Open WhatsApp" });
  await expect(wa).toHaveAttribute("href", /^https:\/\/wa.me\/\?text=/);
  await page
    .getByRole("textbox", { name: "Recipient phone" })
    .fill("+1 (202) 555-0123");
  await page
    .getByRole("textbox", { name: "Message" })
    .fill("Here’s your proposal & scope");
  const waUrl = new URL((await wa.getAttribute("href"))!);
  expect(waUrl.pathname).toBe("/12025550123");
  expect(waUrl.searchParams.get("text")).toBe(
    "Here’s your proposal & scope\n\n" + proposalUrl,
  );

  await page.getByRole("button", { name: "SMS", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Recipient phone" })
    .fill("+12025550123;ext=42");
  await expect(
    page.getByRole("button", { name: "Open SMS draft" }),
  ).toBeDisabled();
  await page
    .getByRole("textbox", { name: "Recipient phone" })
    .fill("+1 (202) 555-0123");
  await expect(
    page.getByRole("link", { name: "Open SMS draft" }),
  ).toHaveAttribute(
    "href",
    "sms:+12025550123?body=" +
      encodeURIComponent(
        "Here’s the proposal for your review: Design & development\n\n" +
          proposalUrl,
      ),
  );

  await page.getByRole("button", { name: "Telegram", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Share from my Telegram account" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create invitation" }).click();
  await expect(
    page.getByRole("textbox", { name: "Private invitation link" }),
  ).toHaveValue(invites);
  await expect(
    page.getByRole("button", { name: "Send via Telegram bot" }),
  ).toHaveCount(0);
  telegramStatus = "linked";
  await page.getByRole("button", { name: "Refresh connection" }).click();
  await expect(page.getByText("Fixture client")).toBeVisible();
  await page.getByRole("button", { name: "Send via Telegram bot" }).click();
  await expect(
    page.getByText("Telegram accepted the proposal message."),
  ).toBeVisible();
  expect(telegramActions).toEqual(["status", "invite", "status", "send"]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Generate new share link" }).click();
  await expect(
    page.getByRole("link", { name: "Open shared proposal" }),
  ).toHaveAttribute("href", rotatedUrl);
  await expect(
    page.getByRole("textbox", { name: "Recipient email" }),
  ).toHaveValue("");
  await page.getByRole("button", { name: "Revoke link" }).click();
  await expect(
    page.getByRole("group", { name: "Delivery channel" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByText("Publish the proposal to share it"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open shared proposal" }),
  ).toHaveCount(0);

  // The pre-upgrade database can publish, but only the current editor knows the URL.
  await page.getByRole("button", { name: "Publish and get link" }).click();
  await expect(
    page.getByRole("link", { name: "Open shared proposal" }),
  ).toHaveAttribute("href", legacyUrl);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Proposal changes saved.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open shared proposal" }),
  ).toHaveAttribute("href", legacyUrl);
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Existing proposal link" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
