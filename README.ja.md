# NewLife.Cube.Shadcn - NewLife.Cube の React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6 スキン

![Nuget](https://img.shields.io/nuget/v/newlife.cube.shadcn?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.shadcn?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.Shadcn?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

Cube（NewLife.Cube）第3世代 WebAPI フロントエンドの **Shadcn スキン**です。独立した NuGet パッケージ兼リポジトリとして提供されます。**React 19 + Shadcn UI + Tailwind CSS 4 + Vite 6** を採用し、バックエンドのフィールドメタデータに駆動されてリストとフォームを描画します。魔方スキン設計仕様に準拠しています。

## ハイライト

- すぐに使える：NuGet パッケージを参照し、`AddCube` + `UseCube` を実行するだけで管理画面が利用できます。実ファイルは不要です。
- フィールドメタデータ駆動：リスト、フォーム、検索、詳細はバックエンドの `meta` から動的に描画され、エンティティ追加時のフロントエンド開発は不要です。
- 共有 npm コア：`@newlifex/cube` の API、ページロジック、フィールドマッピング、認証を利用し、フレームワーク非依存のコアを全スキンで共有します。
- スキン切り替え：Cube が参照されたスキンパッケージを自動検出し、`SpaSkin` 設定で切り替えます。

## クイックスタート

`NewLife.Cube` と `NewLife.Cube.Shadcn` を参照し、ホストを起動します：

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

## ローカル開発

デモバックエンドと Vite 開発サーバーを起動します：

```bash
# backend (SQLite, http://localhost:7124)
dotnet run --project CubeDemo/ShadcnCubeDemo.csproj

# frontend (http://localhost:5182)
cd NewLife.Cube.Shadcn/web
pnpm install
pnpm dev
```

### ローカル境界チャネル

.NET：`dotnet build 魔方Shadcn.slnx -p:UseLocalNewLifeSource=true` で隣接する `../NewLife.Cube` ソースを使用します。npm：`pnpm link:local` / `pnpm unlink:local` で `../NewLife.Cube/packages/cube` と公開版を切り替えます。

## ビルドとテスト

フロントエンドをビルドし、チェックを実行して NuGet をパッケージします：

```bash
cd NewLife.Cube.Shadcn/web
pnpm build
pnpm test:unit

dotnet build 魔方Shadcn.slnx -c Release
dotnet pack NewLife.Cube.Shadcn/NewLife.Cube.Shadcn.csproj -c Release -o out
```

## リリース

CI はフロントエンドをビルドし、`wwwroot` を DLL に埋め込んで `NewLife.Cube.Shadcn` を NuGet に公開します。

## 関連リポジトリ

| リポジトリ | 説明 |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | Cube コア、共有 npm パッケージ `@newlifex/cube`、スキン設計仕様。 |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React スキン（React 19 + Ant Design）。 |
| [NewLife.Cube.Shadcn](https://github.com/NewLifeX/NewLife.Cube.Shadcn) | Shadcn UI スキン。 |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean Admin スキン。 |

## License

MIT
