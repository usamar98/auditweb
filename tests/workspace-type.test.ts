import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { act } from "../lib/server/actions";
import type { Workspace } from "../lib/server/session";

test("onboarding and settings persist Solo and Agency without changing billing or legacy preferences", async (t) => {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://workspace.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret";
  t.after(() => {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  });
  const workspace: Workspace = {
    id: randomUUID(),
    userId: randomUUID(),
    name: "Studio",
    email: "owner@example.test",
    preferences: { cities: ["Austin"] },
    plan: "free",
    onboarded: false,
  };
  const updates: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: RequestInfo | URL, init: RequestInit) => {
      const target = new URL(String(url));
      assert.equal(init.method, "PATCH");
      if (target.pathname.endsWith("/agency_branding")) {
        assert.equal(
          target.searchParams.get("workspace_id"),
          "eq." + workspace.id,
        );
      } else {
        assert.equal(target.pathname, "/rest/v1/workspaces");
        assert.equal(target.searchParams.get("id"), "eq." + workspace.id);
        const patch = JSON.parse(String(init.body));
        assert.ok(
          Object.keys(patch).every((key) =>
            ["name", "preferences", "onboarded"].includes(key),
          ),
        );
        Object.assign(workspace, patch);
      }
      updates.push(target.pathname);
      return new Response(null, { status: 204 });
    },
  );
  await act(workspace, "onboarding", { name: "Studio", workspaceType: "solo" });
  assert.equal(workspace.onboarded, true);
  assert.deepEqual(workspace.preferences, {
    cities: ["Austin"],
    workspaceType: "solo",
  });
  await act(workspace, "settings", { name: "Studio", services: ["Design"] });
  assert.equal(workspace.preferences.workspaceType, "solo");
  await act(workspace, "settings", { name: "Studio", workspaceType: "agency" });
  assert.deepEqual(workspace.preferences, {
    cities: ["Austin"],
    services: ["Design"],
    workspaceType: "agency",
  });
  await assert.rejects(
    act(workspace, "settings", { name: "Studio", workspaceType: "invalid" }),
  );
  assert.deepEqual(updates, [
    "/rest/v1/workspaces",
    "/rest/v1/agency_branding",
    "/rest/v1/workspaces",
    "/rest/v1/workspaces",
  ]);
});
