'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const { resolveActiveSlicerBedProfile } = require('./orca-bed-profile.cjs');

try {
  const profile = resolveActiveSlicerBedProfile(workerData || {});
  parentPort?.postMessage({ ok: true, profile });
} catch (error) {
  parentPort?.postMessage({ ok: false, error: String(error?.message || error || 'Profile resolution failed.') });
}
