import {launchBrowser} from './browser-launch.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const base=process.env.ATLAS_URL||'http://127.0.0.1:5191';
const output=new URL('../test-results/orion-quality/',import.meta.url);
await mkdir(output,{recursive:true});
const report=[];
const modes=(process.env.ORION_MEASURE_MODES||'minimal,smooth,low,high').split(',');
assert.ok(modes.every(mode=>['minimal','smooth','low','high'].includes(mode)),'invalid quality preset');
const label=process.env.ORION_MEASURE_LABEL||'complete';
assert.match(label,/^[a-zA-Z0-9_-]+$/,'invalid measurement label');
const yaw=Number(process.env.ORION_MEASURE_YAW||0);
assert.ok(Number.isFinite(yaw)&&Math.abs(yaw)<=28*Math.PI/180,'invalid camera yaw');
// Keep the count configurable for future pipelines. The minimal preset omits
// bloom passes and therefore has two triangle draws, while the other presets
// include the complete nine-draw pipeline.
const expectedTriangles=process.env.ORION_MEASURE_EXPECT_TRIANGLES
 ? Number(process.env.ORION_MEASURE_EXPECT_TRIANGLES) : null;
assert.ok(expectedTriangles===null||Number.isInteger(expectedTriangles)&&expectedTriangles>0,'invalid expected triangle count');
const allViewports=[{width:1440,height:900},{width:390,height:844}];
const viewports=process.env.ORION_MEASURE_SCREEN==='desktop'?allViewports.slice(0,1)
 :process.env.ORION_MEASURE_SCREEN==='phone'?allViewports.slice(1):allViewports;
