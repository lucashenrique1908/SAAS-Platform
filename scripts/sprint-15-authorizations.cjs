// Static inventory of controller declarations. Does not connect to a server.
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const root = "apps/api/src";
const rows = [];
function decorators(node) {
  return (ts.getDecorators(node) || []).map((d) => d.expression.getText());
}
function values(list, name) {
  return list
    .filter((x) => x.startsWith(name + "("))
    .map((x) => x.slice(name.length + 1, -1).replaceAll(/['"\s]/g, ""))
    .join(",")
    .replace(/,$/, "");
}
for (const file of fs.readdirSync(root, { recursive: true }).sort()) {
  if (!file.endsWith(".ts") || file.endsWith(".spec.ts")) continue;
  const src = fs.readFileSync(path.join(root, file), "utf8");
  if (!src.includes("@Controller")) continue;
  const ast = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  for (const cls of ast.statements.filter(ts.isClassDeclaration)) {
    const shared = decorators(cls);
    if (!shared.some((x) => x.startsWith("Controller("))) continue;
    for (const method of cls.members.filter(ts.isMethodDeclaration)) {
      const own = decorators(method);
      for (const dec of own) {
        const verb = dec.match(
          /^(Get|Post|Patch|Put|Delete|Head|Options|All)\(/,
        )?.[1];
        if (!verb) continue;
        const route =
          "/" +
          [values(shared, "Controller"), values(own, verb)]
            .filter(Boolean)
            .join("/");
        const guards = values([...shared, ...own], "UseGuards");
        const roles =
          values(own, "RequireOrganizationRoles") ||
          values(shared, "RequireOrganizationRoles");
        const permissions =
          values(own, "RequireModulePermissions") ||
          values(shared, "RequireModulePermissions");
        const access = [...shared, ...own].includes("Public()")
          ? "public"
          : "session";
        const op = cls.name.text + "." + method.name.getText();
        const tenant = guards.includes("OrganizationAccessGuard");
        const admin = guards.includes("PlatformAdminGuard");
        const signed = own.includes("SignedWebhook()");
        const objectKeys = [...route.matchAll(/:(\w+)/g)]
          .map((m) => m[1])
          .filter((x) => x !== "slug");
        const policy = admin
          ? "platform_admin + MFA"
          : roles ||
            (/OrganizationsController\.(reactivate|removePermanently)/.test(op)
              ? "owner (service)"
              : tenant
                ? "membership + module rules"
                : guards.includes("EnrollmentGuard")
                  ? "owner/admin/enrolled"
                  : access === "session"
                    ? "account"
                    : signed
                      ? "signed callback"
                      : "public or capability");
        const scope = tenant
          ? "active organization by slug"
          : admin
            ? "platform"
            : op.startsWith("ExternalEvents")
              ? "credential project"
              : route.includes("client-portal")
                ? "portal project"
                : route.includes("public-booking")
                  ? "published organization/module"
                  : route.includes(":slug")
                    ? "membership checked in service"
                    : signed
                      ? "verified event + stored reference"
                      : access === "session"
                        ? "authenticated account"
                        : "public";
        const boundary = op.startsWith("DeveloperOperations")
          ? "work project/team"
          : op.startsWith("DeveloperRecruitment")
            ? "vacancy/applicant"
            : op.startsWith("Developer")
              ? "profile/user"
              : op.startsWith("Barber")
                ? "barber professional/client"
                : op.startsWith("Connect")
                  ? "order + connected account"
                  : op.startsWith("SupportAi")
                    ? "authorized profile or vacancy"
                    : op.startsWith("Support")
                      ? "ticket owner or platform"
                      : op.startsWith("ClientImport")
                        ? "import actor + workspace"
                        : op.startsWith("Finance")
                          ? "workspace ledger"
                          : scope;
        const input = method.parameters
          .filter((p) =>
            decorators(p).some((d) =>
              /^(Body|Param|Query|UploadedFile|Headers)\(/.test(d),
            ),
          )
          .map(
            (p) =>
              p.name.getText() +
              "=" +
              (p.type?.getText().replace(/\s+/g, " ") || "manual"),
          )
          .join("; ");
        const tests =
          access === "session"
            ? "registered controller operation: 401" +
              (tenant ? " + foreign membership 404" : "") +
              (admin ? " + non-admin denied" : "")
            : signed
              ? "signed webhook; verify provider-specific case"
              : "registered controller operation: public metadata only";
        const operation=cls.name.text+"."+method.name.getText();
        const proof={
          "ConnectController.movements":"restricts financial | order belongs to active workspace: A charge 500, B own workspace same order empty",
          "ConnectController.orders":"restricts financial | order belongs to active workspace: A sees fixture, B own workspace empty",
          "ConnectController.reconcile":"src/commerce/closure.spec.ts | recovery query binds organization and order before Stripe; foreign lookup makes zero requests",
          "ClientImportController.confirm":"checks scanner | own workspace and preview required; foreign preview 404, own 201, replay 404",
          "ClientImportController.undo":"checks scanner | foreign import 404, own 201 and export cleared",
          "ClientImportController.export":"checks scanner | Alice present in A only, absent from B and after undo",
          "SupportController.reply":"isolates support tickets | second account cannot reply to first account ticket",
          "PrivacyController.request":"restricts financial | closing foreign organization denied 403",
          "SupportAiController.contextGuide":"restricts financial + closure.spec.ts | user, workspace, source, purpose and recheck before saving",
          "DeveloperOperationsController.detail":"isolates freelance projects | other workspace 404, unassigned member 404, assigned member 200",
          "DeveloperOperationsController.finance":"isolates freelance projects | assigned read-only collaborator denied finance 403",
          "DeveloperOperationsController.addMember":"isolates freelance projects | non-member 404, workspace member assignment 200"
        }[operation];
        rows.push([
          verb.toUpperCase(),
          route,
          cls.name.text + "." + method.name.getText(),
          access,
          guards,
          roles,
          permissions,
          policy,
          scope,
          boundary + " | " + (objectKeys.join(";") || "collection or body"),
          input ||
            (signed
              ? "raw request + signature"
              : "no declared DTO; inspect request"),
          "global throttle " +
            (values([...shared, ...own], "Throttle") || "default") +
            "; SharedLimitsGuard by feature",
          file.replaceAll("\\", "/") +
            ":" +
            (ast.getLineAndCharacterOfPosition(method.getStart()).line + 1),
          "test/app.e2e-spec.ts | " + tests+(proof?" | "+proof:""),
          proof?"specific case recorded; other ownership changes require review":signed
            ? "replay / provider binding"
            : objectKeys.length
              ? "verify object predicate and revocation for " +
                objectKeys.join(";")
              : access === "public"
                ? "public disclosure / abuse"
                : "guard coverage does not prove service filtering",
        ]);
      }
    }
  }
}
const content =
  [
    "method,path,operation,access,guards,roles,permissions,profiles,scope,objectBoundary,input,abuse,implementation,testEvidence,residualRisk",
    ...rows.map((r) => r.map((x) => JSON.stringify(x)).join(",")),
  ].join("\n") + "\n";
const dest = "docs/SAAS_SPRINT_15_AUTHORIZATIONS.csv";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(dest, "utf8").replaceAll("\r\n", "\n") !== content)
    throw Error("Review authorization changes");
} else fs.writeFileSync(dest, content);
console.log(rows.length, "routes");
for (const [, route, operation, access, guards] of rows) {
  if (
    access === "public" ||
    (route.startsWith("/organizations/:") &&
      !guards.includes("OrganizationAccessGuard")) ||
    (route.startsWith("/super-admin") && !guards.includes("PlatformMfaGuard"))
  )
    console.log(access, operation, guards);
}
