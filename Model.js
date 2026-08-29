// Shell one-liner run every poll: prints the default-route interface, then
// byte counters for every non-loopback interface. No `${}` is used anywhere
// in here so it's safe to embed as a QML template literal (which would try
// to interpolate `${...}` itself).
function pollScript() {
  return "auto=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if ($i==\"dev\"){print $(i+1); exit}}')\n"
    + "echo \"AUTO $auto\"\n"
    + "for d in /sys/class/net/*; do\n"
    + "  i=$(basename \"$d\")\n"
    + "  [ \"$i\" = lo ] && continue\n"
    + "  rx=$(cat \"$d/statistics/rx_bytes\" 2>/dev/null || echo 0)\n"
    + "  tx=$(cat \"$d/statistics/tx_bytes\" 2>/dev/null || echo 0)\n"
    + "  echo \"IFACE $i $rx $tx\"\n"
    + "done\n"
}

// Parses the small, stable subset of theme/colors.toml keys every Omarchy
// theme defines (accent, muted, foreground, red, yellow, orange, green,
// cyan, blue, magenta) into a flat dict. Same regex shape as the shell's
// own Color.qml loader, so it stays correct if a theme quotes values or
// adds trailing comments.
function parseThemeColors(raw) {
  var keys = ["accent", "muted", "foreground", "red", "yellow", "orange", "green", "cyan", "blue", "magenta"]
  var out = {}
  var lines = String(raw || "").split("\n")
  for (var i = 0; i < lines.length; i++) {
    var match = lines[i].match(/^\s*([A-Za-z0-9_-]+)\s*=\s*["']?(#[0-9A-Fa-f]{6})/)
    if (!match) continue
    if (keys.indexOf(match[1]) !== -1) out[match[1]] = match[2]
  }
  return out
}

// Builds the speed-tier swatch palette from the live theme, falling back to
// the old fixed One Dark values for any key an unusual theme omits.
function themePalette(theme) {
  var t = theme || {}
  return [
    "",
    t.red || "#e06c75",
    t.yellow || "#e5c07b",
    t.green || "#98c379",
    t.cyan || "#56b6c2",
    t.blue || t.accent || "#61afef",
    t.magenta || "#c678dd",
    t.muted || "#abb2bf",
    t.foreground || "#ffffff"
  ]
}

// raw -> { auto: "eth0", ifaces: { eth0: {rx,tx}, ... }, list: [names...] }
function parseSample(raw) {
  var lines = String(raw || "").split("\n")
  var auto = ""
  var ifaces = {}
  var list = []

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim()
    if (!line) continue
    var parts = line.split(/\s+/)
    if (parts[0] === "AUTO") {
      auto = parts[1] || ""
    } else if (parts[0] === "IFACE" && parts[1]) {
      var name = parts[1]
      ifaces[name] = { rx: parseFloat(parts[2] || "0"), tx: parseFloat(parts[3] || "0") }
      list.push(name)
    }
  }

  list.sort()
  return { auto: auto, ifaces: ifaces, list: list }
}

// Resolves the configured selection ("auto" | "all" | <iface name>) against
// a parsed sample to a single { rx, tx, label } reading.
function resolveActive(sample, selected) {
  var s = sample || { auto: "", ifaces: {}, list: [] }

  if (selected === "all") {
    var rx = 0, tx = 0
    for (var k in s.ifaces) { rx += s.ifaces[k].rx; tx += s.ifaces[k].tx }
    return { rx: rx, tx: tx, label: "All interfaces" }
  }

  if (!selected || selected === "auto") {
    var name = s.auto
    var entry = name && s.ifaces[name] ? s.ifaces[name] : { rx: 0, tx: 0 }
    return { rx: entry.rx, tx: entry.tx, label: name || "No connection" }
  }

  var found = s.ifaces[selected]
  if (found) return { rx: found.rx, tx: found.tx, label: selected }
  return { rx: 0, tx: 0, label: selected + " (not found)" }
}

// Same delta-over-time algorithm as the built-in network panel's
// throughputState, keyed by an opaque string instead of a bare iface name so
// switching between auto/all/<iface> also resets the rate to 0.
function throughputState(previous, next, now) {
  var prev = previous || {}
  var key = next.key || ""
  var rx = Number(next.rx || 0)
  var tx = Number(next.tx || 0)
  var previousTime = Number(prev.prevTime || 0)

  if (key !== (prev.prevKey || "") || previousTime === 0) {
    return { prevKey: key, prevRx: rx, prevTx: tx, prevTime: now, downloadRate: 0, uploadRate: 0 }
  }

  var dt = now - previousTime
  var downloadRate = Number(prev.downloadRate || 0)
  var uploadRate = Number(prev.uploadRate || 0)
  if (dt > 0) {
    downloadRate = Math.max(0, (rx - Number(prev.prevRx || 0)) / dt)
    uploadRate = Math.max(0, (tx - Number(prev.prevTx || 0)) / dt)
  }

  return { prevKey: key, prevRx: rx, prevTx: tx, prevTime: now, downloadRate: downloadRate, uploadRate: uploadRate }
}

// Parses `ss -H -tanpi` output into per-process rx/tx byte totals, then
// diffs against the previous sample to get a rate. Unprivileged: `ss -p`
// only resolves process info for sockets the current user owns, so this
// only ever shows the current user's own apps.
function parseNetworkProcesses(raw, previous, now) {
  var lines = String(raw || "").split("\n")
  var pending = null
  var txTotals = {}
  var rxTotals = {}
  var names = {}

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i]
    var userMatch = line.match(/users:\(\("([^"]+)",pid=(\d+)/)
    if (userMatch) {
      pending = { pid: userMatch[2], name: userMatch[1] }
      names[pending.pid] = pending.name
    }
    if (line.indexOf("bytes_") < 0) continue
    var ackedMatch = line.match(/bytes_acked:(\d+)/)
    var sentMatch = line.match(/bytes_sent:(\d+)/)
    var receivedMatch = line.match(/bytes_received:(\d+)/)
    if (!ackedMatch && !sentMatch && !receivedMatch) continue
    var pid = pending ? pending.pid : null
    if (!pid) continue
    var txBytes = ackedMatch ? Number(ackedMatch[1]) : (sentMatch ? Number(sentMatch[1]) : 0)
    var rxBytes = receivedMatch ? Number(receivedMatch[1]) : 0
    txTotals[pid] = (txTotals[pid] || 0) + txBytes
    rxTotals[pid] = (rxTotals[pid] || 0) + rxBytes
    pending = null
  }

  var prev = previous || {}
  var list = []
  var nextPrev = {}

  for (var pidKey in names) {
    var tx = txTotals[pidKey] || 0
    var rx = rxTotals[pidKey] || 0
    var prevEntry = prev[pidKey]
    var rxRate = 0
    var txRate = 0
    if (prevEntry) {
      var seconds = Math.max(0.5, (now - prevEntry.at) / 1000)
      rxRate = Math.max(0, (rx - prevEntry.rx) / seconds)
      txRate = Math.max(0, (tx - prevEntry.tx) / seconds)
    }
    nextPrev[pidKey] = { rx: rx, tx: tx, at: now }
    if (!prevEntry && rx + tx <= 0) continue
    list.push({ pid: pidKey, name: names[pidKey], rxRate: rxRate, txRate: txRate })
  }

  list.sort(function(a, b) { return (b.rxRate + b.txRate) - (a.rxRate + a.txRate) })

  return { list: list, previous: nextPrev }
}

