'use strict';
(async()=>{
  const results=[];
  const assert=(condition,message)=>{if(!condition)throw new Error(message);};
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cOZkAAAAASUVORK5CYII=';
  const media=async()=>({dataUrl:png,width:30,height:30,displayWidth:10,displayHeight:10});
  async function check(name,run){try{await run();results.push({name,passed:true});}catch(e){results.push({name,passed:false,error:e.message});}}
  const parse=(text,options={})=>CFB.prepare(CFB.parseMarkdown(text),{media,...options});
  await check('组件用普通段落写出的连续编号形成独立列表',async()=>{
    const result=await CFB.prepare('<ol><li>earlier</li></ol><h2>Next</h2><p><strong>1. First step.</strong> Details.</p><p><strong>2. Second step.</strong> More.</p><p>3. Third step.</p><h2>Prose</h2><p>1. Isolated numbered paragraph.</p><table><tr><td><p>1. Cell</p><p>2. Cell</p></td></tr></table>',{media});
    const root=document.createElement('div');root.innerHTML=result.html;const lists=root.querySelectorAll('ol');
    assert(lists.length===2&&lists[1].start===1&&lists[1].children.length===3,'Numbered paragraph group not bounded');assert(lists[1].querySelector('strong').textContent==='First step.','Number removed with formatting lost');assert(root.textContent.includes('1. Isolated')&&root.querySelector('td').textContent.includes('1. Cell'),'Unrelated paragraphs converted');
  });
  await check('图标加正文说明保持可编辑，不误判为整行图表',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="row" style="display:flex;width:500px;height:90px"><div data-d-component="box"><svg data-d-component="icon" width="20" height="20"></svg></div><div data-d-component="box"><p>说明标题</p><p>较长的说明正文保留为文字，可以自动换行。</p></div></div>';document.body.append(root);
    try{assert(CFBCharts.diagramRoots(root).length===0,'Icon and prose misidentified as diagram');const result=await CFB.prepare(CFB.cloneAnswer(root),{media});assert(result.html.includes('说明正文')&&result.html.includes('<p'),'Explanatory prose lost');}finally{root.remove();}
  });
  await check('独立有序列表显式重置编号并保留自定义起点',async()=>{
    const result=await parse('1. first\n2. second\n\n## next\n\n1. new first\n2. new second\n\n## continued\n\n5. fifth');
    const root=document.createElement('div');root.innerHTML=result.html;
    assert([...root.querySelectorAll('ol')].map(e=>e.getAttribute('start')).join(',')==='1,1,5','List restarts or explicit starting number lost');
  });
  async function clipboardFixture(run){
    const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    const execCommand=Object.getOwnPropertyDescriptor(document,'execCommand');
    try{await run();}finally{
      if(clipboard)Object.defineProperty(navigator,'clipboard',clipboard);else delete navigator.clipboard;
      if(execCommand)Object.defineProperty(document,'execCommand',execCommand);else delete document.execCommand;
    }
  }
  await check('异步剪贴板写入 HTML 和纯文本，成功后不触发备用复制',()=>clipboardFixture(async()=>{
    const result={html:'<p>公式 $x^2$</p>',text:'公式 $x^2$'};let copied,fallbacks=0;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{copied=items[0];}}});
    Object.defineProperty(document,'execCommand',{configurable:true,value:()=>{fallbacks++;return true;}});
    await CFB.writeClipboard(result);
    assert(await(await copied.getType('text/html')).text()===result.html,'HTML clipboard payload changed');
    assert(await(await copied.getType('text/plain')).text()===result.text,'Plain text clipboard payload changed');
    assert(fallbacks===0,'Successful async write triggered fallback');
  }));
  await check('异步剪贴板被拒绝时回退复制，两种格式与当前选区均保留',()=>clipboardFixture(async()=>{
    const result={html:'<pre><code>    print(1)</code></pre>',text:'    print(1)'};
    const node=document.createElement('p');node.textContent='保留当前选择';document.body.append(node);
    const selection=getSelection();selection.setBaseAndExtent(node.firstChild,1,node.firstChild,4);const selected=selection.toString();
    let copied,fallbacks=0;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async()=>{throw new DOMException('Denied','NotAllowedError');}}});
    Object.defineProperty(document,'execCommand',{configurable:true,value:command=>{
      assert(command==='copy','Unexpected legacy command');fallbacks++;
      copied=new ClipboardEvent('copy',{clipboardData:new DataTransfer(),cancelable:true});document.dispatchEvent(copied);return copied.defaultPrevented;
    }});
    try{
      await CFB.writeClipboard(result);
      assert(fallbacks===1,'Rejected async write did not use fallback once');
      assert(copied.clipboardData.getData('text/html')===result.html&&copied.clipboardData.getData('text/plain')===result.text,'Fallback lost a clipboard format');
      assert(selection.toString()===selected,'Fallback overwrote current selection');
      const later=new ClipboardEvent('copy',{clipboardData:new DataTransfer(),cancelable:true});document.dispatchEvent(later);
      assert(!later.defaultPrevented&&!later.clipboardData.getData('text/html'),'Copy handler leaked after success');
    }finally{selection.removeAllRanges();node.remove();}
  }));
  await check('两种剪贴板写入均失败时明确报错且移除备用事件监听',()=>clipboardFixture(async()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async()=>{throw new DOMException('Denied','NotAllowedError');}}});
    Object.defineProperty(document,'execCommand',{configurable:true,value:()=>false});
    let error;try{await CFB.writeClipboard({html:'<p>private</p>',text:'private'});}catch(e){error=e;}
    const later=new ClipboardEvent('copy',{clipboardData:new DataTransfer(),cancelable:true});document.dispatchEvent(later);
    assert(!later.defaultPrevented&&!later.clipboardData.getData('text/plain'),'Failed fallback left a copy handler');
    assert(error?.message.includes('浏览器阻止了剪贴板写入'),'Clipboard failure did not explain how to retry');
  }));
  await check('四种公式分隔符及反斜杠不损坏',async()=>{
    const r=await parse(String.raw`\(a_b^2\) 与 $\alpha+\beta$`+'\n\n'+String.raw`\[\frac{a}{b}\]`+'\n\n$$\nx^2\n$$');
    assert(r.stats.formulas===4,JSON.stringify(r.stats));assert(r.html.includes('\\frac{a}{b}'),'LaTeX source lost');assert(!r.warnings.length,'Unexpected warnings');
  });
  await check('行内代码与代码块不转换公式',async()=>{
    const r=await parse('`$a$`\n\n~~~python\nprice="$10"\ns="$x$"\n~~~');
    assert(r.stats.formulas===0,'Code turned into formula');assert(r.html.includes('language-python'),'Code language lost');assert(r.html.includes('$x$'),'Code content lost');
  });
  await check('旧版 KaTeX annotation 只提取一次',async()=>{
    const r=await CFB.prepare('<p>公式 <span class="katex"><span class="katex-mathml"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">duplicate</span></span></p>',{media});
    assert(r.stats.formulas===1,'Annotation not found');assert(r.html.includes('$x^2$')&&!r.html.includes('duplicate'),'Formula duplicated');
  });
  await check('新版 data-math-source 与块级公式',async()=>{
    const r=await CFB.prepare('<div data-math-source="x^2"><span class="katex-display"><span class="katex">visible</span></span></div>',{media});
    assert(r.stats.formulas===1&&r.html.includes('$$x^2$$'),'Modern source or display mode lost');
  });
  await check('表格保留为原生表格且公式不会变成源码',async()=>{
    const r=await parse('| A | B |\n|---|---|\n| 数学 | $x^2$ |');
    assert(r.html.includes('class="ace-table"'),'Table would become Sheets');assert(r.stats.tableFormulas===1,'Cell formula not rasterized');assert(r.html.includes('<img'),'Cell formula absent');assert(r.text.includes('$x^2$'),'Cell LaTeX fallback lost');
  });
  await check('原始 HTML 表格中的公式也转换',async()=>{
    const r=await parse('<table><tr><td>\\(x+1\\)</td></tr></table>');
    assert(r.stats.tableFormulas===1,'Raw table formula missed');
  });
  await check('PNG 与 SVG 均嵌入',async()=>{
    const r=await parse(`![plot](${png})\n\n<svg width="24" height="24"><path d="M0 0L20 20"/></svg>`);
    assert(r.stats.images===1&&r.stats.icons===1,'Media missing');assert((r.html.match(/<img/g)||[]).length===2,'Image count wrong');
  });
  await check('图片失败保留原图入口并明确警告',async()=>{
    const r=await parse('![important](https://example.invalid/chart.png)',{media:async()=>{throw new Error('blocked');}});
    assert(r.warnings.length===1,'Failure hidden');assert(r.html.includes('https://example.invalid/chart.png')&&r.html.includes('查看原图'),'Source link lost');
  });
  await check('脚本、事件与危险链接不能进入剪贴板',async()=>{
    const r=await parse('<script>alert(1)</script><p onclick="alert(2)">ok</p><a href="javascript:alert(3)">bad</a>');
    assert(!r.html.includes('<script')&&!r.html.includes('onclick')&&!r.html.includes('javascript:'),'Unsafe HTML retained');
  });
  await check('复制回复时删除按钮和代码工具栏',async()=>{
    const element=document.createElement('div');element.innerHTML='<p>正文</p><button>Copy</button><pre><div>Python toolbar</div><code class="language-python">print(1)</code></pre>';document.body.append(element);
    try{const clone=CFB.cloneAnswer(element),r=await CFB.prepare(clone,{media});assert(!r.html.includes('toolbar')&&!r.html.includes('Copy'),'UI leaked');assert(r.html.includes('print(1)'),'Code lost');}finally{element.remove();}
  });
  await check('生成图片在可点击按钮内仍然保留',async()=>{
    const element=document.createElement('div');element.innerHTML=`<button aria-label="打开图片"><img alt="generated" src="${png}">下载图片</button>`;document.body.append(element);
    try{const r=await CFB.prepare(CFB.cloneAnswer(element),{media});assert(r.stats.images===1,'Clickable generated image lost');assert(!r.html.includes('下载图片'),'Button text leaked');}finally{element.remove();}
  });
  await check('嵌套列表、链接、粗体和表格结构保留',async()=>{
    const r=await parse('1. **one**\n   - [link](https://www.feishu.cn)\n2. two');assert(r.html.includes('<ol')&&r.html.includes('<ul')&&r.html.includes('<strong')&&r.html.includes('href="https://www.feishu.cn"'),'Structure lost');
  });
  await check('超长文本明确拒绝',async()=>{
    let failed=false;try{CFB.parseMarkdown('x'.repeat(2_000_001));}catch{failed=true;}assert(failed,'Oversized text accepted');
  });
  await check('新版强调 span 与标准行内样式进入飞书 HTML',async()=>{
    const r=await CFB.prepare('<p>普通 <span data-d-default-strong>重点</span> <em>倾斜</em> <del>删除</del></p><pre><code><span data-d-default-strong>源码</span></code></pre>',{media});
    const box=document.createElement('div');box.innerHTML=r.html;
    assert(box.querySelector('p strong')?.textContent==='重点','Modern emphasis was lost');
    assert(box.querySelector('strong').style.fontWeight==='700'&&box.querySelector('em').style.fontStyle==='italic','Importer styles missing');
    assert(!box.querySelector('pre strong'),'Code was reformatted');
  });
  await check('表格给出可用列宽，源表格的列宽比例与合并单元格保留',async()=>{
    const element=document.createElement('div');element.innerHTML='<table style="width:600px;table-layout:fixed"><colgroup><col style="width:200px"><col style="width:400px"></colgroup><tr><th>字段</th><th>详细说明</th></tr><tr><td colspan="2">合并</td></tr></table>';document.body.append(element);
    try{
      const r=await CFB.prepare(CFB.cloneAnswer(element),{media}),box=document.createElement('div');box.innerHTML=r.html;
      const cols=[...box.querySelectorAll('col')].map(c=>Number(c.width));
      assert(cols.length===2&&Math.abs(cols[1]/cols[0]-2)<0.05,'Measured proportions were lost');
      assert(cols.reduce((a,b)=>a+b,0)===720&&box.querySelector('[colspan="2"]'),'Table width or merged cell lost');
      const markdown=await parse('| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |');
      box.innerHTML=markdown.html;assert([...box.querySelectorAll('col')].every(c=>Number(c.width)===240),'Markdown table fell back to narrow columns');
    }finally{element.remove();}
  });
  await check('内联可点击词条保留文字，实际复制按钮仍被移除',async()=>{
    const element=document.createElement('div');element.innerHTML='<p>查看<span data-d-component="pressable" data-d-inline role="button"><span>示例词条</span></span>说明</p><button>复制</button>';document.body.append(element);
    try{const r=await CFB.prepare(CFB.cloneAnswer(element),{media});assert(r.text==='查看示例词条说明','Inline prose disappeared');assert(!r.html.includes('<button'),'Toolbar survived');}finally{element.remove();}
  });
  await check('交互计算器整块快照保留选中项、滑块位置和金额，正文标题不进入图片',async()=>{
    const element=document.createElement('div');element.style.width='600px';element.innerHTML='<h2>正文标题</h2><div data-d-component="box" data-d-has-border style="border:1px solid #ddd;padding:12px;display:flex;flex-direction:column"><p>费用计算</p><div data-d-component="radio-group"><label><button role="radio" aria-checked="false" style="width:16px;height:16px"></button>方案A</label><label><button role="radio" aria-checked="true" style="width:16px;height:16px"></button>方案B</label></div><div data-d-component="slider" style="height:16px;position:relative"><span role="slider" aria-valuenow="60" style="position:absolute;left:40%;width:12px;height:12px;transform:translateX(-50%);background:#ccc"></span></div><h3>¥108</h3></div><p>结尾说明</p>';document.body.append(element);
    try{
      const roots=CFBCharts.diagramRoots(element);assert(roots.length===1&&roots[0]===element.children[1],'Calculator snapshot included prose or was not selected');
      const html=CFBCharts.diagramHTML(roots[0]),box=document.createElement('div');box.innerHTML=html;
      assert(html.includes('●')&&html.includes('○')&&!box.querySelector('button'),'Selected option was not frozen');
      const slider=box.querySelector('[role="slider"]');assert(slider.style.position==='absolute'&&slider.style.left&&slider.style.transform,'Slider position was flattened');
      assert(box.textContent.includes('¥108')&&!box.textContent.includes('正文标题'),'Amount or capture boundary wrong');
      const captured=new Map([[roots[0],{dataUrl:png,width:600,height:200}]]),result=await CFB.prepare(CFB.cloneAnswer(element,{snapshots:captured}),{media});
      assert(result.html.includes('正文标题')&&result.html.includes('结尾说明')&&!result.html.includes('¥108'),'Calculator leaked a heading into the document outline');
    }finally{element.remove();}
  });
  await check('纯 Markdown 缺失 Chart 数据时明确提示',async()=>{
    const r=await parse('## 图表\n\nChart\n\n原始 rA / Clip 后的 rA / 最终 L = min');
    assert(r.warnings.some(w=>w.includes('没有图表数据')),'Missing chart data silently accepted');
  });
  await check('带指标网格的费用卡片完整截图，金额不泄漏到正文目录',async()=>{
    const root=document.createElement('div');root.innerHTML='<h2>费用说明</h2><div data-d-component="box" data-d-has-border style="width:500px;border:1px solid #ccc"><p>费用摘要</p><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr"><div data-d-component="grid-item"><div data-d-component="box">40 条</div></div><div data-d-component="grid-item"><div data-d-component="box">3 次</div></div></div><p>合计 120 次</p><h1>¥11.12/月</h1></div><p>正文结尾</p>';document.body.append(root);
    try{const found=CFBCharts.diagramRoots(root);assert(found.length===1&&found[0]===root.children[1],'Summary card split into grid and headings');assert(CFBCharts.diagramHTML(found[0]).includes('¥11.12/月'),'Summary amount lost');}finally{root.remove();}
  });
  await check('新版无边框指标网格整组截图，数值不作为正文标题',async()=>{
    const root=document.createElement('div');root.innerHTML='<h2>正文标题</h2><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:600px;gap:12px"><div data-d-component="grid-item"><span data-d-component="caption">Full Vocabulary Logits</span><h1 data-d-component="title">3.07 亿</h1><span data-d-component="caption">约 614 MB（FP16）</span></div><div data-d-component="grid-item"><span data-d-component="caption">Top-20 Logits</span><h1 data-d-component="title">40,960</h1><span data-d-component="caption">约 82 KB（FP16）</span></div></div><p>结尾说明</p>';document.body.append(root);
    try{
      let markup='';const captured=await CFBCharts.snapshot(root,{media:async payload=>{assert(payload.diagram,'Unexpected media request');markup=payload.src;return media();}});
      assert(captured.snapshots.size===1&&!captured.warnings.length,'Borderless metric group not captured');
      assert(markup.includes('Full Vocabulary Logits')&&markup.includes('3.07 亿')&&markup.includes('Top-20 Logits')&&markup.includes('40,960')&&markup.includes('614 MB')&&markup.includes('82 KB'),'Metric labels, values or units lost');
      const result=await CFB.prepare(CFB.cloneAnswer(root,{snapshots:captured.snapshots}),{media}),copy=document.createElement('div');copy.innerHTML=result.html;
      assert(copy.querySelectorAll('img').length===1&&!copy.querySelector('h1')&&!copy.textContent.includes('40,960'),'Metric values leaked into the document outline');
      assert(copy.querySelector('h2')?.textContent==='正文标题'&&copy.textContent.includes('结尾说明'),'Surrounding prose was rasterized');
    }finally{root.remove();}
  });
  await check('新版 card 时间分布连同总时长、色条和图例完整捕获',async()=>{
    const root=document.createElement('div');root.innerHTML='<h2>正文标题</h2><div data-d-component="card" data-d-has-border style="width:600px;border:1px solid #ccc;padding:12px;display:flex;flex-direction:column"><h3>标准 OPD 训练时间分布</h3><h1>5.36 小时</h1><div data-d-component="row" data-d-has-height data-d-clip style="height:38px;display:flex"><div data-d-component="box" style="width:46.5%;background:#c18348">46%</div><div data-d-component="box" style="width:17.2%;background:#6489bd">17%</div><div data-d-component="box" style="width:36.3%;background:#55947c">36%</div></div><p>Student Rollout 生成 46% / Teacher 监督计算 17% / Student 参数训练 36%</p></div><p>结尾说明</p>';document.body.append(root);
    try{
      const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0]===root.children[1],'Time distribution split into a bare bar and stray headings');
      const markup=CFBCharts.diagramHTML(roots[0]);assert(markup.includes('5.36 小时')&&markup.includes('Student Rollout')&&markup.includes('Teacher 监督')&&markup.includes('rgb(193, 131, 72)'),'Total, legend or bar colors lost');
    }finally{root.remove();}
  });
  await check('新版滑块 card 保留当前参数、响应式 SVG 和指标，支持以卡片为复制根',async()=>{
    const vector='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 400 100"><ellipse cx="200" cy="50" rx="100" ry="30" fill="green"/></svg>');
    const root=document.createElement('div');root.setAttribute('data-d-component','card');root.style.cssText='display:flex;flex-direction:column;width:600px;border:1px solid #ccc;padding:10px';root.innerHTML=`<img data-d-component="svg" src="${vector}" style="width:400px;height:100px"><p>旋转角度 51°</p><div data-d-component="slider"><span role="slider" aria-valuenow="51" style="position:relative;left:56.7%;display:block;width:12px;height:12px;background:#ccc"></span></div><p>第二个奇异值 0.8</p><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr"><div data-d-component="grid-item"><span data-d-component="caption">原始奇异值</span><h3 data-d-component="title">(3, 1)</h3></div><div data-d-component="grid-item"><span data-d-component="caption">改变强度后</span><h3 data-d-component="title">(3, 0.8)</h3></div></div>`;document.body.append(root);
    try{
      let markup='',imageCalls=0;const result=await CFBCharts.snapshot(root,{media:async payload=>{
        if(payload.diagram){markup=payload.src;return media();}
        imageCalls++;assert(payload.src===vector&&payload.width===400&&payload.height===100,'Responsive SVG lost its measured dimensions');return media();
      }});
      assert(result.snapshots.size===1&&result.snapshots.has(root)&&!result.warnings.length&&imageCalls===1,'Root card or nested SVG not captured');
      assert(markup.includes('51°')&&markup.includes('0.8')&&markup.includes('(3, 0.8)')&&markup.includes(png)&&!markup.includes('data:image/svg+xml'),'Current parameters or embedded SVG lost');
      const clone=CFB.cloneAnswer(root,{snapshots:result.snapshots});assert(clone.tagName==='IMG','A copied root card remained headings and controls');
    }finally{root.remove();}
  });
  await check('卡片截图失败会警告并保留全部原始数值',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:400px"><div data-d-component="grid-item"><span data-d-component="caption">指标甲</span><h1 data-d-component="title">88%</h1></div><div data-d-component="grid-item"><span data-d-component="caption">指标乙</span><h1 data-d-component="title">66%</h1></div></div>';document.body.append(root);
    try{
      const captured=await CFBCharts.snapshot(root,{media:async()=>{throw new Error('测试截图失败');}});
      assert(!captured.snapshots.size&&captured.warnings.some(w=>w.includes('测试截图失败')),'Failed capture silently accepted');
      const result=await CFB.prepare(CFB.cloneAnswer(root,{snapshots:captured.snapshots}),{media});assert(result.text.includes('指标甲')&&result.text.includes('88%')&&result.text.includes('指标乙')&&result.text.includes('66%'),'Capture failure dropped original values');
    }finally{root.remove();}
  });
  await check('按钮式单选项保留数字标签和当前选中样式，普通按钮仍移除',async()=>{
    const root=document.createElement('div');root.setAttribute('data-d-component','card');root.style.cssText='width:400px;border:1px solid #ccc';root.innerHTML='<p>每帧视觉 Token</p><div data-d-component="radio-group" style="display:flex"><button role="radio" aria-checked="false" style="background:#eee;padding:8px">70</button><button role="radio" aria-checked="true" style="background:#3366ee;color:white;padding:8px">256</button><button role="radio" aria-checked="false" style="background:#eee;padding:8px">1024</button></div><p>视觉 Token 消耗 15,360</p><button>复制</button>';document.body.append(root);
    try{
      let markup='';const result=await CFBCharts.snapshot(root,{media:async payload=>{markup=payload.src;return media();}}),copy=document.createElement('div');copy.innerHTML=markup;
      assert(result.snapshots.size===1&&!result.warnings.length,'Segmented radio card not captured');
      assert(['70','256','1024','15,360'].every(value=>copy.textContent.includes(value))&&!copy.textContent.includes('复制')&&!copy.querySelector('button'),'Option labels lost or live buttons survived');
      const selected=[...copy.querySelectorAll('span')].find(e=>e.textContent==='256');assert(selected?.style.backgroundColor==='rgb(51, 102, 238)'&&selected.style.color==='rgb(255, 255, 255)','Selected option styling lost');
    }finally{root.remove();}
  });
  await check('普通网格章节和纯文字 card 保持可编辑',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="card" data-d-has-border style="width:600px;border:1px solid #ccc"><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:600px"><div data-d-component="grid-item"><h2 data-d-component="title">第一节</h2><p>普通段落一</p></div><div data-d-component="grid-item"><h2 data-d-component="title">第二节</h2><p>普通段落二</p></div></div></div><div data-d-component="card" data-d-has-border style="width:600px;border:1px solid #ccc"><p>普通提示保持文本</p></div>';document.body.append(root);
    try{assert(!CFBCharts.diagramRoots(root).length,'Ordinary prose became an image');const result=await CFB.prepare(CFB.cloneAnswer(root),{media});assert(result.html.includes('<h2')&&result.text.includes('普通提示保持文本'),'Native headings or note text lost');}finally{root.remove();}
  });
  await check('无 clip 标记的成组比例条按布局保留，数字及文字类目不进入目录',async()=>{
    for(const labels of [['4','7','8','其他'],['甲','乙','丙','剩余']]){
      const root=document.createElement('div');root.innerHTML='<h2>正文标题</h2><div data-d-component="card" style="width:600px;border:1px solid #ccc;display:flex;flex-direction:column;padding:12px"><p>两组分布</p>'+labels.map((label,index)=>'<div data-d-component="row" style="display:flex;align-items:center"><h3 data-d-component="title" style="width:36px">'+label+'</h3><div data-d-component="box" style="flex:1;display:flex;flex-direction:column"><div data-d-component="box" style="height:15px;width:'+([90,5,3,2][index])+'%;background:#6489bd"></div><p>'+([90,5,3,2][index])+'%</p><div data-d-component="box" style="height:15px;width:'+([15,70,10,5][index])+'%;background:#d89b4d"></div><p>'+([15,70,10,5][index])+'%</p></div></div>').join('')+'<p>Teacher / Student</p></div><p>独立结尾</p>';document.body.append(root);
      try{
        const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0]===root.children[1],'Proportional chart group was missed or split');
        let markup='';const captured=await CFBCharts.snapshot(root,{media:async payload=>{markup=payload.src;return media();}});
        assert(captured.snapshots.size===1&&!captured.warnings.length&&labels.every(label=>markup.includes(label))&&markup.includes('90%')&&markup.includes('70%')&&markup.includes('Teacher / Student'),'Labels, values or legend lost');
        const result=await CFB.prepare(CFB.cloneAnswer(root,{snapshots:captured.snapshots}),{media}),copy=document.createElement('div');copy.innerHTML=result.html;
        assert(copy.querySelectorAll('img').length===1&&!copy.querySelector('h3')&&copy.querySelector('h2')?.textContent==='正文标题'&&copy.textContent.includes('独立结尾'),'Chart labels became outline headings or prose became an image');
      }finally{root.remove();}
    }
  });
  await check('百分比宽度的普通文字、无色占位和小色点不会单独触发布局截图',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="card" style="width:600px;border:1px solid #ccc;display:flex;flex-direction:column"><div data-d-component="box" style="width:90%;height:15px">普通文字一</div><div data-d-component="box" style="width:70%;height:15px;background:rgba(100,137,189,0)">普通文字二</div><div data-d-component="box" style="width:2%;height:15px;background:#6489bd"></div><div data-d-component="box" style="width:10px;height:10px;background:#d89b4d"></div></div>';document.body.append(root);
    try{assert(!CFBCharts.diagramRoots(root).length,'Ordinary prose, invisible fill or marker became a chart');}finally{root.remove();}
  });
  await check('交互 SVG 曲线图截图保留颜色与曲线',async()=>{
    const root=document.createElement('div');root.style.cssText='width:320px;height:180px;position:relative;background:white';
    root.className='recharts-wrapper';root.innerHTML='<svg width="320" height="180" viewBox="0 0 320 180"><path d="M10 160L300 20" fill="none" stroke="#539af8" stroke-width="5"/><path d="M10 160L190 80L300 80" fill="none" stroke="#ef8b57" stroke-width="5"/></svg><span class="sr-only">hidden chart data</span>';
    document.body.append(root);
    try{
      const shot=await CFBCharts.capture(root),img=new Image();img.src=shot.dataUrl;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let colored=0;
      for(let i=0;i<pixels.length;i+=4)if(Math.max(...pixels.slice(i,i+3))-Math.min(...pixels.slice(i,i+3))>50)colored++;
      assert(colored>500,'Blank screenshot without colored curves');assert(shot.width>320,'No padding for axis labels');
    }finally{root.remove();}
  });
  await check('文件文字链接的小箭头不转图片，文件名、标点和表格保持完整',async()=>{
    const root=document.createElement('div');root.innerHTML='<p>源码：<a href="https://example.org/repo/file.py#L8-L20"><code>file.py</code><svg width="12" height="12" aria-hidden="true"><path d="M3 9 9 3M3 3h6v6"/></svg></a>、<a href="https://example.org/repo/config.toml">config.toml<span><svg style="width:14px;height:14px"><use href="#external-link"/></svg></span></a>，继续正文。</p><table><tr><td><a href="https://example.org/repo/worker.py">worker.py<svg width="16" height="16"><path d="M4 12 12 4"/></svg></a></td></tr></table>';document.body.append(root);
    try{
      const result=await CFB.prepare(CFB.cloneAnswer(root),{media:async()=>{throw new Error('Link decoration must not request media');}}),copy=document.createElement('div');copy.innerHTML=result.html;
      assert(!result.warnings.length&&result.stats.icons===0&&!copy.querySelector('img,svg'),'Link arrow became an image or fallback warning');
      assert(copy.querySelector('p').textContent==='源码：file.py、config.toml，继续正文。','Sentence or punctuation changed');
      assert(copy.querySelector('a code')?.textContent==='file.py'&&copy.querySelector('td a')?.textContent==='worker.py','Filename formatting or table link lost');
      assert([...copy.querySelectorAll('a')].map(a=>a.getAttribute('href')).join('|')==='https://example.org/repo/file.py#L8-L20|https://example.org/repo/config.toml|https://example.org/repo/worker.py','Source URL or line anchor changed');
    }finally{root.remove();}
  });
  await check('链接清理保留有说明的 SVG、图形链接、真实图片和独立图标',async()=>{
    const root=document.createElement('div');root.innerHTML=`<p><a href="https://example.org/legend">说明<svg width="16" height="16"><title>状态标记</title><path/></svg></a><a href="https://example.org/status">状态<svg role="img" aria-label="完成" width="16" height="16"><path/></svg></a><a href="https://example.org/icon"><svg width="16" height="16"><path/></svg></a><a href="https://example.org/photo">插图<img src="${png}" width="16" height="16"></a><svg width="16" height="16"><path/></svg></p><a href="https://example.org/chart">图表<svg width="180" height="100"><path/></svg></a>`;document.body.append(root);
    try{
      const result=await CFB.prepare(CFB.cloneAnswer(root),{media}),copy=document.createElement('div');copy.innerHTML=result.html;
      assert(result.stats.icons===5&&result.stats.images===1&&copy.querySelectorAll('img').length===6,'Meaningful SVG, standalone icon or illustration removed');
      assert(copy.querySelectorAll('a').length===5&&copy.querySelector('a[href="https://example.org/icon"] img'),'Image-only link lost');
    }finally{root.remove();}
  });
  await check('引用来源图标不作为正文图片下载 且真实插图保留',async()=>{
    const element=document.createElement('div');element.innerHTML=`<p>来源：<a href="https://example.org/paper"><span data-d-component="favicon"><img width="12" src="https://www.google.com/s2/favicons?domain=https://example.org&sz=32"></span>研究来源</a></p><img alt="actual illustration" src="${png}" width="160">`;document.body.append(element);
    try{const r=await CFB.prepare(CFB.cloneAnswer(element),{media});assert(!r.html.includes('favicons')&&!r.html.includes('查看原图'),'Citation favicon leaked');assert(r.html.includes('https://example.org/paper')&&r.html.includes('研究来源'),'Citation link lost');assert(r.stats.images===1,'Real illustration lost');}finally{element.remove();}
  });
  await check('流程卡片选择完整外层且不捕获普通提示文字',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="box" data-d-has-border id="flow" style="width:400px;height:200px"><div data-d-component="box">步骤一</div><div data-d-component="row"><svg data-d-component="icon" width="16" height="16"><path d="M0 0L16 16"/></svg></div><div data-d-component="box">步骤二</div></div><div data-d-component="box" data-d-has-border style="width:400px;height:60px"><p>普通提示段落保持文本</p></div>';document.body.append(root);
    try{const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0].id==='flow','Wrong diagram boundary');const clone=CFB.cloneAnswer(root,{snapshots:new Map([[roots[0],{dataUrl:png,width:400,height:200,alt:'完整流程图'}]])});assert(clone.querySelectorAll('img').length===1&&!clone.querySelector('svg'),'Flow was split into icons');assert(clone.textContent.includes('普通提示段落保持文本'),'Unrelated text lost');}finally{root.remove();}
  });
  await check('无箭头数字卡片整组捕获且保留卡片内真实图片',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:400px;height:140px"><div data-d-component="grid-item"><div data-d-component="box"><p>正样本概率 P</p><h1>0.90</h1><p>Loss ≈ 0.105</p><img src="https://example.org/card.png" width="20" height="20"></div></div><div data-d-component="grid-item"><div data-d-component="box"><p>正样本概率 P</p><h1>0.10</h1><p>Loss ≈ 2.303</p></div></div></div>';document.body.append(root);
    try{const roots=CFBCharts.diagramRoots(root);assert(roots.length===1,'Number cards not recognized');let markup='';const result=await CFBCharts.snapshot(root,{media:async payload=>{if(payload.diagram){markup=payload.src;return {dataUrl:png,displayWidth:400,displayHeight:140};}assert(payload.src==='https://example.org/card.png','Wrong card image');return {dataUrl:png};}});assert(result.snapshots.size===1&&!result.warnings.length,'Card snapshot failed');assert(markup.includes('0.90')&&markup.includes('0.10')&&markup.includes('grid-template-columns'),'Card content or layout lost');assert(markup.includes(png)&&!markup.includes('example.org/card.png'),'Card illustration lost or remote request leaked');}finally{root.remove();}
  });
  await check('弹出式引用没有可读链接时保留来源标签',async()=>{
    const root=document.createElement('div');root.innerHTML='<p>正文<span role="button" data-d-component="popover-trigger"><span data-d-component="favicon"><img src="https://www.google.com/s2/favicons?domain=https://example.org&sz=32"></span>研究来源</span></p>';document.body.append(root);
    try{const result=await CFB.prepare(CFB.cloneAnswer(root),{media});assert(result.html.includes('来源：研究来源'),'Source label lost');assert(!result.html.includes('favicons')&&result.stats.images===0,'Source icon treated as illustration');}finally{root.remove();}
  });
  await check('没有 ChatGPT 专用标记时按 Grid 和卡片样式识别',async()=>{
    const root=document.createElement('div');root.innerHTML='<section id="styled-cards" style="display:grid;grid-template-columns:1fr 1fr;width:400px;gap:12px"><div style="background:#eee;border-radius:8px;height:90px">指标一 0.90</div><div style="border:1px solid #ccc;height:90px">指标二 0.10</div></section><div style="display:flex;width:400px;height:90px"><p>普通段落一</p><p>普通段落二</p></div><table style="display:grid;width:400px"><tr><td>原生表格</td></tr></table>';document.body.append(root);
    try{const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0].id==='styled-cards','Generic layout detection captured ordinary text or missed visual cards');}finally{root.remove();}
  });
  await check('卡片现代颜色转换为截图引擎兼容的 RGB',async()=>{
    const node=document.createElement('div');node.style.cssText='width:300px;height:80px;background:oklab(90% 0 0);border:1px solid oklch(50% 0.1 160);color:color(srgb 0.2 0.3 0.4)';node.textContent='现代颜色卡片';document.body.append(node);
    try{const markup=CFBCharts.diagramHTML(node);assert(!/oklab|oklch|color\(srgb/i.test(markup),'Unsupported CSS color leaked to screenshot engine');const copy=document.createElement('div');copy.innerHTML=markup;assert(/rgba?\(/.test(copy.firstElementChild.style.backgroundColor),'RGB background missing');}finally{node.remove();}
  });
  await check('新版无 pre 的 ChatGPT 代码块保留语言、注释和精确缩进',async()=>{
    const source='# 仅作简化示意\nwhile not finished:\n    response = llm(messages)\n\n    # $literal$ 不转公式\n    return "<done>"\n';
    const root=document.createElement('div');root.innerHTML='<p>代码之前</p><div data-code-block="true" data-markdown-copy="code-block"><div data-markdown-copy="exclude"><span>Python</span><button>复制代码</button><button>运行</button></div><div data-code-block-source="true"><code></code></div></div><p>代码之后</p>';root.querySelector('code').textContent=source;document.body.append(root);
    try{const result=await CFB.prepare(CFB.cloneAnswer(root),{media}),parsed=document.createElement('div');parsed.innerHTML=result.html;const code=parsed.querySelector('pre > code');assert(code?.textContent===source,'Code indentation, blank lines or source changed');assert(code.className==='language-python'&&code.dataset.larkLanguage==='python','Python metadata missing');assert(result.stats.formulas===0&&!parsed.querySelector('h1'),'Code comment or dollar literal interpreted as prose');assert(!result.html.includes('复制代码')&&!result.html.includes('运行'),'Code toolbar leaked');assert(parsed.textContent.includes('代码之前')&&parsed.textContent.includes('代码之后'),'Surrounding prose lost');}finally{root.remove();}
  });
  await check('直接 HTML、旧版 pre 和未知语言仍输出标准代码块',async()=>{
    const result=await CFB.prepare('<pre class="language-js"><code>const x = "$x$";\n  // 中文\n</code></pre><div data-code-block="true"><div data-code-block-source="true"><code>第一行<br>    第二行</code></div></div>',{media});const root=document.createElement('div');root.innerHTML=result.html;const blocks=root.querySelectorAll('pre > code');assert(blocks.length===2,'Code blocks missing');assert(blocks[0].dataset.larkLanguage==='javascript','Language alias not normalized');assert(blocks[1].dataset.larkLanguage==='plaintext'&&blocks[1].textContent==='第一行\n    第二行','Plaintext code or br newline lost');assert(result.stats.formulas===0,'Raw code interpreted as formula');
  });
  await check('代码容器不会被通用卡片或图表截图规则捕获',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-code-block="true" style="display:grid;width:400px;grid-template-columns:1fr 1fr"><div style="border:1px solid gray;height:80px">Python</div><div style="border:1px solid gray;height:80px"><svg width="160" height="80"><path d="M0 0L160 80"/></svg></div><div data-code-block-source="true"><code>print(1)</code></div></div>';document.body.append(root);
    try{assert(CFBCharts.diagramRoots(root).length===0&&CFBCharts.chartRoots(root).length===0,'Code block rasterized as a chart');}finally{root.remove();}
  });
  await check('整条 Flex 回复中的标题、公式、表格和结尾不会随卡片截图',async()=>{
    const root=document.createElement('div');root.setAttribute('data-chatgpt-selection-message-id','regression');root.innerHTML='<div data-markdown-text-style="assistant-message"><div style="display:flex;flex-direction:column;width:600px"><h2>指标定义</h2><p>独立正文必须可编辑</p><div data-math-source="\\frac{3}{5}" data-display="true">公式占位</div><table><tr><td>原生表格</td></tr></table><div id="metric-cards" data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:400px;height:90px"><div data-d-component="grid-item"><div data-d-component="box" style="background:#eee;border-radius:8px;height:90px">指标一 60%</div></div><div data-d-component="grid-item"><div data-d-component="box" style="background:#eee;border-radius:8px;height:90px">指标二 30%</div></div></div><blockquote>独立结尾必须可编辑</blockquote></div></div>';document.body.append(root);
    try{const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0].id==='metric-cards','Whole reply captured instead of tight card group');const result=await CFBCharts.snapshot(root,{media});const converted=await CFB.prepare(CFB.cloneAnswer(root,{snapshots:result.snapshots}),{media});const copy=document.createElement('div');copy.innerHTML=converted.html;assert(copy.querySelector('h2')?.textContent==='指标定义'&&copy.querySelector('blockquote')?.textContent.includes('独立结尾'),'Native headings or prose lost');assert(copy.querySelector('table')&&copy.querySelectorAll('img').length===1,'Table rasterized or cards split');assert(converted.stats.formulas===1&&converted.html.includes('\\frac{3}{5}'),'Native formula lost into screenshot');}finally{root.remove();}
  });
  await check('没有代码块的正文加流程图也仅截取流程区域',async()=>{
    const root=document.createElement('div');root.style.cssText='display:flex;flex-direction:column;width:600px';root.innerHTML='<h2>流程之前</h2><p>正文</p><div id="tight-flow" data-d-component="box" data-d-has-border style="width:400px;height:180px"><div data-d-component="box">输入</div><div data-d-component="row"><svg data-d-component="icon" width="16" height="16"></svg></div><div data-d-component="box">输出</div></div><p>流程之后</p>';document.body.append(root);
    try{const roots=CFBCharts.diagramRoots(root);assert(roots.length===1&&roots[0].id==='tight-flow','Flex prose wrapper mistaken for semantic flow');}finally{root.remove();}
  });
  await check('卡片内 KaTeX 分式只渲染一次且不依赖源页面定位样式',async()=>{
    const root=document.createElement('div');root.innerHTML='<div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr;width:400px;height:100px"><div data-d-component="grid-item"><div data-d-component="box"><span data-math-source="\\frac{3}{5}"><span class="katex"><span class="katex-mathml">不可见 MathML</span><span class="katex-html">重叠分式</span></span></span></div></div><div data-d-component="grid-item"><div data-d-component="box">另一个指标</div></div></div>';document.body.append(root);
    try{let formulaCalls=0;const result=await CFBCharts.snapshot(root,{media:async payload=>{if(payload.formula){formulaCalls++;assert(payload.src==='\\frac{3}{5}','Formula source wrong');return {dataUrl:png,displayWidth:20,displayHeight:35};}assert(payload.diagram,'Wrong media mode');assert(!payload.src.includes('不可见 MathML')&&!payload.src.includes('重叠分式')&&!payload.src.includes('<math'),'Duplicate or unpositioned formula leaked');assert(payload.src.includes(png),'Rendered formula missing');return {dataUrl:png,displayWidth:400,displayHeight:100};}});assert(formulaCalls===1&&result.snapshots.size===1&&!result.warnings.length,'Formula screenshot failed');}finally{root.remove();}
  });
  await check('单根满宽分割线和有色文字栏保持可编辑',async()=>{
    for(const content of ['','<p>有色栏内的普通正文必须可编辑。</p>']){
      const root=document.createElement('div');root.innerHTML='<div data-d-component="card" style="width:500px;display:flex;flex-direction:column"><div data-d-component="box"><h2>普通章节</h2><p>章节说明</p></div><div data-d-component="box" style="width:100%;height:'+(content?'40':'4')+'px;background:#ccc">'+content+'</div></div>';document.body.append(root);
      try{assert(!CFBCharts.diagramRoots(root).length,'Divider or prose bar was rasterized');const warnings=[],result=await CFB.prepare(CFB.cloneAnswer(root,{warnings}),{media});assert(!warnings.length&&result.html.includes('<h2'),'Ordinary divider caused a loss warning or demoted a real chapter');}finally{root.remove();}
    }
  });
  await check('满宽零宽分布和全部窄条按组识别，支持渐变与非 div 条形',async()=>{
    for(const values of [[100,0],[1,2,3]]){
      const root=document.createElement('div');root.setAttribute('data-d-component','card');root.style.cssText='width:500px;display:flex;flex-direction:column';
      root.innerHTML=values.map((n,i)=>'<div data-d-component="row"><h3 data-d-component="title">类别'+i+'</h3><div data-d-component="box"><span style="display:block;width:'+n+'%;height:12px;background:linear-gradient(to right,red,blue)"></span><p>'+n+'%</p></div></div>').join('');document.body.append(root);
      try{assert(CFBCharts.diagramRoots(root)[0]===root,'Grouped bars missed or fragmented');}finally{root.remove();}
    }
  });
  await check('未知组件降级保留控件值并告警，展示数字不进入目录',async()=>{
    const root=document.createElement('div');root.innerHTML='<h2>真实章节</h2><div data-d-component="future-widget"><h1 data-d-component="title">256</h1><div style="width:80px;height:10px;background:red"></div><span role="slider" aria-label="旋转角度" aria-valuenow="51"></span><button role="radio" aria-checked="true">高清</button><input type="range" aria-label="强度" value="8"></div>';document.body.append(root);
    try{const warnings=[],copy=CFB.cloneAnswer(root,{warnings}),result=await CFB.prepare(copy,{media}),output=document.createElement('div');output.innerHTML=result.html;
      assert(warnings.some(w=>w.includes('视觉组件')),'Unknown component silently degraded');assert(!output.querySelector('h1')&&output.querySelector('h2')?.textContent==='真实章节','Display title polluted outline');
      assert(result.text.includes('256')&&result.text.includes('旋转角度：51')&&result.text.includes('高清，已选')&&result.text.includes('强度：8'),'Current control state lost');assert(!output.querySelector('button,input,[role="slider"]'),'Live controls leaked');
    }finally{root.remove();}
  });
  await check('局部 Chart 占位符不会被另一张图片抑制警告',async()=>{
    const result=await CFB.prepare('<p>Chart</p><p>其他插图</p><img src="'+png+'">',{media});assert(result.warnings.some(w=>w.includes('占位符')),'Unrelated image hid a missing-chart warning');
  });
  await check('SVG 本页引用保留路径、位移并拒绝循环引用',()=>{
    const root=document.createElement('div');root.innerHTML='<svg width="200" height="90"><defs><path id="use-path-test" d="M0 0H20V20H0Z" fill="red"/></defs><use href="#use-path-test" x="30" y="15"/></svg>';document.body.append(root);
    try{const copy=CFBCharts.svgWithStyles(root.querySelector('svg'));assert(!copy.querySelector('use')&&copy.querySelector('g[transform*="30 15"] path')?.getAttribute('fill')==='red','Referenced path or offset lost');
      root.querySelector('defs').innerHTML='<g id="cycle-test"><use href="#cycle-test"/></g>';root.querySelector('svg > use').setAttribute('href','#cycle-test');let error;try{CFBCharts.svgWithStyles(root.querySelector('svg'));}catch(e){error=e;}assert(error?.message.includes('循环'),'SVG cycle was not bounded');
    }finally{root.remove();}
  });
  globalThis.TEST_RESULTS=results;document.getElementById('results').textContent=JSON.stringify(results,null,2);
})();
