# NewLife.Cube.Shadcn - NewLife.Cube용 React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6 스킨

![Nuget](https://img.shields.io/nuget/v/newlife.cube.shadcn?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.shadcn?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Shadcn?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [العربية](README.ar.md)
<!-- lang:end -->

Cube(NewLife.Cube) 3세대 Web API 프론트엔드용 **Shadcn 스킨**으로, 독립 NuGet 패키지와 저장소로 제공됩니다. **React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6** 기반이며 백엔드 필드 메타데이터로 목록과 폼을 렌더링하고 Cube 스킨 디자인 사양을 따릅니다.

## 주요 기능

- 즉시 사용: NuGet 패키지를 참조하고 `AddCube` + `UseCube`를 실행하면 내장 관리 콘솔이 준비됩니다. 실제 프론트엔드 파일이 필요 없습니다.
- 메타데이터 기반: 목록, 폼, 검색, 상세가 백엔드 `meta`에서 동적으로 렌더링되며 엔티티 추가 시 프론트엔드 작업이 필요 없습니다.
- 공유 npm 코어: `@newlifex/cube`의 API, 페이지 로직, 필드 매핑, 인증을 사용하며 프레임워크 비종속 코어를 모든 Cube 스킨이 공유합니다.
- 스킨 전환: Cube가 참조된 스킨 패키지를 자동 검색하며 `SpaSkin` 설정으로 전환합니다.

## 빠른 시작

`NewLife.Cube`와 `NewLife.Cube.Shadcn`을 참조한 뒤 호스트를 시작하세요:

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

## 로컬 개발

데모 백엔드와 Vite 개발 서버를 시작하세요:

```bash
# backend (SQLite, http://localhost:7124)
dotnet run --project CubeDemo/ShadcnCubeDemo.csproj

# frontend (http://localhost:5182)
cd NewLife.Cube.Shadcn/web
pnpm install
pnpm dev
```

### 로컬 경계 채널

.NET: `dotnet build 魔方Shadcn.slnx -p:UseLocalNewLifeSource=true`는 인접한 `../NewLife.Cube` 소스를 사용합니다. npm: `pnpm link:local` / `pnpm unlink:local`은 `../NewLife.Cube/packages/cube`와 배포판을 전환합니다.

## 빌드 및 테스트

프론트엔드를 빌드하고 검사를 실행한 뒤 NuGet을 패키징하세요:

```bash
cd NewLife.Cube.Shadcn/web
pnpm build
pnpm test:unit

dotnet build 魔方Shadcn.slnx -c Release
dotnet pack NewLife.Cube.Shadcn/NewLife.Cube.Shadcn.csproj -c Release -o out
```

## 릴리스

CI가 프론트엔드를 빌드하고 `wwwroot`를 DLL에 포함한 뒤 `NewLife.Cube.Shadcn`을 NuGet에 게시합니다.

## 관련 저장소

| 저장소 | 설명 |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Cube 코어, npm 패키지 `@newlifex/cube`, 스킨 디자인 사양. |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React 스킨(React 19 + Ant Design). |
| [NewLife.Cube.Shadcn](https://github.com/NewLifeX/NewLife.Cube.Shadcn) | Shadcn UI 스킨. |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean Admin 스킨. |

## License

MIT
