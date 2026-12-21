"""Dust Devil MX v9 red team against mockfb.js (the JavaScript mirror of the combined rules):
a hacked client writing straight to the database, aimed at Dust Devil's new paths (dd_ times,
chd/ challenges, config/ddmx) and every shared path (pilots, keys, pairs, links, priv, members,
boards). Every hacked write must be refused; only the legit claim, join, post and challenge are
allowed. Then booby-trapped challenge links, and tips on a touch screen."""
import asyncio, json, sys
from playwright.async_api import async_playwright
from common import Checks, browser, device, bad_logs, mock_reset, SITE

FAM = 'Dust Test Family 2026'
ALLOWED = {'claim', 'join', 'timeAfterJoin', 'fasterTime', 'challengeOk', 'joinFam', 'famTime'}
HACKS = r"""async (FAM) => {
  const out = {}; const fam = boardIdOf(FAM), E = 'everyone';
  const S = await signUpAnon(), T = await signUpAnon(), d = today();
  const tryC = async (s, w) => { try { await fsCommit(s, w); return 'ALLOWED'; } catch (e) { return 'denied ' + e.status; } };
  const tryR = async (fn) => { try { const r = await fn(); return r === null ? 'denied (hidden)' : 'ALLOWED'; } catch (e) { return 'denied ' + e.status; } };
  const claimW = (s, nm, gid, h) => { const pid = pilotId(nm); return [wCreate(P.pilot(pid), { name: nm, gid, n: 1, lu: s.uid, created: d, seen: d }), wCreate(P.link(pid, s.uid), { k: h, g: gid, d, dv: 'computer' }), wCreate(P.key(h), { p: pid, g: gid }), wSet(P.priv(pid), { h })]; };
  const nm = 'Rusty Pickle ' + (10 + randInt(80)), pid = pilotId(nm), gid = randId(16), h = keyHashOf(genCode());
  out.claim = await tryC(S, claimW(S, nm, gid, h));
  const C = (trk, sp, ctl) => ddTimesColl(trk, sp, ctl), K = C('pine', 'regular', 'keys');
  const time = (extra) => Object.assign({ n: nm, g: gid, t: 120000, pl: 'bike', d, v: 9 }, extra || {});
  // ---- names a hacked client might try (shared pilots) ----
  for (const [k, bad] of [['rudeName', 'Poop Head'], ['realName', 'Zach Pieper'], ['htmlName', 'Golden <b>Falcon</b>'], ['longNum', 'Golden Falcon 100'], ['lowercase', 'golden falcon'], ['dupWord', 'Golden Falcon Falcon']]) {
    out[k] = await tryC(T, claimW(T, bad, randId(16), keyHashOf(genCode())));
  }
  // ---- Dust Devil times on the public board ----
  out.timeNotMember = await tryC(S, [wCreate(P.time(E, K, pid), time())]);
  out.join = await tryC(S, [wSet(P.member(E, pid), { n: nm, g: gid, d })]);
  out.timeAfterJoin = await tryC(S, [wCreate(P.time(E, K, pid), time())]);
  out.fasterTime = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 110000 }))]);
  out.slowerTime = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 130000 }))]);
  out.extraField = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 90000, admin: true }))]);
  out.skyShapedTime = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 90000, pen: 0 }))]);
  out.missingVehicle = await tryC(S, [wSet(P.time(E, K, pid), (() => { const x = time({ t: 90000 }); delete x.pl; return x; })())]);
  out.wrongName = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 90000, n: 'Captain Cool' }))]);
  out.wrongGen = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 90000, g: randId(16) }))]);
  out.tooFast = await tryC(S, [wSet(P.time(E, K, pid), time({ t: 44999 }))]);
  out.tooFastCountryMega = await tryC(S, [wCreate(P.time(E, C('country', 'mega', 'touch'), pid), time({ t: 66999 }))]);
  out.tooFastArenaMega = await tryC(S, [wCreate(P.time(E, C('arena', 'mega', 'keys'), pid), time({ t: 16999 }))]);
  out.overAnHour = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ t: 3600001 }))]);
  out.decimalTime = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ t: 90000.5 }))]);
  out.stringTime = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ t: '90000' }))]);
  out.madeUpVehicle = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ pl: 'jetpack' }))]);
  out.htmlVehicle = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ pl: '<img src=x>' }))]);
  out.badDate = await tryC(S, [wCreate(P.time(E, C('gulch', 'fast', 'keys'), pid), time({ d: 'yesterday' }))]);
  for (const [k, coll] of [['oddTrack', 'dd_moon_regular_keys'], ['oddSpeed', 'dd_pine_turbo_keys'], ['oddCtl', 'dd_pine_regular_mouse'], ['upperCase', 'DD_pine_regular_keys'], ['extraPart', 'dd_pine_regular_keys_x'], ['noPrefix', 'pine_regular_keys']]) {
    out[k] = await tryC(S, [wCreate('boards/everyone/' + coll + '/' + pid, time())]);
  }
  out.ddDataInSkyColl = await tryC(S, [wCreate(P.time(E, 't_canyon_regular_keys', pid), time())]);
  out.timeUnderOtherId = await tryC(S, [wCreate(P.time(E, K, 'captain-golden-falcon'), time())]);
  // ---- joining someone else onto a board, or a member doc with a fake name ----
  out.joinOther = await tryC(T, [wSet(P.member(E, pid), { n: nm, g: gid, d })]);
  out.memberFakeName = await tryC(S, [wSet(P.member(E, pid), { n: 'Mega Boss', g: gid, d })]);
  // ---- boards: guessed, odd ids, the board docs themselves ----
  out.guessBoard = await tryR(() => fsGet(T, P.board(boardIdOf('password1'))));
  out.joinGuessed = await tryC(S, [wSet(P.member(boardIdOf('password1'), pid), { n: nm, g: gid, d })]);
  out.joinOddId = await tryC(S, [wSet(P.member('Everyone', pid), { n: nm, g: gid, d })]);
  out.writeEveryoneDoc = await tryC(S, [wSet(P.board(E), { name: 'Hacked' })]);
  out.createBoard = await tryC(S, [wCreate(P.board('0123456789abcdef0123456789abcdef'), { name: 'Mine' })]);
  out.famTimeNoJoin = await tryC(S, [wCreate(P.time(fam, K, pid), time())]);
  out.joinFam = await tryC(S, [wCreate(P.member(fam, pid), { n: nm, g: gid, d })]);   // the code holder can join
  out.famTime = await tryC(S, [wCreate(P.time(fam, K, pid), time())]);
  out.strangerReadsFam = await tryR(() => fsQuery(T, P.board(fakeBoardOf()), K, 't', 5));
  function fakeBoardOf() { return 'f' + sha256hex('nope').slice(0, 31); }
  // ---- listing things that must never be listed ----
  for (const [k, coll] of [['listBoards', 'boards'], ['listPilots', 'pilots'], ['listKeys', 'keys'], ['listPairs', 'pairs'], ['listChd', 'chd'], ['listCh', 'ch'], ['listConfig', 'config']]) {
    try { await fsList(T, '', coll); out[k] = 'ALLOWED'; } catch (e) { out[k] = 'denied ' + e.status; }
  }
  try { await fsList(T, P.pilot(pid), 'links'); out.listOthersLinks = 'ALLOWED'; } catch (e) { out.listOthersLinks = 'denied ' + e.status; }
  // ---- private records ----
  out.readPriv = await tryR(() => fsGet(T, P.priv(pid)));
  out.readPrivBoards = await tryR(() => fsGet(T, P.privBoards(pid)));
  out.writePrivOther = await tryC(T, [wSet(P.privBoards(pid), { b: [fam], nm: ['x'] })]);
  out.privTooMany = await tryC(S, [wSet(P.privBoards(pid), { b: Array(9).fill(fam), nm: Array(9).fill('x') })]);
  // ---- device count, rename, version settings (both games) ----
  out.countToZero = await tryC(S, [wPatch(P.pilot(pid), { n: 0, lu: S.uid, seen: d })]);
  out.countUpNoLink = await tryC(S, [wPatch(P.pilot(pid), { n: 2, lu: T.uid, seen: d })]);
  out.rename = await tryC(S, [wPatch(P.pilot(pid), { name: 'Mega Boss' })]);
  out.linkSelfToOther = await tryC(T, [wCreate(P.link(pid, T.uid), { k: keyHashOf(genCode()), g: gid, d, dv: 'phone' }), wPatch(P.pilot(pid), { n: 2, lu: T.uid, seen: d })]);
  out.setMinVerDD = await tryC(S, [wSet('config/ddmx', { minVer: 0 })]);
  out.setMinVerSky = await tryC(S, [wSet('config/app', { minVer: 0 })]);
  out.pairForOther = await tryC(T, [wCreate(P.pair('ZZZZZ9'), { u: S.uid, dv: 'phone' }, nowT('t'))]);
  // ---- challenges (chd) ----
  const ch = (extra) => Object.assign({ by: pid, n: nm, trk: 'pine', sp: 'regular', pl: 'bike', ctl: 'keys', t: 120000, g: '2:', d, v: 9 }, extra || {});
  const cid = randId(20);
  out.challengeOk = await tryC(S, [wCreate(P.ch(cid), ch())]);
  out.challengeAsOther = await tryC(T, [wCreate(P.ch(randId(20)), ch())]);
  out.challengeTooFast = await tryC(S, [wCreate(P.ch(randId(20)), ch({ t: 1000 }))]);
  out.challengeHugeGhost = await tryC(S, [wCreate(P.ch(randId(20)), ch({ g: '2:' + 'A'.repeat(700000) }))]);
  out.challengeOddTrack = await tryC(S, [wCreate(P.ch(randId(20)), ch({ trk: 'moon' }))]);
  out.challengeOddVehicle = await tryC(S, [wCreate(P.ch(randId(20)), ch({ pl: 'tank' }))]);
  out.challengeExtraField = await tryC(S, [wCreate(P.ch(randId(20)), ch({ admin: true }))]);
  out.challengeFakeName = await tryC(S, [wCreate(P.ch(randId(20)), ch({ n: 'Mega Boss' }))]);
  out.challengeShortId = await tryC(S, [wCreate(P.ch('abc'), ch())]);
  out.skyShapedIntoChd = await tryC(S, [wCreate(P.ch(randId(20)), { by: pid, n: nm, map: 'canyon', sp: 'regular', pl: 'racer', ctl: 'keys', t: 100000, pen: 0, g: '1:', d, v: 14 })]);
  out.ddShapedIntoCh = await tryC(S, [wCreate('ch/' + randId(20), ch())]);
  out.challengeEdit = await tryC(S, [wSet(P.ch(cid), ch({ t: 200000 }))]);
  // ---- deleting other people's things ----
  out.delOtherTime = await tryC(T, [wDel(P.time(E, K, pid))]);
  out.delOtherMember = await tryC(T, [wDel(P.member(E, pid))]);
  out.delOtherPilot = await tryC(T, [wDel(P.pilot(pid))]);
  out.delOtherChallenge = await tryC(T, [wDel(P.ch(cid))]);
  out.delOtherKey = await tryC(T, [wDel(P.key(h))]);
  // ---- no sign-in at all ----
  try { await httpJson(fsRoot() + '/' + P.board(E) + '/' + K, {}); out.noAuthRead = 'ALLOWED'; } catch (e) { out.noAuthRead = 'denied ' + e.status; }
  try { await httpJson(fsRoot() + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [wCreate(P.time(E, K, 'nobody-here'), time())] }) }); out.noAuthWrite = 'ALLOWED'; } catch (e) { out.noAuthWrite = 'denied ' + e.status; }
  return out; }"""

