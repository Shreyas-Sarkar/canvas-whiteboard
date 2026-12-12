import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Only Chrome loses DNS. Express still needs to reach the development services.
export async function launchWithBlockedNeon(urls) {
  const hosts = urls.map(url => new URL(url).hostname);
  const rules = hosts.map(host => 'MAP ' + host + ' ~NOTFOUND').join(', ');
  const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=' + rules] });
  try {
    for (const host of hosts) {
      const probe = await browser.newPage();
      await assert.rejects(probe.goto('https://' + host + '/'), /ERR_NAME_NOT_RESOLVED/);
      await probe.close();
    }
    console.log('PASS direct browser DNS blocked for', hosts.length, 'Neon service(s)');
    return browser;
  } catch (error) {
    await browser.close();
    throw error;
  }
}
