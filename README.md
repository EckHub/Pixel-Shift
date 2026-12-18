# Pixel Shift

**Your games. Your resolution. Your refresh rate.**

Pixel Shift is a free, open-source Windows 11 desktop application by **EckHub** for managing per-game display profiles and launching games from a single library.

![Platform](https://img.shields.io/badge/platform-Windows%2011-blue)
![Version](https://img.shields.io/badge/version-0.1.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)

## Features

- Per-game resolution and refresh rate profiles with multi-monitor support.
- Automatic selection of the highest available refresh rate, with manual overrides.
- Automatic desktop display restoration after a game exits.
- Display confirmation timeout and recovery safeguards.
- Game discovery and manual addition, with Steam, Riot, Epic and GOG launch support.
- Favorites, search, playtime tracking, custom artwork and themes.
- Built-in graphics settings guide covering 30 games, with competitive, balanced and quality profiles.
- English, Turkish, German, French and Spanish language support.
- Local operation without a required cloud service.

## Download

Visit the [Releases page](https://github.com/EckHub/Pixel-Shift/releases) for Windows installer availability.

Requirements: Windows 11 x64 and Microsoft Edge WebView2 Runtime. The initial installer is unsigned and may trigger a Windows SmartScreen warning.

## How it works

Add a game, select a monitor and configure its display profile. Launch the game through Pixel Shift to apply the selected Windows display mode. When the game exits, Pixel Shift restores the configured desktop profile.

Pixel Shift changes Windows display modes rather than editing in-game graphics settings. It does not force game windows onto a selected monitor. Available modes depend on your display and graphics driver. Graphics guide recommendations are not measured performance benchmarks.

## Development

Built with Tauri 2, Rust, Next.js, React and TypeScript.

Install Node.js, pnpm (see package.json for the pinned version), the Rust stable toolchain, Microsoft C++ Build Tools and WebView2 on Windows.

```powershell
git clone https://github.com/EckHub/Pixel-Shift.git
cd Pixel-Shift
pnpm install --frozen-lockfile
pnpm start
```

Type checking and production application build:

```powershell
pnpm typecheck
pnpm tauri build
```

## Feedback

Report bugs and suggest improvements through [GitHub Issues](https://github.com/EckHub/Pixel-Shift/issues). Include relevant Windows, display and graphics driver details, but avoid sharing personal information.

## License

Pixel Shift is licensed under the [MIT License](LICENSE). Third-party dependencies and assets remain subject to their respective licenses. Game names and trademarks belong to their respective owners.

Developed by **EckHub**.