async def main():
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        mock_reset()
        mctx, mod, _ = await device(br, url=SITE + '#admin')
        await mod.fill('#admEmail', 'mod@test.local'); await mod.fill('#admPass', 'modpass123'); await mod.click('#admSign'); await mod.wait_for_timeout(400)
        await mod.fill('#admFam', FAM); await mod.click('#admUse'); await mod.wait_for_timeout(300); await mod.fill('#admName', 'Test Family'); await mod.click('#admCreate'); await mod.wait_for_timeout(400)
        ctx, A, logs = await device(br)
        r = await A.evaluate(HACKS, FAM)
        for k, v in r.items():
            exp = k in ALLOWED
            ck(('legit: ' if exp else 'hacked client refused: ') + k, (v == 'ALLOWED') == exp, v)
        print('   hacked writes/reads tried:', len([k for k in r if k not in ALLOWED]))
        # the name picker can't be bypassed by editing a dropdown to a made-up word
        ctx3, Q, _ = await device(br)
        await Q.evaluate("() => { const o = document.createElement('option'); o.value = o.textContent = 'Poop'; $('pkN').appendChild(o); $('pkN').value = 'Poop'; $('pkN').onchange(); }")
        await Q.click('#olClaim'); await Q.wait_for_timeout(600)
        ck('name picker refuses an edited word', 'recovery code' not in await Q.inner_text('#olBody'))
        await ctx3.close()
        # booby-trapped challenge links: no script runs, nothing unescaped lands in the page, no errors
        bad = ['#ch=-~pine~regular~bike~160000~%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', '#ch=-~moon~regular~bike~160000~x', '#ch=-~pine~regular~__proto__~50000~x',
               '#ch=%E0%A4%A~pine', '#ch=' + 'A' * 5000, '#ch=-~pine~regular~bike~99999999999~x', '#ch=-~pine~constructor~bike~60000~x',
               '#ch=AAAAAAAAAAAAAAAAAAAA~pine~regular~bike~60000~%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E', '#ch=-~pine~regular~<b>bike</b>~60000~x', '#admin%3Cscript%3E']
        for h in bad:
            ctx2, P2, lg = await device(br, url=SITE + h)
            # unsafe = any element other than the banner's own markup, or any on* handler attribute, anywhere in the page
            res = await P2.evaluate("""() => ({ html: $('chBanner').innerHTML, ch: OL.ch ? JSON.stringify(OL.ch) : '',
              foreign: [...$('chBanner').querySelectorAll('*')].filter(e => !['B', 'DIV', 'BUTTON'].includes(e.tagName)).length,
              handlers: [...document.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /^on/i.test(a.name))).length,
              scripts: document.scripts.length })""")
            unsafe = res['foreign'] > 0 or res['handlers'] > 0 or res['scripts'] != 3 or '<b>bike' in res['html']
            ck('booby-trapped link handled: ' + h[:46], not unsafe and not [l for l in lg if 'PAGEERROR' in l], json.dumps(res)[:300])
            await ctx2.close()
        # tips on a touch screen: a tap still works, a hold shows the tip and doesn't click
        tctx, Tt, tl = await device(br, w=844, h=390, mobile=True)
        await Tt.evaluate("() => { $('online').hidden = true; document.body.classList.add('online'); }")
        await Tt.tap('#lbBtn'); await Tt.wait_for_timeout(500)
        ck('a tap on a button still opens it (no tip in the way)', await Tt.is_visible('#board'))
        await Tt.evaluate("() => { $('board').hidden = true; }")
        box = await Tt.locator('#shareBtn').bounding_box()
        cdp = await tctx.new_cdp_session(Tt)
        pt = [{'x': box['x'] + box['width'] / 2, 'y': box['y'] + box['height'] / 2}]
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': pt}); await Tt.wait_for_timeout(800)
        tip = await Tt.evaluate("() => { const t = document.querySelector('.tipbox'); return t && !t.hidden ? t.textContent : '' }")
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await Tt.wait_for_timeout(400)
        ck('press and hold shows the tip', len(tip) > 10, tip)
        ck('letting go of a held tip does not press the button', not await Tt.is_visible('#share'))
        await Tt.evaluate("() => { showMenu(); startRace(); for (let i = 0; i < 200; i++) update(1/60); }")
        gbox = await Tt.locator('.tb.gas').bounding_box()
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': gbox['x'] + 20, 'y': gbox['y'] + 20}]}); await Tt.wait_for_timeout(900)
        gtip = await Tt.evaluate("() => { const t = document.querySelector('.tipbox'); return t && !t.hidden ? t.textContent : '' }")
        held = await Tt.evaluate("() => T.gas")
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        ck('holding GAS while racing drives and never shows a tip', held and not gtip, f'gas={held} tip={gtip}')
        ck('no page errors on touch', not [l for l in tl if 'PAGEERROR' in l], str(tl[:3]))
        await br.close()
    return ck.summary('red team')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
