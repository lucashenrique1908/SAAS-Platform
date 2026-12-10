import { afterEach, describe, expect, it, vi } from "vitest";
import {
  authRequest,
  commercialRestrictionEvent,
  getActionTokenFromHash,
  organizationRequest,
} from "./auth-api";

describe("authRequest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses the same-origin BFF, adds CSRF protection and never exposes a token", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ message: "ok" }), { status: 200 }),
      );

    await expect(
      authRequest("login", {
        method: "POST",
        body: JSON.stringify({
          email: "user@example.test",
          password: "a password",
        }),
      }),
    ).resolves.toEqual({ message: "ok" });

    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/auth/login");
    expect(options?.credentials).toBe("same-origin");
    expect(new Headers(options?.headers).get("X-CSRF-Protection")).toBe("1");
    expect(JSON.stringify(options)).not.toContain("sessionToken");
  });

  it("reports safe API errors to the form", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Invalid email or password." }), {
        status: 401,
      }),
    );

    await expect(authRequest("login")).rejects.toMatchObject({
      message: "Invalid email or password.",
      status: 401,
    });
  });
});

describe("workspace commercial restrictions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports quota details and plan benefits without suggesting an upgrade for forbidden actions", async () => {
    const browser = new EventTarget();
    const listener = vi.fn();
    browser.addEventListener(commercialRestrictionEvent, listener);
    vi.stubGlobal("window", browser);
    const quota = {
      code: "PLAN_LIMIT_REACHED",
      resource: "professionals",
      usage: 2,
      limit: 1,
      message: "Plan limit reached for professionals.",
      plan: "free",
    };
    const benefit = {
      code: "PLAN_BENEFIT_REQUIRED",
      feature: "reporting",
      message: "The workspace plan does not include this feature.",
      plan: "free",
    };
    const reply = (data: object, status: number) =>
      new Response(JSON.stringify(data), { status });
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(reply(quota, 409))
      .mockResolvedValueOnce(reply(benefit, 403))
      .mockResolvedValueOnce(reply({ message: "Owner role required." }, 403));
    await expect(
      organizationRequest("test/barber/professionals"),
    ).rejects.toMatchObject({ status: 409 });
    await expect(organizationRequest("test/reports")).rejects.toMatchObject({
      status: 403,
    });
    await expect(organizationRequest("test/members")).rejects.toMatchObject({
      status: 403,
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(
      listener.mock.calls.map(
        ([event]) => (event as CustomEvent<unknown>).detail,
      ),
    ).toEqual([quota, benefit]);
  });
});

describe("getActionTokenFromHash", () => {
  it("reads one-time action tokens from the URL fragment", () => {
    expect(getActionTokenFromHash("#token=verification-value")).toBe(
      "verification-value",
    );
    expect(getActionTokenFromHash("")).toBeNull();
  });
});
