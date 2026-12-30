const notifier = require('node-notifier');
const { parseCpuPercent } = require('./metrics');
const { REBOOT_ALERT_DAYS } = require('../config');

const INODE_THRESHOLD = 90;
const DAY_MS = 86400000;

// Pure evaluation: which thresholds does this sample breach right now?
// Lifecycle (open/resolve with hysteresis) lives in alertEngine.js.
function evaluateBreaches(serverDisplayName, data, thresholds, { now = Date.now(), rebootDays = REBOOT_ALERT_DAYS } = {}) {
  if (!data || data.status === 'error') {
    return [{
      type: 'offline',
      severity: 'critical',
      message: `${serverDisplayName} is offline`,
      value: null,
      threshold: null,
    }];
  }

  const breaches = [];
  const parsed = data.metrics || {};

  const cpuPercent = parseCpuPercent(parsed.cpu);
  if (cpuPercent > thresholds.cpu) {
    breaches.push({
      type: 'cpu',
      severity: 'warning',
      message: `${serverDisplayName} CPU at ${cpuPercent.toFixed(1)}%`,
      value: cpuPercent,
      threshold: thresholds.cpu,
    });
  }

  const mem = parsed.memory || {};
  if (mem.total && mem.used) {
    const memPercent = (mem.used / mem.total) * 100;
    if (memPercent > thresholds.memory) {
      breaches.push({
        type: 'memory',
        severity: 'warning',
        message: `${serverDisplayName} Memory at ${memPercent.toFixed(1)}%`,
        value: memPercent,
        threshold: thresholds.memory,
      });
    }
  }

  const diskPercent = parseInt((parsed.disk?.percentUsed || '0').replace('%', ''));
  if (diskPercent > thresholds.disk) {
    breaches.push({
      type: 'disk',
      severity: 'critical',
      message: `${serverDisplayName} Disk at ${diskPercent}%`,
      value: diskPercent,
      threshold: thresholds.disk,
    });
  }

  // Inodes share the disk threshold semantics but not its per-server
  // override — running out of inodes is critical at 90% regardless
  const inodePercent = parseInt((parsed.inodes?.percentUsed || '0').replace('%', ''));
  if (inodePercent > INODE_THRESHOLD) {
    breaches.push({
      type: 'inodes',
      severity: 'critical',
      message: `${serverDisplayName} Inodes at ${inodePercent}%`,
      value: inodePercent,
      threshold: INODE_THRESHOLD,
    });
  }

  // Failed systemd units — a crashed service nobody restarted
  if (Array.isArray(parsed.failedUnits) && parsed.failedUnits.length > 0) {
    breaches.push({
      type: 'systemd',
      severity: 'warning',
      message: `${serverDisplayName}: ${parsed.failedUnits.length} failed systemd unit(s): ${parsed.failedUnits.slice(0, 5).join(', ')}`,
      value: parsed.failedUnits.length,
      threshold: null,
    });
  }

  // Pending reboot — installed kernel/libc patches are not in use until then
  if (rebootDays > 0 && parsed.rebootRequired && parsed.rebootRequiredSince) {
    const days = Math.floor((now - parsed.rebootRequiredSince) / DAY_MS);
    if (days >= rebootDays) {
      breaches.push({
        type: 'reboot',
        severity: 'warning',
        message: `${serverDisplayName}: reboot pending for ${days} day(s)`,
        value: days,
        threshold: rebootDays,
      });
    }
  }

  return breaches;
}

// Fires only on lifecycle transitions (opened/resolved), so no rate
// limiting is needed anymore
function sendNativeNotification(alert, event) {
  const resolved = event === 'resolved';
  notifier.notify({
    title: resolved
      ? 'Server Alert Resolved'
      : `Server Alert: ${alert.severity.toUpperCase()}`,
    message: resolved ? `Resolved: ${alert.message}` : alert.message,
    sound: resolved ? 'Ping' : (alert.severity === 'critical' ? 'Basso' : 'Ping'),
    timeout: 10
  });
}

// Generic desktop notification (non-alert events, e.g. AI analyses)
function sendCustomNotification(title, message, sound = 'Ping') {
  notifier.notify({ title, message, sound, timeout: 10 });
}

module.exports = { evaluateBreaches, sendNativeNotification, sendCustomNotification };
