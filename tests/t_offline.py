"""Offline build checks:
- The offline file makes no network requests at all (every request other than file:// is
  blocked and logged), online features stay off, and a race still plays to the results.
(Keyboard play unchanged from the previous release is t_keys.py.)"""
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
from common import Checks, browser, device, offline_file

async def main():
    url = 'file://' + offline_file()
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        ctx, page, logs = await device(br, url=url)
        info = await page.evaluate("() => ({ en: olEnabled(), picker: !$('online').hidden, status: $('olStatus').textContent, onlineRow: $('lbBtn').offsetParent === null ? 'none' : 'shown' })")
        ck('offline: online features off, no name picker', not info['en'] and not info['picker'], info)
        ck('offline: the menu says leaderboards are on the web version', 'web version' in info['status'], info)
        ck('offline: leaderboard buttons hidden', info['onlineRow'] == 'none', info)
        r = await page.evaluate("""() => { showMenu(); selectTrack(2); setMode('race'); setSpeed('mega'); startRace();
          for (let i = 0; i < 30 * 200 && state !== 'results'; i++) { if (state === 'race') player.ai = true; update(1/30); } return { state, online: $('rOnline').hidden, ch: !$('chBtn').hidden }; }""")
        ck('offline: a race plays to the results', r['state'] == 'results', r)
        await page.click('#chBtn'); await page.wait_for_timeout(500)
        txt = await page.input_value('#shText')
        ck('offline: Challenge a friend shares the time with the web address', 'dirtmxflight.github.io/dust-devil-mx/#ch=' in txt and '~-' not in txt[:0], txt)
        ck('offline: no network requests at all', not [l for l in logs if 'BLOCKED' in l], [l for l in logs if 'BLOCKED' in l][:5])
        ck('offline: no script errors', not [l for l in logs if 'PAGEERROR' in l], logs[:3])
        await ctx.close()
        await br.close()
    return ck.summary('offline')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
