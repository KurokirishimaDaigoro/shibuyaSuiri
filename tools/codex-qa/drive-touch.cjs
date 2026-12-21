// dist を8130番で配信して実行。実際のChromiumのタッチ処理を通して2本指を検証する。
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({viewport:{width:640,height:360},hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window);
      window.afterInput = () => new Promise(resolve => raf(() => raf(resolve)));
      window.requestAnimationFrame = cb => window.__G ? (window.nextFrame=cb,0) : raf(cb);
    });
    await page.goto(process.env.BASE_URL || 'http://127.0.0.1:8130/');
    await page.waitForFunction(()=>window.__G,null,{polling:200,timeout:180000});
    await page.evaluate(() => {
      document.querySelector('#tgo').click();
      document.querySelector('#tFree').click();
      const g = window.__G;
      const car = g.traffic.cars.find(c=>c.ai && !c.hidden && !c.mission && !c.npc);
      g.player.x = car.rx;
      g.player.z = car.rz;
      g.toggleCar();
      if (!g.driver.car) throw Error('乗車失敗');
      window.nextFrame();
    });

    const session = await page.context().newCDPSession(page);
    const point = async (selector,id) => {
      const r = await page.locator(selector).boundingBox();
      assert.ok(r, selector);
      return {id,x:r.x+r.width/2,y:r.y+r.height/2};
    };
    const left = await point('#driveLeft',1), right = await point('#driveRight',1);
    const gas = await point('#gas',2), brake = await point('#brake',2);
    const touch = async (type,...touchPoints) => {
      await session.send('Input.dispatchTouchEvent',{type,touchPoints});
      // Chromium may coalesce pointermove until the next real display frame.
      if (type === 'touchMove') await page.evaluate(() => window.afterInput());
    };
    const read = () => page.evaluate(() => {
      return ['l','r','f','b'].filter(key=>window.__G.input.held(key));
    });
    await touch('touchStart',left);
    await touch('touchStart',left,gas);
    assert.deepEqual(await read(),['l','f']);
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.SHOTS,'turn.png'),timeout:120000});
    }
    await touch('touchMove',{...left,x:(left.x+right.x)/2},{...gas,x:(gas.x+brake.x)/2});
    assert.deepEqual(await read(),['l','f'],'組内の隙間では保持');
    await touch('touchMove',right,brake);
    assert.deepEqual(await read(),['r','b']);
    // Slide off both groups without lifting, then return with the same pointers.
    await touch('touchMove',{...right,y:120},{...brake,y:120});
    assert.deepEqual(await read(),[], '操作エリア外で操舵と制動を解除');
    await touch('touchMove',left,gas);
    assert.deepEqual(await read(),['l','f']);
    await touch('touchMove',left,{...gas,x:left.x,y:left.y});
    assert.deepEqual(await read(),['l'], 'ペダルから操舵への乗り移りを防止');
    await touch('touchEnd');
    assert.deepEqual(await read(),[]);
    await touch('touchStart',right);
    await touch('touchStart',right,gas);
    assert.deepEqual(await read(),['r','f']);
    await touch('touchCancel');
    assert.deepEqual(await read(),[]);
    assert.equal(await page.locator('#drivePad .down').count(),0);
    // Two fingers on one pedal: moving one away must not release the other.
    const secondGas = {...gas, id:3, x:gas.x+10};
    await touch('touchStart',gas);
    await touch('touchStart',gas,secondGas);
    await touch('touchMove',{...gas,y:120},secondGas);
    assert.deepEqual(await read(),['f']);
    assert.equal(await page.locator('#gas.down').count(),1);
    await touch('touchMove',{...gas,y:120},{...secondGas,y:120});
    assert.deepEqual(await read(),[]);
    assert.equal(await page.locator('#drivePad .down').count(),0);
    await touch('touchEnd');
    // Hybrid devices can resume keyboard repeat after losing touch capture.
    await touch('touchStart',left);
    await touch('touchStart',left,gas);
    await page.keyboard.down('w');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.deepEqual(await read(),[]);
    assert.equal(await page.locator('#drivePad .down').count(),0);
    await page.keyboard.down('w');
    assert.deepEqual(await read(),[], '中断後のキーリピートで再加速しない');
    await page.keyboard.up('w');
    await touch('touchEnd');
    await touch('touchStart',gas);
    assert.deepEqual(await read(),['f']);
    await touch('touchEnd');
    assert.deepEqual(await read(),[]);
    await touch('touchStart',left);
    await touch('touchStart',left,gas);
    assert.deepEqual(await read(),['l','f']);
    await page.keyboard.down('d');
    await page.evaluate(() => { window.__G.toggleCar(true); window.nextFrame(); });
    assert.deepEqual(await read(),['r'], 'タッチ対応端末でも降車をまたいで物理キーを維持');
    await page.keyboard.up('d');
    assert.deepEqual(await read(),[], '降車直後にハンドルとアクセルが徒歩移動に残らない');
    assert.equal(await page.locator('#drivePad .down').count(),0);
    await touch('touchMove',right,brake);
    assert.deepEqual(await read(),[], '降車後は以前の指で再入力しない');
    await touch('touchEnd');
    assert.deepEqual(errors,[]);
    console.log('乗車・左折加速・右折制動・入力解除 OK');
  } finally {
    await browser.close();
  }
})();
