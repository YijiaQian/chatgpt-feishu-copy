'use strict';
(async()=>{
  const results=[];
  const vector='<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 400 200"><rect width="200" height="200" fill="red"/><rect x="200" width="200" height="200" fill="blue"/></svg>';
  for(const encoded of [false,true]){
    const name=encoded?'SVG data URL 使用网页显示尺寸生成清晰 PNG':'百分比 SVG 按显示尺寸渲染，保留比例和图形内容';
    try{
      const result=await raster({src:encoded?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vector):vector,svg:!encoded,width:600,height:300});
      if(result.width!==1200||result.height!==600)throw new Error('Vector fell back to intrinsic dimensions');
      const image=new Image();image.src=result.dataUrl;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=600;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      const left=ctx.getImageData(100,100,1,1).data,right=ctx.getImageData(1000,100,1,1).data;
      if(left[0]!==255||left[2]!==0||right[0]!==0||right[2]!==255)throw new Error('Vector content clipped or changed');
      results.push({name,passed:true});
    }catch(e){results.push({name,passed:false,error:e.message});}
  }
  try{
    const result=await raster({src:vector,svg:true,width:16,height:16});
    if(result.width!==16||result.height!==16)throw new Error('Inline icon was enlarged');
    results.push({name:'小型 SVG 图标保持自然尺寸，避免飞书导入后放大',passed:true});
  }catch(e){results.push({name:'小型 SVG 图标保持自然尺寸，避免飞书导入后放大',passed:false,error:e.message});}
  const card=document.createElement('div');card.setAttribute('data-d-component','card');card.style.cssText='display:flex;flex-direction:column;width:400px;background:white;color:black;font:16px Arial';
  card.innerHTML='<img data-d-component="svg" style="width:400px;height:200px"><p>Rotation 51 degrees</p><div data-d-component="slider"><span role="slider" aria-valuenow="51" style="display:block;width:12px;height:12px;background:green"></span></div><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr"><div data-d-component="grid-item"><span data-d-component="caption">Original</span><h3 data-d-component="title">(3, 1)</h3></div><div data-d-component="grid-item"><span data-d-component="caption">Changed</span><h3 data-d-component="title">(3, 0.8)</h3></div></div>';
  card.querySelector('img').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vector);document.body.append(card);
  try{
    await card.querySelector('img').decode();
    const captured=await CFBCharts.snapshot(card,{media:raster});
    if(captured.warnings.length||captured.snapshots.size!==1||!captured.snapshots.has(card))throw new Error('Card not captured as one image: '+captured.warnings.join(';'));
    const shot=captured.snapshots.get(card),image=new Image();image.src=shot.dataUrl;await image.decode();
    if(image.width!==800||image.height<600)throw new Error('Card snapshot lost its resolution or content height');
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
    const left=ctx.getImageData(100,100,1,1).data,right=ctx.getImageData(700,100,1,1).data;
    if(left[0]!==255||left[2]!==0||right[0]!==0||right[2]!==255)throw new Error('Responsive SVG missing or clipped in the card snapshot');
    const lower=ctx.getImageData(0,420,canvas.width,canvas.height-420).data;let ink=0;
    for(let i=0;i<lower.length;i+=4)if(lower[i]<100&&lower[i+1]<100&&lower[i+2]<100)ink++;
    if(ink<100)throw new Error('Card parameters and metric text disappeared');
    results.push({name:'新版 card 经真实截图链路保留响应式 SVG 图形和下方指标文字',passed:true});
  }catch(e){results.push({name:'新版 card 经真实截图链路保留响应式 SVG 图形和下方指标文字',passed:false,error:e.message});}
  finally{card.remove();}
  async function pixels(result){const img=new Image();img.src=result.dataUrl;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return {ctx,width:img.width,height:img.height};}
  const sample=document.createElement('div'),css=document.createElement('style');
  sample.className='cfb-pseudo-pixel';sample.style.cssText='width:300px;height:120px;background:linear-gradient(to right,oklch(62.8% 0.257 29.2),color(srgb 0 0 1));position:relative;font:30px Arial;color:black';
  css.textContent='.cfb-pseudo-pixel::before{content:"256";display:block;position:absolute;top:60px;left:10px;width:80px;height:40px;background:white;color:black}';document.head.append(css);document.body.append(sample);
  try{
    const markup=CFBCharts.diagramHTML(sample);
    if(!markup.includes('256')||/oklch\(|color\(srgb|class="cfb-pseudo/.test(markup))throw new Error('Pseudo text or compatible gradient colors absent');
    const {ctx}=await pixels(await raster({src:markup,diagram:true,width:300,height:120}));
    const left=ctx.getImageData(10,10,1,1).data,right=ctx.getImageData(590,10,1,1).data;
    if(left[0]<180||left[2]>100||right[2]<180||right[0]>100)throw new Error('Gradient pixels were lost');
    const data=ctx.getImageData(20,120,160,80).data;let ink=0;for(let i=0;i<data.length;i+=4)if(data[i]<80&&data[i+1]<80&&data[i+2]<80)ink++;
    if(ink<100)throw new Error('Pseudo-element label has no readable pixels');
    results.push({name:'真实离线渲染保留现代渐变和伪元素数值文字',passed:true});
  }catch(e){results.push({name:'真实离线渲染保留现代渐变和伪元素数值文字',passed:false,error:e.message});}finally{sample.remove();css.remove();}
  const svgCard=document.createElement('div');svgCard.style.cssText='width:200px;height:100px;background:white';svgCard.innerHTML='<svg width="200" height="100"><defs><symbol id="pixel-symbol" viewBox="0 0 20 20"><rect width="20" height="20" fill="red"/></symbol></defs><use href="#pixel-symbol" x="30" y="20" width="40" height="40"/></svg>';document.body.append(svgCard);
  try{
    const {ctx}=await pixels(await raster({src:CFBCharts.diagramHTML(svgCard),diagram:true,width:200,height:100})),p=ctx.getImageData(100,80,1,1).data;
    if(p[0]<240||p[1]>20||p[2]>20)throw new Error('SVG symbol pixels lost or offset changed');
    results.push({name:'真实离线渲染保留 SVG symbol 引用尺寸和位置',passed:true});
  }catch(e){results.push({name:'真实离线渲染保留 SVG symbol 引用尺寸和位置',passed:false,error:e.message});}finally{svgCard.remove();}
  try{
    const result=await raster({src:'\\frac{3}{5}',formula:true,display:true}),{ctx,width,height}=await pixels(result),data=ctx.getImageData(0,0,width,height).data;let ink=0;
    for(let i=0;i<data.length;i+=4)if(data[i]<100&&data[i+1]<100&&data[i+2]<100)ink++;
    if(width<30||height<60||ink<80)throw new Error('KaTeX fraction render is blank or undersized');
    results.push({name:'真实 KaTeX 分式渲染产生清晰非空像素',passed:true});
  }catch(e){results.push({name:'真实 KaTeX 分式渲染产生清晰非空像素',passed:false,error:e.message});}
  globalThis.TEST_RESULTS=results;document.getElementById('results').textContent=JSON.stringify(results,null,2);
})();
