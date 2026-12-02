# NewLife.Cube.Shadcn - React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6 skin for NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.shadcn?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.shadcn?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Shadcn?logo=github)

<!-- lang:start -->
🌐 [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

The **Shadcn skin** for the third-generation Web API front end of Cube (NewLife.Cube), delivered as a standalone NuGet package and repository. Built with **React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6**, it renders metadata-driven lists and forms and follows the Cube skin design specification.

## Highlights

- Out of the box: reference the NuGet package, run `AddCube` + `UseCube`, and the embedded admin console is ready; no physical front-end files are required.
- Metadata driven: lists, forms, search and detail pages are rendered from backend `meta`; adding an entity needs no front-end work.
- Shared npm core: uses `@newlifex/cube` for API, page logic, field mapping and auth; the framework-agnostic core is shared by all Cube skins.
- Skin switching: Cube auto-discovers referenced skin packages; switch with the `SpaSkin` setting.
- Feature parity with Cube.Vue / Cube.React: sign-in (captcha, MFA, tenant, OAuth), registration, password recovery, account activation, workbench, account center (profile/security), tree tables, column settings, import/export, developer actions, menu search, multi-tab navigation, theming and UI language.
- Two test layers: Vitest for utility modules, Playwright for sign-in, navigation, entity CRUD, config pages, permissions, account center and list enhancements.

## Documentation

- [Requirements (zh-CN)](Doc/需求文档.md)
- [Feature list (zh-CN)](Doc/功能清单.md)
- [Architecture (zh-CN)](Doc/架构设计.md)
- [Multi-language README guide (zh-CN)](Doc/README多语言规范.md)

## Quick Start

Reference `NewLife.Cube` and `NewLife.Cube.Shadcn`, then start the host:

```bash
dotnet add package NewLife.Cube
dotnet add package NewLife.Cube.Shadcn
```

```csharp
services.AddCube();

var app = builder.Build();
app.UseCube(app.Environment);
app.MapControllers();
app.Run();
```

## Local Development

Start the demo backend and the Vite dev server:

```bash
# backend (SQLite, http://localhost:7124)
dotnet run --project CubeDemo/ShadcnCubeDemo.csproj

# frontend (http://localhost:5182)
cd NewLife.Cube.Shadcn/web
pnpm install
pnpm dev
```

### Local boundary channel

.NET: `dotnet build 魔方Shadcn.slnx -p:UseLocalNewLifeSource=true` uses the sibling `../NewLife.Cube` source. npm: `pnpm link:local` / `pnpm unlink:local` switches to `../NewLife.Cube/packages/cube` and back.

## Build and Test

Build the web assets, run checks and pack the NuGet package:

```bash
cd NewLife.Cube.Shadcn/web
pnpm build
pnpm test:unit

dotnet build 魔方Shadcn.slnx -c Release
dotnet pack NewLife.Cube.Shadcn/NewLife.Cube.Shadcn.csproj -c Release -o out
```

### E2E tests

The Playwright suite in `E2ETest/` covers every menu page plus CRUD, config, permission and navigation flows against the demo site.

```bash
# demo site on http://localhost:7124 (SQLite)
dotnet run --project CubeDemo/ShadcnCubeDemo.csproj

cd E2ETest
pnpm install
pnpm exec playwright install chromium
pnpm test
```

Set `E2E_BASE_URL` (for example `http://localhost:7117`) to target another host/port, or `E2E_NO_WEBSERVER=1` when the site is already running. Admin credentials come from `ADMIN_USER` / `ADMIN_PASS` (default `admin` / `admin`).

## Release

CI builds the web assets, embeds `wwwroot` into the DLL, then packs and publishes `NewLife.Cube.Shadcn` to NuGet.

## Related repositories

| Repository | Description |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Cube core, shared npm package `@newlifex/cube` and skin design specification. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React skin (React 19 + Ant Design). |
| [NewLife.Cube.Shadcn](https://github.com/NewLifeX/NewLife.Cube.Shadcn) | Shadcn UI skin. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean Admin skin. |

## License

MIT