// Unit systems. `mult` converts bytes to the system's base unit, `base` is
// the step between magnitudes, `labels` are the magnitude names.
var UNIT_SYSTEMS = {
  bytes:  { base: 1000, mult: 1, labels: ["B", "kB", "MB", "GB"] },
  bits:   { base: 1000, mult: 8, labels: ["b", "kb", "Mb", "Gb"] },
  binary: { base: 1024, mult: 1, labels: ["B", "KiB", "MiB", "GiB"] }
}
var SCALES = ["base", "kilo", "mega", "giga"]
var SCALE_DECIMALS = [0, 1, 1, 2]
// Older builds stored the display unit as "B" | "KB" | "MB" | "GB".
var LEGACY_SCALES = { B: "base", KB: "kilo", MB: "mega", GB: "giga" }

function isUnitSystem(name) {
  return Object.prototype.hasOwnProperty.call(UNIT_SYSTEMS, String(name || ""))
}

function normalizeSystem(name) {
  return isUnitSystem(name) ? String(name) : "bytes"
}

function normalizeScale(scale) {
  var s = String(scale || "auto")
  if (LEGACY_SCALES[s]) return LEGACY_SCALES[s]
  return SCALES.indexOf(s) !== -1 ? s : "auto"
}

function isFixedScale(scale) {
  return SCALES.indexOf(normalizeScale(scale)) !== -1
}

function systemSpec(system) {
  return UNIT_SYSTEMS[normalizeSystem(system)]
}

// Bytes/sec -> value in the system's base unit (bits or bytes).
function toSystemUnits(bytes, system) {
  var n = Number(bytes)
  if (!isFinite(n) || n < 0) n = 0
  return n * systemSpec(system).mult
}

// Magnitude index (0 = base, 1 = kilo, 2 = mega, 3 = giga) that auto-scaling
// would pick for a reading. Tier colours use the same boundaries.
function magnitudeIndex(bytes, system) {
  var spec = systemSpec(system)
  var v = toSystemUnits(bytes, system)
  var i = 0
  while (i < SCALES.length - 1 && v >= Math.pow(spec.base, i + 1)) i++
  return i
}

function unitLabel(system, scale) {
  var idx = SCALES.indexOf(normalizeScale(scale))
  return systemSpec(system).labels[idx < 0 ? 0 : idx]
}

function formatIn(bytes, system, scale) {
  var spec = systemSpec(system)
  var idx = isFixedScale(scale) ? SCALES.indexOf(normalizeScale(scale)) : magnitudeIndex(bytes, system)
  var v = toSystemUnits(bytes, system) / Math.pow(spec.base, idx)
  return v.toFixed(SCALE_DECIMALS[idx]) + " " + spec.labels[idx]
}

function formatRate(bytesPerSec, system, scale) {
  return formatIn(bytesPerSec, system, scale) + "/s"
}

// Widest plausible reading for the bar's fixed column width. A fixed base
// unit can reach 8+ digits; auto never exceeds three integer digits.
function widestReading(system, scale) {
  var spec = systemSpec(system)
  var sc = normalizeScale(scale)
  if (sc === "base") return "99999999 " + spec.labels[0] + "/s"
  if (sc === "kilo") return "999999.9 " + spec.labels[1] + "/s"
  if (sc === "mega") return "99999.9 " + spec.labels[2] + "/s"
  return "999.99 " + spec.labels[3] + "/s"
}

// Number + magnitude in the active system ("10 MB/s") -> bytes/sec. 0 disables.
function thresholdBytes(value, scale, system) {
  var v = Number(value)
  if (!isFinite(v) || v <= 0) return 0
  var spec = systemSpec(system)
  var idx = SCALES.indexOf(normalizeScale(scale))
  if (idx < 0) idx = 0
  return v * Math.pow(spec.base, idx) / spec.mult
}
