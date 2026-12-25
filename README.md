# Orange Writer

A screenplay editor for macOS, Windows, and Linux, based on [Better Fountain](https://github.com/piersdeseilligny/betterfountain) and on Monaco, the editor at the core of [Code – OSS](https://github.com/microsoft/vscode).

You write in [Fountain](https://fountain.io/), and your screenplay stays a plain text file (`.fountain` or `.spmd`). Better Fountain parses it, lays out the pages, and makes the PDF. Monaco is where you type.

![The Orange Writer window, with the scene list, the text, and the page preview side by side](docs/screenshot.png)

## Features

- **Margins as you write.** Live Margins places characters, dialogue, parentheticals, and transitions as they appear on the page, without adding spaces to the file.
- **Navigation.** The sidebar lists scenes, characters, and locations. For each character, it estimates screen time and speaking time.
- **Page preview.** The pages sit next to the text and follow every change.
- **PDF and HTML export.** Choose A4 or US Letter, with a header, footer, watermark, and scene numbers. The PDF can also highlight the lines of chosen characters, or what changed since a Git version.
- **Versions with Git and GitHub.** Commit, push, pull, and clone without leaving the app. Git must be installed.
- **Themes.** The default is [Orange Juice](theme/README.md). You can install other VS Code themes from Open VSX or from a `.vsix` file. The app reads only their colors and runs nothing from the package.
- **Nine languages.** The interface is available in English, Portuguese, Spanish, French, German, Japanese, Simplified Chinese, Korean, and Russian.

Orange Writer is still in development.

## Download

Get the latest version from [Releases](https://github.com/geueds/orange-writer/releases/latest).

| System | File |
| --- | --- |
| macOS on Apple silicon | `macos-arm64.zip` |
| Windows | `windows-x64.zip` or `windows-arm64.zip` |
| Ubuntu and Debian | `amd64.deb` or `arm64.deb` |
| Other Linux distributions | `linux-x64.tar.gz` or `linux-arm64.tar.gz` |

The packages are not signed by a registered developer, so your system will warn you the first time:

- **macOS:** try to open the app, then allow it in System Settings → Privacy & Security.
- **Windows:** in the SmartScreen warning, choose “More info” and then “Run anyway”.

On Ubuntu, use the `.deb`. It sets the permission Chromium needs to isolate its pages, and the app does not open without it.

## Build from source

You need Node 24 and Git. The first build also needs an internet connection, because it downloads Electron, part of the Code – OSS source, and Better Fountain.

```bash
npm ci
```

```bash
npm start
```

`npm start` builds and opens the app. To start with the sample screenplay, use `npm start -- --exemplo`. If you already have Orange Writer installed, close it first: both use the same data, and only one can be open at a time.

The tests run against the build:

```bash
npm run build && npm test
```

### Packages

| Command | Output in `release/` | Runs on |
| --- | --- | --- |
| `npm run package:mac` | `Orange Writer.app` | macOS |
| `npm run package:windows` | folder and `.zip` | any system |
| `npm run package:linux` | folder, `.tar.gz`, and `.deb` | any system |

For Windows and Linux, add `-- x64` or `-- arm64` to choose the architecture. The macOS package uses the architecture of your computer.

## How it works

Orange Writer is an Electron app. The build compiles Monaco from a fixed revision of the Code – OSS source and bundles a fixed version of Better Fountain. It adapts a few files from each, and stops with an error if one of them is not what it expects. The versions are in [`scripts/upstream.mjs`](scripts/upstream.mjs) and the changes in [`scripts/build.mjs`](scripts/build.mjs).

| Folder | Contents |
| --- | --- |
| `src/` | the app: windows, editor, preview, translations, fonts, and examples |
| `theme/` | the Orange Juice theme |
| `scripts/` | build, packages, site, and credits |
| `docs/` | the site, in every language of the app |
| `test/` | tests |
| `notices/` | third-party licenses that do not come with their packages |

`vscode/`, `vendor/`, `.build/`, `dist/`, and `release/` are generated and kept out of Git. GitHub Pages publishes the [site](https://geueds.github.io/orange-writer/) from `docs/`, on `main`. After changing a page, a style, or a script there, run `npm run site:pages`. `npm run site:cartao` redraws the image that appears when someone shares a link to the site.

## Credits and licenses

Orange Writer exists thanks to Better Fountain, by Piers Deseilligny, Code – OSS, by Microsoft, the Courier Prime fonts, and many other projects. The full list, with the text of each license, is in the app under About Orange Writer → Credits and licenses. [LICENCAS.md](LICENCAS.md) (in Portuguese) tracks what still needs review.

The original code in this repository is available under the [MIT License](LICENSE). The fonts in `src/fonts/`, Better Fountain, Code – OSS, Electron, and the other third-party components keep their own licenses.
