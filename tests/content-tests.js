'use strict';
(async()=>{
  const results=[],assert=(condition,message)=>{if(!condition)throw new Error(message);};
  async function check(name,run){try{await run();results.push({name,passed:true});}catch(error){results.push({name,passed:false,error:error.message});}}
  function fixture(html){const root=document.createElement('main');root.innerHTML=html;document.body.append(root);return root;}
  async function copy(root,selector='button[data-testid="copy-turn-action-button"]'){
    globalThis.CFB_TEST_COPY=null;CFB_TEST_MEDIA.length=0;
    root.querySelector(selector).click();
    for(let i=0;!globalThis.CFB_TEST_COPY&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,20));
    assert(CFB_TEST_COPY,'Copy did not produce a result');return CFB_TEST_COPY;
  }
  const action='<button data-testid="copy-turn-action-button" aria-label="复制">复制</button>';
  const card='<div data-d-component="card" style="width:500px;padding:12px;border:1px solid #ccc"><div data-d-component="grid" style="display:grid;grid-template-columns:1fr 1fr"><div data-d-component="grid-item"><span data-d-component="caption">指标甲</span><h1 data-d-component="title">91%</h1></div><div data-d-component="grid-item"><span data-d-component="caption">指标乙</span><h1 data-d-component="title">9%</h1></div></div></div>';
  await check('单条和整段采集均包含多段正式正文与正文外卡片，顺序一致',async()=>{
    const root=fixture('<article data-turn-key="multi"><div data-turn="assistant"><div data-markdown-text-style="assistant-message"><p>第一段正文</p></div>'+card+'<div data-markdown-text-style="assistant-message"><p>第二段正文</p></div></div>'+action+'</article>');
    try{
      const messages=CFBConversation.messages(root);assert(messages.length===1&&messages[0].parts.length===3,'Conversation omitted a segment or external card');
      const result=await copy(root),output=document.createElement('div');output.innerHTML=result.html;
      assert(result.text.includes('第一段正文')&&result.text.includes('第二段正文')&&output.querySelectorAll('img').length===1,'Single copy omitted text or card');
      assert(output.innerHTML.indexOf('第一段正文')<output.innerHTML.indexOf('<img')&&output.innerHTML.indexOf('<img')<output.innerHTML.indexOf('第二段正文'),'Parts out of source order');
      assert(CFB_TEST_MEDIA.some(payload=>payload.diagram&&payload.src.includes('指标甲')&&payload.src.includes('指标乙')),'Wrong diagram captured');
    }finally{root.remove();}
  });
  await check('混合用户助手轮次不复制提问、思考或状态，只收正式分段',async()=>{
    const root=fixture('<article data-turn-key="mixed"><div data-turn="user"><p>用户提问不得混入</p>'+card+'</div><div role="status">生成状态不得混入</div><details><summary>思考详情</summary>思考内容不得混入</details><div data-turn="assistant"><div data-markdown-text-style="assistant-message"><p>正文甲</p></div>'+card+'<div data-markdown-text-style="assistant-message"><p>正文乙</p></div></div>'+action+'</article>');
    try{const result=await copy(root);assert(result.text.includes('正文甲')&&result.text.includes('正文乙'),'Assistant segments omitted');assert(!/不得混入/.test(result.html),'Prompt or status leaked');assert(result.stats.diagrams===1,'User card captured into assistant response');}finally{root.remove();}
  });
  await check('同一轮多个独立助手消息只复制按钮所属消息',async()=>{
    const root=fixture('<article data-turn-key="owners"><div data-message-author-role="assistant" data-message-id="a"><p>答复甲</p>'+action+'</div><div data-message-author-role="assistant" data-message-id="b"><p>答复乙</p>'+action+'</div></article>');
    try{const result=await copy(root);assert(result.text==='答复甲','Neighboring assistant message leaked');}finally{root.remove();}
  });
  await check('单条复制保留附件名称并说明文件没有打包',async()=>{
    const root=fixture('<article data-turn-key="file"><div data-turn="assistant"><div data-markdown-text-style="assistant-message"><p>附件说明</p></div><button>report.pdf</button></div>'+action+'</article>');
    try{const result=await copy(root);assert(result.text.includes('report.pdf')&&result.warnings.some(w=>w.includes('仅保存名称')),'Attachment name or limitation omitted');}finally{root.remove();}
  });
  await check('代码与表格的局部复制保持范围，不带入其他正文和附件',async()=>{
    const root=fixture('<article data-turn-key="local"><div data-turn="assistant"><div data-markdown-text-style="assistant-message"><p>范围外正文</p><div data-code-block><div data-markdown-copy="exclude"><span>Python</span><button id="code-copy" aria-label="复制代码">复制代码</button></div><div data-code-block-source><code>  print(1)\n</code></div></div><div class="tableContainer"><button id="table-copy" aria-label="复制表格">复制表格</button><table><tr><td>表格内容</td></tr></table></div></div><button>other.pdf</button></div>'+action+'</article>');
    try{let result=await copy(root,'#code-copy');assert(result.text==='  print(1)\n'&&!result.html.includes('范围外正文')&&!result.html.includes('other.pdf'),'Code selection widened');result=await copy(root,'#table-copy');assert(result.html.includes('<table')&&result.text.includes('表格内容')&&!result.html.includes('范围外正文')&&!result.html.includes('other.pdf'),'Table selection widened');}finally{root.remove();}
  });
  await check('卡片媒体失败后保留指标文字，警告且不产生指标标题',async()=>{
    const root=fixture('<article data-turn-key="failure"><div data-turn="assistant"><div data-markdown-text-style="assistant-message"><h2>正常章节</h2>'+card+'</div></div>'+action+'</article>');
    globalThis.CFB_TEST_FAIL_MEDIA=true;
    try{const result=await copy(root),output=document.createElement('div');output.innerHTML=result.html;assert(result.text.includes('91%')&&result.text.includes('指标甲'),'Fallback values lost');assert(result.warnings.some(w=>w.includes('测试媒体不可用'))&&!output.querySelector('h1')&&output.querySelector('h2')?.textContent==='正常章节','Failed card silently became outline headings');}finally{CFB_TEST_FAIL_MEDIA=false;root.remove();}
  });
  await check('没有助手 owner 标记时按正式分段合并，仍排除用户与状态',async()=>{
    const root=fixture('<article data-turn-key="no-owner"><div data-message-author-role="user">范围外提问</div><div role="status">范围外状态</div><div data-markdown-text-style="assistant-message"><p>无 owner 正文一</p></div>'+card+'<div data-markdown-text-style="assistant-message"><p>无 owner 正文二</p></div>'+action+'</article>');
    try{const messages=CFBConversation.messages(root);assert(messages.length===2&&messages[1].parts.length===3,'Unowned reply fragmented');const result=await copy(root);assert(result.text.includes('无 owner 正文一')&&result.text.includes('无 owner 正文二')&&!result.text.includes('范围外')&&result.stats.diagrams===1,'Unowned copy scope differs');}finally{root.remove();}
  });
  await check('多 owner 轮次中旧格式回复的复制按钮不混入后续标记回复',async()=>{
    const root=fixture('<article data-turn="assistant" data-turn-key="multiple"><div data-message-author-role="assistant" data-message-id="legacy"><div data-message-content><div class="markdown">旧回复正文</div></div>'+action+'</div><div data-chatgpt-selection-message-id="modern"><div data-markdown-text-style="assistant-message">后续回复正文</div>'+action+'</div></article>');
    try{const result=await copy(root);assert(result.text==='旧回复正文','Owner boundary crossed by legacy copy');}finally{root.remove();}
  });
  globalThis.TEST_RESULTS=results;document.getElementById('results').textContent=JSON.stringify(results,null,2);
})();
