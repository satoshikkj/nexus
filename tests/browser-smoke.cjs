// Browser smoke test of the isolated landing demo only.
// No Firebase traffic or production credentials. This does not test Security Rules.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
(async()=>{
 const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise(r=>setTimeout(r,500));
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8765/landing.html');
  await page.locator('#demoAdd').click();
  await page.locator('#demoAdd').click();
  assert.match(await page.locator('#demoTotal').textContent(),/10,00/);
  await page.locator('#demoComplete').click();
  assert.match(await page.locator('#demoMessage').textContent(),/Venda simulada/);
  assert.match(await page.locator('#demoProduct option').first().textContent(),/18/);
  await page.locator('#demoQty').fill('999');await page.locator('#demoAdd').click();
  assert.match(await page.locator('#demoMessage').textContent(),/insuficiente/);
  await page.locator('#demoReset').click();assert.match(await page.locator('#demoProduct option').first().textContent(),/20/);
  await page.locator('#ops').fill('60');await page.locator('#minutes').fill('5');
  assert.match(await page.locator('#timeSaved').textContent(),/5 horas/);
  const noScroll=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  assert.ok(noScroll,'landing mobile horizontal overflow');
  await page.setViewportSize({width:1280,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS landing: mobile/desktop, cart, simulated sale, insufficient stock, reset and calculator.');
 } finally {await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
