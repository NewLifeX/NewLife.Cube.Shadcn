# NewLife.Cube.Shadcn - React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6-Skin für NewLife.Cube

![Nuget](https://img.shields.io/nuget/v/newlife.cube.shadcn?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.shadcn?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Shadcn?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

Der **Shadcn-Skin** für das Web-API-Frontend der dritten Generation von Cube (NewLife.Cube), als eigenständiges NuGet-Paket und Repository. Basierend auf **React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6** rendert er metadatengesteuerte Listen und Formulare und folgt der Cube-Skin-Designspezifikation.

## Highlights

- Sofort einsatzbereit: NuGet-Paket referenzieren, `AddCube` + `UseCube` ausführen, fertig; keine physischen Frontend-Dateien nötig.
- Metadatengesteuert: Listen, Formulare, Suche und Details werden aus dem Backend-`meta` gerendert; neue Entitäten brauchen keine Frontend-Arbeit.
- Gemeinsamer npm-Kern: `@newlifex/cube` liefert API, Seitenlogik, Feldzuordnung und Authentifizierung; der Kern wird von allen Cube-Skins geteilt.
- Skin-Wechsel: Cube erkennt referenzierte Skin-Pakete automatisch; umschalten über die Einstellung `SpaSkin`.

## Schnellstart

`NewLife.Cube` und `NewLife.Cube.Shadcn` referenzieren und den Host starten:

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

## Lokale Entwicklung

Demo-Backend und Vite-Dev-Server starten:

```bash
# backend (SQLite, http://localhost:7124)
dotnet run --project CubeDemo/ShadcnCubeDemo.csproj

# frontend (http://localhost:5182)
cd NewLife.Cube.Shadcn/web
pnpm install
pnpm dev
```

### Lokaler Grenzkanal

.NET: `dotnet build 魔方Shadcn.slnx -p:UseLocalNewLifeSource=true` nutzt den benachbarten `../NewLife.Cube`-Quellcode. npm: `pnpm link:local` / `pnpm unlink:local` wechselt zu `../NewLife.Cube/packages/cube` und zurück.

## Build und Tests

Web-Assets bauen, Prüfungen ausführen und NuGet packen:

```bash
cd NewLife.Cube.Shadcn/web
pnpm build
pnpm test:unit

dotnet build 魔方Shadcn.slnx -c Release
dotnet pack NewLife.Cube.Shadcn/NewLife.Cube.Shadcn.csproj -c Release -o out
```

## Veröffentlichung

CI baut das Frontend, bettet `wwwroot` in die DLL ein und veröffentlicht `NewLife.Cube.Shadcn` auf NuGet.

## Verwandte Repositorys

| Repository | Beschreibung |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Cube-Kern, npm-Paket `@newlifex/cube` und Skin-Spezifikation. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React-Skin (React 19 + Ant Design). |
| [NewLife.Cube.Shadcn](https://github.com/NewLifeX/NewLife.Cube.Shadcn) | Arco-Design-Vue-Skin. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean-Admin-Skin. |

## License

MIT