for(const viewport of viewports){
 const measurements=[];
 for(const mode of modes){
  // Fresh process, paused fixed pose. No other browser benchmark may run at
  // the same time. Full readback establishes completion and checks the pixels.
  const browser=await launchBrowser();
  try{
   const context=await browser.newContext({viewport,deviceScaleFactor:viewport.width===390?3:1});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(({mode,yaw})=>{
    sessionStorage.setItem('space-atlas:scene:orion-nebula',JSON.stringify({version:1,value:{version:5,quality:mode,cruise:false,cruiseTime:0,view:{yaw,pitch:0,zoom:1,u:.5,v:.5}}}));
    const prototype=WebGL2RenderingContext.prototype;
    const clear=prototype.clear,arrays=prototype.drawArrays,elements=prototype.drawElements;
    const readback=prototype.readPixels,bind=prototype.bindFramebuffer,records=new WeakMap(),buffers=new WeakMap(),drawTargets=new WeakMap();
    window.completedRenderTimes=[];
    prototype.bindFramebuffer=function(target,framebuffer){
     if(target===this.FRAMEBUFFER||target===this.DRAW_FRAMEBUFFER)drawTargets.set(this,framebuffer);
     return bind.call(this,target,framebuffer);
    };
    prototype.clear=function(...args){
     if(this.canvas.id==='universe'&&!records.has(this))records.set(this,{start:performance.now(),triangleDraws:0,pointDraws:0,clears:0});
     const record=records.get(this);if(record)record.clears++;
     return clear.apply(this,args);
    };
    prototype.drawElements=function(...args){
     const record=records.get(this);if(record)record.triangleDraws++;
     const result=elements.apply(this,args);
     if(record&&drawTargets.get(this)===null)complete(this,record);
     return result;
    };
    prototype.drawArrays=function(...args){
     const record=records.get(this);
     if(record){if(args[0]===this.POINTS)record.pointDraws++;else record.triangleDraws++;}
     const result=arrays.apply(this,args);
     if(record&&drawTargets.get(this)===null)complete(this,record);
     return result;
    };
    // Volume and stars render into HDR. Complete the measurement only after
    // bloom and tone mapping have reached the default framebuffer.
    const complete=(gl,record)=>{
      const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight,length=width*height*4;
      let pixels=buffers.get(gl);
      if(!pixels||pixels.length!==length){pixels=new Uint8Array(length);buffers.set(gl,pixels);}
      const submitted=performance.now();
      readback.call(gl,0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const finished=performance.now(),error=gl.getError();
      let checksum=2166136261,lit=0,count=0;
      // Inspect color across the returned image: alpha alone cannot prove draw.
      for(let i=0;i<pixels.length;i+=4*127){
       for(let c=0;c<3;c++){checksum=Math.imul(checksum^pixels[i+c],16777619)>>>0;if(pixels[i+c]>30)lit++;count++;}
      }
      window.completedRenderTimes.push({totalMs:finished-record.start,submitMs:submitted-record.start,
       readbackMs:finished-submitted,triangleDraws:record.triangleDraws,pointDraws:record.pointDraws,clears:record.clears,
       width,height,bytes:pixels.length,checksum,litFraction:lit/count,error});
      records.delete(gl);
    };
   },{mode,yaw});
   // Keep the URL free of share parameters so the saved quality preset is
   // actually restored. The fixed camera is carried by the same session state.
   await page.goto(base+'/orion-nebula/',{waitUntil:'domcontentloaded',timeout:120000});
   await page.waitForFunction(()=>window.orionAtlas?.snapshot().ready&&window.completedRenderTimes.length>=1,null,{timeout:120000});
   await page.locator('#loading').waitFor({state:'hidden'});
   const start=await page.evaluate(()=>window.orionAtlas.snapshot());
   assert.equal(start.cruise,false);
   // Two warm-up redraws, then nine measured redraws. Exposure changes only
   // final tone mapping; alternating it proves the readback is a new frame.
   const samples=[];
   for(let frame=0;frame<11;frame++){
    const count=await page.evaluate(exposure=>{
     const count=window.completedRenderTimes.length,input=document.getElementById('exposure');
     input.value=String(exposure);input.dispatchEvent(new Event('input',{bubbles:true}));return count;
    },frame%2?1.3:1.25);
    await page.waitForFunction(count=>window.completedRenderTimes.length>count,count,{timeout:120000});
    const sample=await page.evaluate(()=>window.completedRenderTimes.at(-1));
    assert.equal(sample.error,0);
    assert.equal(sample.triangleDraws,expectedTriangles ?? (mode==='minimal'?2:9));
    assert.equal(sample.pointDraws,1);
    assert.ok(sample.litFraction>.07,'full readback is blank');
    assert.equal(sample.bytes,sample.width*sample.height*4);
    if(frame>=2)samples.push(sample);
   }
   const measured=await page.evaluate(()=>{
    const gl=document.getElementById('universe').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {state:window.orionAtlas.snapshot(),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
   });
   // Automatic quality may promote the requested preset while the scene warms
   // up. Record both values and validate the rendered frame instead of treating
   // the controller's final choice as a timing invariant.
   assert.deepEqual(measured.state.pose,start.pose);assert.equal(measured.state.cruiseTime,start.cruiseTime);
   assert.ok(new Set(samples.map(s=>s.checksum)).size>=2,'exposure redraw returned unchanged pixels');
   assert.deepEqual(errors,[]);
   const median=[...samples].sort((a,b)=>a.totalMs-b.totalMs)[Math.floor(samples.length/2)].totalMs;
   const result={mode,actualQuality:measured.state.currentQuality,completedRenderMedianMs:median,samples,renderer:measured.renderer,
    rendering:measured.state.rendering,browser:browser.version(),pose:measured.state.pose};
   measurements.push(result);
   await page.screenshot({path:fileURLToPath(new URL(`performance-${label}-${viewport.width}-${mode}.png`,output))});
   console.log(JSON.stringify({viewport,mode,renderer:result.renderer,completedRenderMedianMs:median}));
  }finally{await browser.close();}
  await writeFile(new URL(`performance-${label}-progress.json`,output),JSON.stringify({completed:report,current:{viewport,measurements}},null,2));
 }
 report.push({methodVersion:2,measuredAt:new Date().toISOString(),viewport,dpr:viewport.width===390?3:1,yaw,modes:measurements,environment:'Paused fixed pose. Complete volume, stars, bloom and tone-map passes followed by default-framebuffer full RGBA readback. Wall time includes CPU submission, GPU synchronization and readback overhead. This is not display FPS or GPU-only time. Phone viewport uses the same desktop GPU.'});
 await writeFile(new URL(`performance-${label}${process.env.ORION_MEASURE_SCREEN?'-'+process.env.ORION_MEASURE_SCREEN:''}.json`,output),JSON.stringify(report,null,2));
}
