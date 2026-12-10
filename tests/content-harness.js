'use strict';
globalThis.CFB_TEST_MEDIA=[];
globalThis.CFB_TEST_FAIL_MEDIA=false;
const testPNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cOZkAAAAASUVORK5CYII=';
globalThis.chrome={
  storage:{local:{get:async defaults=>defaults,set:async()=>{}},onChanged:{addListener(){}}},
  runtime:{getManifest:()=>({version:'test'}),onMessage:{addListener(){},removeListener(){}},sendMessage:async message=>{
    CFB_TEST_MEDIA.push(message.payload);
    return CFB_TEST_FAIL_MEDIA?{ok:false,error:'测试媒体不可用'}:{ok:true,result:{dataUrl:testPNG,width:100,height:50,displayWidth:100,displayHeight:50}};
  }}};
globalThis.CFB=Object.freeze({...CFB,writeClipboard:async result=>{globalThis.CFB_TEST_COPY=result;}});
