# Network Speed

**Live upload/download rate for the Omarchy bar.**

Shows current download and upload throughput in the top bar. Click either reading to open a popup where you can pick which interface to measure (a specific NIC, or all interfaces combined), a unit system (bytes, bits or KiB-style binary), a fixed display scale and refresh interval, the icon and shared speed-tier colors, a minimum-speed threshold, and a fixed column width so the bar doesn't reflow as the numbers change.

![Network Speed popup](preview.png)

## Installation

```bash
omarchy plugin add https://github.com/csawy3r/omarchy-network-speed.git --enable
```

### Install from a local checkout

Copy the repository into the user plugin directory:

```bash
mkdir -p ~/.config/omarchy/plugins
cp -r omarchy-network-speed ~/.config/omarchy/plugins/network-speed
```

Then enable it:

```bash
omarchy plugin enable network-speed
```

If the bar does not update automatically, restart the shell:

```bash
omarchy restart shell
```

## Features

| Feature | Description |
| :--- | :--- |
| **Interface picker** | Auto (default route), all interfaces combined, or any specific NIC. |
| **Icon picker** | Independent icon choices for the download and upload arrows. |
| **Speed-tier colors** | One shared palette (base, kilo, mega, giga) colors the arrow, number, and unit by how fast the current rate is. Swatch choices are read live from your active Omarchy theme's `colors.toml` and update automatically when you switch themes. |
| **Idle threshold** | Below a configurable rate (number + magnitude, e.g. 1 MB/s), show `- B/s` instead of a noisy near-zero number. Set with the up/down arrows (no typing). |
| **Fixed column width** | Optional constant width so neighboring bar widgets don't shift as digit count changes. Set with the up/down arrows (no typing). |
| **Unit system** | Bytes (kB/MB/GB, ×1000), bits (kb/Mb/Gb, ×1000) or binary bytes (KiB/MiB/GiB, ×1024). One setting drives the readings, the speed-tier colors, and the minimum threshold. |
| **Fixed scale** | Keep every reading at the base, kilo, mega or giga magnitude instead of auto-scaling, so the number is comparable at a glance. |
| **Refresh interval** | Pick how often the rate is sampled: 0.5, 1, 1.5, 2 or 3 seconds. |
| **Alert color** | Separate download and upload limits (number + magnitude in the active unit system, e.g. 250 MB/s down, 10 MB/s up). At or above the limit that reading switches to the alert color, overriding the speed-band color. |
| **Top apps** | Popup lists up to 5 of your own processes by current network activity (via `ss -tanpi`), each with live download/upload rate. Unprivileged — only sees sockets owned by the current user. |

## Settings

All settings are stored inline in the widget's `~/.config/omarchy/shell.json` layout entry and are editable directly from the popup — no config file editing required.

| Key | Description | Default |
| :--- | :--- | :--- |
| `selectedInterface` | `"auto"`, `"all"`, or a specific interface name | `"auto"` |
| `downloadIcon` / `uploadIcon` | Arrow glyph for each direction | `"↓"` / `"↑"` |
| `byteColor` / `kiloColor` / `megaColor` / `gigaColor` | Hex color per speed tier (base, kilo, mega, giga magnitude in the active unit system) | unset (bar foreground) |
| `minThreshold` / `minThresholdScale` | Idle threshold as number + magnitude (`"base"`, `"kilo"`, `"mega"`, `"giga"`) in the active unit system; readings below it show `- B/s` | `0` / `"base"` (disabled) |
| `downloadAlertValue` / `downloadAlertScale` | Download alert limit as number + magnitude (`"kilo"`, `"mega"`, `"giga"`); `0` disables | `0` / `"mega"` |
| `uploadAlertValue` / `uploadAlertScale` | Upload alert limit, same shape | `0` / `"mega"` |
| `alertColor` | Hex color used while a reading is at or above its alert limit | unset (off) |
| `speedWidth` | Fixed pixel width per reading; `0` = auto-fit | `0` |
| `unitSystem` | `"bytes"`, `"bits"` or `"binary"` | `"bytes"` |
| `unitScale` | `"auto"`, `"base"`, `"kilo"`, `"mega"` or `"giga"` — fixed display magnitude | `"auto"` |
| `pollIntervalMs` | Poll interval in milliseconds (popup offers 500–3000) | `2000` |

## License

MIT — see [LICENSE](LICENSE).
