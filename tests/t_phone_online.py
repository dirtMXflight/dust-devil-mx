"""Phones, web version: the first-launch name picker fits. The Claim button is on screen without
scrolling at every size (including iPhone in the Claude app, 852x260), and nothing runs off the side."""
import asyncio, json, sys
from playwright.async_api import async_playwright
from common import Checks, browser, device, IPHONE_UA, SITE
from t_phone import SIZES

async def main():
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        for name, w, h in SIZES:
            ctx, page, logs = await device(br, w=w, h=h, mobile=True, ua=IPHONE_UA)
            r = await page.evaluate("""() => { const b = $('olClaim').getBoundingClientRect(), c = $('online').querySelector('.card').getBoundingClientRect();
              return { picker: !$('online').hidden, claim: [Math.round(b.top), Math.round(b.bottom)], card: [Math.round(c.left), Math.round(c.right)], H: innerHeight, W: innerWidth,
                hscroll: document.documentElement.scrollWidth > innerWidth + 1 }; }""")
            await page.screenshot(path=f'/tmp/pick_{name}.png')
            ok = r['picker'] and r['claim'][0] >= 0 and r['claim'][1] <= r['H'] and r['card'][0] >= 0 and r['card'][1] <= r['W'] and not r['hscroll']
            ck(f'{name} {w}x{h}: name picker fits, Claim on screen', ok, json.dumps(r))
            await ctx.close()
        await br.close()
    return ck.summary('phone online')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
