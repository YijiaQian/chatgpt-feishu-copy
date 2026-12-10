/* SPDX-License-Identifier: MIT */
(() => {
  'use strict';
  const candidates='.recharts-wrapper,.js-plotly-plot,.vega-embed,[data-chart],[data-testid*="chart"],.chart-container,[role="graphics-document"]';
  const codeContainers='pre,code,[data-code-block],[data-code-block-source],[data-markdown-copy="code-block"]';
  const messageContainers='[data-markdown-text-style],[data-chatgpt-selection-message-id],[data-message-author-role]';
  const framedCards='[data-d-component="box"][data-d-has-border],[data-d-component="card"]';
  function visualCard(node,depth=0){
    if(node.matches(messageContainers)||!node.matches('div,section,figure'))return false;
    const rect=node.getBoundingClientRect();if(rect.width<100||rect.height<40)return false;
    const style=getComputedStyle(node);
    const border=['borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].some(p=>parseFloat(style[p])>0);
    const background=style.backgroundColor!=='transparent'&&!/rgba\([^)]*,\s*0\s*\)$/.test(style.backgroundColor);
    if((border||background&&parseFloat(style.borderRadius)>0)&&node.textContent.trim())return true;
    // Layout libraries often add one transparent grid-item wrapper per card.
    return depth<2&&node.children.length===1&&[...node.childNodes].every(n=>n.nodeType!==Node.TEXT_NODE||!n.textContent.trim())&&node.firstElementChild.matches('div,section,figure')&&visualCard(node.firstElementChild,depth+1);
  }
  function metricGrid(node){
    if(!node.matches('[data-d-component="grid"]'))return false;
    const items=[...node.children].filter(e=>getComputedStyle(e).display!=='none'&&!e.matches('[data-cfb-ui],script,style'));
    // New metric grids use captions and display headings without bordered boxes.
    return items.length>=2&&items.every(e=>e.matches('[data-d-component="grid-item"]')&&e.querySelector(':scope > [data-d-component="caption"]')&&e.querySelector(':scope > [data-d-component="title"]'));
  }
  function proportionalBar(node){
    const width=node.style.width.trim();
    if(!/^\d+(?:\.\d+)?%$/.test(width)||parseFloat(width)>100||node.textContent.trim().length>24||node.querySelector('p,div,section,table,ul,ol,h1,h2,h3,h4,h5,h6'))return false;
    const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
    const height=rect.height||parseFloat(style.height);
    return height>=4&&height<=48&&style.display!=='none'&&style.visibility!=='hidden'&&hasFill(style);
  }
  function hasFill(style){
    return /gradient\(/i.test(style.backgroundImage)||style.backgroundColor!=='transparent'&&!/rgba\([^)]*,\s*0\s*\)$/.test(style.backgroundColor);
  }
  function proportionalGroup(node){
    const bars=[...node.querySelectorAll('[style]')].filter(proportionalBar);
    // Single full-width dividers and tiny legend markers are ordinary layout.
    // Zero-width entries still establish a distribution such as [100%, 0%].
    return bars.length>=2&&bars.some(e=>parseFloat(e.style.width)>0)&&bars.some(e=>parseFloat(e.style.width)<100);
  }
  function diagramRoots(root){
    const selector='div,section,figure,'+framedCards+',[data-d-component="row"],[data-d-component="grid"]';
    const nodes=[...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll(selector)].filter(node=>{
      if(node.matches(messageContainers)||node.closest(codeContainers+',table,button,.katex,[data-cfb-ui]')||node.querySelector(candidates+',pre,[data-code-block]'))return false;
      const semantic=node.matches(framedCards+',[data-d-component="row"],[data-d-component="grid"]');
      const widget=node.matches(framedCards)&&node.querySelector('[data-d-component="radio-group"],[data-d-component="slider"]');
      const summary=node.matches(framedCards)&&[...node.querySelectorAll(':scope > [data-d-component="grid"]')].some(grid=>node.matches('[data-d-component="box"]')||metricGrid(grid))&&!node.querySelector('table');
      const layout=/^(?:inline-)?(?:grid|flex)$/.test(getComputedStyle(node).display);
      if(!semantic&&!layout)return false;
      const rect=node.getBoundingClientRect();
      if(rect.width<100||rect.height<45||rect.width*rect.height>8_000_000||node.querySelectorAll('*').length>600)return false;
      const boxes=node.querySelectorAll('[data-d-component="box"]');
      const connectors=node.querySelectorAll('svg[data-d-component="icon"]');
      // Relative filled bars also occur without clipping or chart-library tags.
      // Detect their geometry so category headings and legends stay together.
      const hasBars=node.querySelector('[data-d-has-height][data-d-clip]')||proportionalGroup(node);
      const panels=node.querySelectorAll(':scope > [data-d-component="grid-item"],:scope > [data-d-component="box"]');
      const cards=node.matches('[data-d-component="grid"],[data-d-component="row"]')&&panels.length>=2;
      // A prose renderer can itself be flex/grid and contain diagrams anywhere
      // below it. Only a tight group of direct card panels qualifies here.
      const children=[...node.children].filter(e=>getComputedStyle(e).display!=='none'&&!e.matches('[data-cfb-ui],script,style'));
      // An icon beside one prose panel is explanatory text, not a diagram.
      // Keep it editable instead of rasterizing long lines into a tight image.
      if(node.matches('[data-d-component="row"]')&&children.length===2&&children.filter(e=>e.textContent.trim()).length===1&&children.some(e=>!e.textContent.trim()&&e.querySelector('svg[data-d-component="icon"]')&&!e.querySelector('img')))return false;
      const styledCards=layout&&children.length>=2&&children.every(e=>visualCard(e))&&[...node.childNodes].every(n=>n.nodeType!==Node.TEXT_NODE||!n.textContent.trim());
      return Boolean(widget||summary)||metricGrid(node)||styledCards||semantic&&boxes.length>=2&&(connectors.length>=1||hasBars||cards);
    });
    return nodes.filter(node=>!nodes.some(parent=>parent!==node&&parent.contains(node)));
  }
  function fallbackRoots(root,{ignore=new Set()}={}){
    // Component names alone cannot distinguish prose from visuals. Use their
    // semantic descendants to notice information that plain HTML would lose.
    const retained=e=>![...ignore].some(parent=>parent===e||parent.contains(e));
    const nodes=[...(root.matches?.('[data-d-component]')?[root]:[]),...root.querySelectorAll('[data-d-component]')].filter(node=>{
      if(!retained(node))return false;
      if(node.matches(messageContainers)||node.closest(codeContainers+',table,button,.katex,[data-cfb-ui]')||node.querySelector('pre,table,[data-code-block]'))return false;
      if(node.matches('[data-d-component="title"],[data-d-component="caption"]'))return false;
      const controls=[node,...node.querySelectorAll('[role="slider"],[role="radio"],input,select')].some(e=>e.matches('[role="slider"],[role="radio"],input,select')&&retained(e));
      const shapes=[...node.querySelectorAll('[style]')].some(e=>{
        if(!retained(e)||e.textContent.trim()||e.children.length||e.matches('hr,[role="separator"]'))return false;
        const b=e.getBoundingClientRect(),parent=e.parentElement.getBoundingClientRect();
        if(b.height<=4&&b.width>=parent.width*0.9)return false;
        return b.width>=20&&b.height>=4&&(b.width>=b.height*2||b.width*b.height>=1600)&&getComputedStyle(e).visibility==='visible'&&hasFill(getComputedStyle(e));
      });
      const pseudo=[node,...node.querySelectorAll('*')].some(e=>retained(e)&&!e.closest('svg,.katex')&&['::before','::after'].some(kind=>Boolean(pseudoText(getComputedStyle(e,kind).content))));
      const metric=node.querySelector(':scope > [data-d-component="caption"]')&&node.querySelector(':scope > [data-d-component="title"]');
      return getComputedStyle(node).display!=='none'&&(controls||metricGrid(node)||metric||shapes||pseudo);
    });
    return nodes.filter(node=>!nodes.some(parent=>parent!==node&&parent.contains(node)));
  }
  function legacyColor(value){
    if(!/(?:oklab|oklch|lab|lch|color|color-mix)\(/i.test(value))return value;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');
    ctx.fillStyle=value;ctx.fillRect(0,0,1,1);const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
    return `rgba(${r},${g},${b},${a/255})`;
  }
  function compatibleColors(value){
    // A gradient/shadow is not itself a color. Convert each balanced color
    // function separately, including color-mix() with nested color functions.
    const pattern=/(?:oklab|oklch|lab|lch|color-mix|color)\(/ig;
    let match;
    while((match=pattern.exec(value))){
      let end=pattern.lastIndex,depth=1;
      while(end<value.length&&depth){if(value[end]==='(')depth++;if(value[end]===')')depth--;end++;}
      const rgb=legacyColor(value.slice(match.index,end));value=value.slice(0,match.index)+rgb+value.slice(end);pattern.lastIndex=match.index+rgb.length;
    }
    return value.replace(/\bin\s+(?:oklab|oklch|lab|lch|srgb(?:-linear)?|hsl|hwb)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?\s*/ig,'')
      .replace(/((?:linear|radial)-gradient\()\s*,/ig,'$1');
  }
  function pseudoText(content){
    if(!content||/^(?:none|normal)$/.test(content))return null;
    const strings=content.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g);
    if(!strings)return null;
    return strings.map(s=>s.slice(1,-1).replace(/\\([0-9a-f]{1,6})\s?|\\(.)/ig,(_m,hex,char)=>hex?String.fromCodePoint(Math.min(parseInt(hex,16)||0xfffd,0x10ffff)):char)).join('');
  }
  function expandUse(original,copy,seen=new Set()){
    const href=original.getAttribute('href')||original.getAttribute('xlink:href');
    if(!href?.startsWith('#'))throw new Error('SVG 引用不是本页图形，无法完整保留');
    if(seen.has(href)||seen.size>=8)throw new Error('SVG 引用循环或层级过深');
    const target=original.ownerDocument.getElementById(href.slice(1));
    if(!target||target.namespaceURI!=='http://www.w3.org/2000/svg')throw new Error('SVG 引用的图形尚未加载');
    const path=new Set(seen);path.add(href);
    const symbol=target.tagName.toLowerCase()==='symbol';
    const group=document.createElementNS('http://www.w3.org/2000/svg',symbol?'svg':'g');
    for(const attr of copy.attributes)if(!['href','xlink:href','id','x','y','width','height'].includes(attr.name))group.setAttribute(attr.name,attr.value);
    if(symbol){
      for(const attr of ['viewBox','preserveAspectRatio'])if(target.hasAttribute(attr))group.setAttribute(attr,target.getAttribute(attr));
      for(const attr of ['x','y','width','height'])if(original.hasAttribute(attr))group.setAttribute(attr,original.getAttribute(attr));
      group.append(...[...target.childNodes].map(n=>n.cloneNode(true)));
    }else{
      const x=original.getAttribute('x')||'0',y=original.getAttribute('y')||'0';
      group.setAttribute('transform',(original.getAttribute('transform')||'')+` translate(${x} ${y})`);group.append(target.cloneNode(true));
    }
    const refs=[...(target.matches('use')?[target]:[]),...target.querySelectorAll('use')];
    const copies=[...group.querySelectorAll('use')];
    refs.forEach((ref,i)=>expandUse(ref,copies[i],path));
    group.querySelectorAll('[id]').forEach(e=>e.removeAttribute('id'));
    copy.replaceWith(group);
  }
  function diagramHTML(node,images=new Map(),formulas=new Map()){
    const clone=node.cloneNode(true),source=[node,...node.querySelectorAll('*')],copies=[clone,...clone.querySelectorAll('*')];
    const properties=['display','position','top','right','bottom','left','transform','transform-origin','overflow','box-sizing','width','height','min-width','min-height','max-width','max-height','flex-direction','flex-wrap','flex-grow','flex-shrink','flex-basis','align-items','align-self','justify-content','gap','row-gap','column-gap','grid-template-columns','grid-template-rows','grid-column','grid-row','padding-top','padding-right','padding-bottom','padding-left','margin-top','margin-right','margin-bottom','margin-left',...['top','right','bottom','left'].flatMap(side=>['width','style','color'].map(part=>`border-${side}-${part}`)),'border-radius','background-color','background-image','background-size','background-position','background-repeat','background-origin','background-clip','box-shadow','color','font-family','font-size','font-weight','font-style','line-height','text-align','text-shadow','text-decoration','letter-spacing','white-space','word-break','overflow-wrap','vertical-align','object-fit','object-position','opacity','fill','stroke','stroke-width','fill-rule'];
    const applyStyle=(copy,style)=>{
      for(const property of properties){let value=style.getPropertyValue(property);if(value&&!/url\s*\(/i.test(value)){value=compatibleColors(value);copy.style.setProperty(property,value);}}
    };
    source.forEach((original,index)=>{
      let copy=copies[index];const style=getComputedStyle(original);
      if(original.matches('button[role="radio"]')&&!original.textContent.trim()){
        // A static snapshot carries the selected option without live controls or
        // CSS pseudo-elements, which are absent in the isolated renderer.
        const radio=document.createElement('span'),rect=original.getBoundingClientRect();
        radio.textContent=original.getAttribute('aria-checked')==='true'?'●':'○';
        radio.style.cssText=`display:inline-flex;align-items:center;justify-content:center;width:${rect.width}px;height:${rect.height}px;font-size:${Math.max(12,rect.height)}px;color:${legacyColor(style.color)};line-height:1`;
        copy.replaceWith(radio);return;
      }
      if(original.matches('button[role="radio"]')){
        // Segmented radios put the option label inside the button. Freeze that
        // label with its selected styles rather than replacing it with a dot.
        const label=document.createElement('span');label.textContent=original.textContent;
        copy.replaceWith(label);copy=label;
      }
      if(original.matches('input[type="range"],select')){
        const value=document.createElement('span');value.textContent=(original.getAttribute('aria-label')||'当前值')+'：'+(original.getAttribute('aria-valuetext')||original.selectedOptions?.[0]?.textContent||original.value);
        copy.replaceWith(value);return;
      }
      if(formulas.has(original)){
        const formula=formulas.get(original),img=document.createElement('img');
        img.src=formula.dataUrl;img.alt=formula.tex;img.width=formula.width;img.height=formula.height;
        img.style.cssText=formula.display?'display:block;margin:0 auto;max-width:100%;object-fit:contain':'display:inline-block;vertical-align:middle;max-width:100%;object-fit:contain';
        copy.replaceWith(img);return;
      }
      copy.removeAttribute('class');copy.removeAttribute('id');copy.removeAttribute('style');
      if(style.display==='none'||style.visibility==='hidden'||original.matches('button:not([role="radio"]),script,style,iframe,form,input,textarea,.sr-only,[data-cfb-ui],[data-d-component="favicon"]')){copy.remove();return;}
      applyStyle(copy,style);
      for(const pseudo of ['::before','::after']){
        const computed=getComputedStyle(original,pseudo),text=pseudoText(computed.content);
        if(text===null||computed.display==='none'||computed.visibility==='hidden')continue;
        const span=document.createElement('span');span.textContent=text;applyStyle(span,computed);
        pseudo==='::before'?copy.prepend(span):copy.append(span);
      }
      if(original.matches('svg')){const b=original.getBoundingClientRect();copy.setAttribute('width',Math.ceil(b.width));copy.setAttribute('height',Math.ceil(b.height));copy.setAttribute('xmlns','http://www.w3.org/2000/svg');}
      if(original.matches('img')&&images.has(original)){copy.setAttribute('src',images.get(original));copy.removeAttribute('srcset');}
      if(original.tagName.toLowerCase()==='use')expandUse(original,copy);
    });
    // Layout snapshots must never introduce new remote resource requests.
    clone.querySelectorAll('img').forEach(img=>{if(!/^data:image\/(png|jpeg|webp);base64,/i.test(img.getAttribute('src')||''))img.remove();});
    clone.querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
    return clone.outerHTML;
  }
  async function captureDiagram(node,media){
    if(!media)throw new Error('布局截图服务未连接，请刷新后重试');
    const rect=node.getBoundingClientRect();
    const images=new Map();
    for(const img of node.querySelectorAll('img')){
      const box=img.getBoundingClientRect();
      if(img.closest('[data-d-component="favicon"]')||getComputedStyle(img).visibility==='hidden'||!box.width)continue;
      const src=img.currentSrc||img.getAttribute('src')||'';
      if(/^data:image\/(png|jpeg|webp);base64,/i.test(src))continue;
      // Preserve real illustrations inside cards. A failed image falls back to
      // normal conversion with a warning instead of disappearing in a snapshot.
      if(!src)throw new Error('卡片内图片尚未加载');
      images.set(img,(await media({src,width:Math.ceil(box.width),height:Math.ceil(box.height)})).dataUrl);
    }
    // KaTeX's hidden MathML and positioned fraction layout cannot be flattened
    // into generic card styles. Render each formula once before the snapshot.
    const formulas=new Map(),selector=globalThis.CFB?.formulaSelector;
    if(selector)for(const math of [...node.querySelectorAll(selector)].filter(e=>!e.parentElement?.closest(selector))){
      const tex=CFB.texFrom(math);if(!tex)throw new Error('卡片公式缺少 LaTeX 源码');
      const display=math.getAttribute('data-display')==='true'||math.matches('.katex-display,[display="block"],[display="true"],.math-display')||Boolean(math.querySelector('.katex-display,math[display="block"]'));
      const rendered=await media({src:tex,formula:true,display}),scale=(parseFloat(getComputedStyle(math).fontSize)||16)/16;
      formulas.set(math,{dataUrl:rendered.dataUrl,tex,display,width:Math.ceil((rendered.displayWidth||rendered.width/3)*scale),height:Math.ceil((rendered.displayHeight||rendered.height/3)*scale)});
    }
    const result=await media({src:diagramHTML(node,images,formulas),diagram:true,width:Math.ceil(rect.width),height:Math.ceil(rect.height)});
    return {dataUrl:result.dataUrl,width:result.displayWidth,height:result.displayHeight,kind:'diagram',alt:'流程图与卡片示意图'};
  }
  function chartRoots(root){
    const nodes=new Set();
    for(const element of [...(root.matches?.(candidates)?[root]:[]),...root.querySelectorAll(candidates)]){
      if(element.closest(codeContainers+',.katex,mjx-container,math')||!element.querySelector('svg,canvas'))continue;
      const rect=element.getBoundingClientRect();if(rect.width>90&&rect.height>60)nodes.add(element);
    }
    for(const graphic of [...(root.matches?.('svg,canvas')?[root]:[]),...root.querySelectorAll('svg,canvas')]){
      if(graphic.closest(codeContainers+',.katex,mjx-container,math,button,[data-cfb-ui]'))continue;
      if([...nodes].some(n=>n.contains(graphic)))continue;
      const rect=graphic.getBoundingClientRect();
      if(rect.width>100&&rect.height>60)nodes.add(graphic);
    }
    return [...nodes].filter(n=>![...nodes].some(parent=>parent!==n&&parent.contains(n)));
  }
  function svgWithStyles(original){
    const clone=original.cloneNode(true),src=[original,...original.querySelectorAll('*')],dst=[clone,...clone.querySelectorAll('*')];
    const props=['fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','opacity','font-family','font-size','font-weight','font-style','text-anchor','dominant-baseline','visibility','display','color'];
    src.forEach((node,i)=>{
      const style=getComputedStyle(node);
      for(const property of props)dst[i].style.setProperty(property,style.getPropertyValue(property));
      if(node.tagName.toLowerCase()==='use')expandUse(node,dst[i]);
    });
    const rect=original.getBoundingClientRect();clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width',Math.ceil(rect.width));clone.setAttribute('height',Math.ceil(rect.height));
    return clone;
  }
  async function capture(node){
    const rect=node.getBoundingClientRect();
    if(rect.width*rect.height>8_000_000)throw new Error('图表过大，请单独复制');
    // Serialize only the chart. Cloning the whole ChatGPT document with a DOM
    // screenshot library is costly and can trigger layout/virtualization work.
    const padX=24,padY=12;
    const canvas=document.createElement('canvas');canvas.width=Math.ceil((rect.width+padX*2)*2);canvas.height=Math.ceil((rect.height+padY*2)*2);
    const ctx=canvas.getContext('2d');ctx.scale(2,2);ctx.fillStyle='#fff';ctx.fillRect(0,0,rect.width+padX*2,rect.height+padY*2);ctx.translate(padX,padY);
    const graphics=[...(node.matches('svg,canvas')?[node]:node.querySelectorAll('svg,canvas'))];
    for(const graphic of graphics){
      const box=graphic.getBoundingClientRect();if(!box.width||!box.height)continue;
      if(graphic.matches('canvas')){ctx.drawImage(graphic,box.x-rect.x,box.y-rect.y,box.width,box.height);continue;}
      const svg=svgWithStyles(graphic);
      const vb=graphic.viewBox?.baseVal;
      if(vb?.width&&vb?.height){
        const px=padX*vb.width/box.width,py=padY*vb.height/box.height;
        svg.setAttribute('viewBox',`${vb.x-px} ${vb.y-py} ${vb.width+2*px} ${vb.height+2*py}`);
      }
      svg.style.removeProperty('width');svg.style.removeProperty('height');svg.setAttribute('width',box.width+padX*2);svg.setAttribute('height',box.height+padY*2);
      const markup=DOMPurify.sanitize(new XMLSerializer().serializeToString(svg),{USE_PROFILES:{svg:true},FORBID_TAGS:['script','foreignObject','image'],FORBID_ATTR:['href','xlink:href']});
      const url=URL.createObjectURL(new Blob([markup],{type:'image/svg+xml;charset=utf-8'}));
      try{
        const image=new Image();await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('SVG 图表解码超时')),10000);image.onload=()=>{clearTimeout(timer);resolve();};image.onerror=()=>{clearTimeout(timer);reject(new Error('SVG 图表无法解码'));};image.src=url;});
        ctx.drawImage(image,box.x-rect.x-padX,box.y-rect.y-padY,box.width+padX*2,box.height+padY*2);
      }finally{URL.revokeObjectURL(url);}
    }
    // Recharts legends live in HTML outside the SVG. Preserve their markers and
    // text at their measured positions instead of dropping the clickable labels.
    for(const marker of node.querySelectorAll('.Chart_LegendItemMarker,.recharts-legend-item .recharts-surface')){
      if(marker.matches('svg'))continue;
      const b=marker.getBoundingClientRect(),style=getComputedStyle(marker);ctx.fillStyle=style.backgroundColor;ctx.fillRect(b.x-rect.x,b.y-rect.y,b.width,b.height);
    }
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const text=walker.currentNode,parent=text.parentElement,value=text.nodeValue.trim();
      if(!value||parent.closest('svg,script,style,[aria-hidden="true"],.sr-only,.recharts-tooltip-wrapper,[role="tooltip"]')||parent.closest('button')&&!parent.closest('.recharts-legend-wrapper'))continue;
      const style=getComputedStyle(parent);if(style.display==='none'||style.visibility==='hidden')continue;
      const range=document.createRange();range.selectNodeContents(text);const b=range.getBoundingClientRect();if(!b.width||!b.height)continue;
      ctx.font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;ctx.fillStyle=style.color;ctx.textBaseline='middle';ctx.fillText(value,b.x-rect.x,b.y-rect.y+b.height/2);
    }
    const dataUrl=canvas.toDataURL('image/png');
    if(canvas.width<1||canvas.height<1||dataUrl.length<100)throw new Error('图表尚未加载，请展开后重试');
    return {dataUrl,width:Math.round(rect.width+padX*2),height:Math.round(rect.height+padY*2)};
  }
  async function snapshot(root,{media}={}){
    const snapshots=new Map(),warnings=[];
    for(const node of diagramRoots(root)){
      try{snapshots.set(node,await captureDiagram(node,media));}
      catch(error){warnings.push('流程或卡片布局截图失败：'+error.message);}
    }
    for(const node of chartRoots(root)){
      if([...snapshots.keys()].some(parent=>parent.contains(node)))continue;
      try{snapshots.set(node,await capture(node));}
      catch(error){warnings.push('交互图表截图失败：'+error.message);}
    }
    return {snapshots,warnings};
  }
  globalThis.CFBCharts=Object.freeze({chartRoots,diagramRoots,fallbackRoots,pseudoText,diagramHTML,svgWithStyles,capture,captureDiagram,snapshot});
})();
