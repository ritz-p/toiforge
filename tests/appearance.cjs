const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const luminance=rgb=>{
  const values=rgb.match(/\d+/g).slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return values[0]*.2126+values[1]*.7152+values[2]*.0722;
};
(async()=>{
 const browser=await chromium.launch();
 try {
  for(const colorScheme of ["light","dark"]){
   const page=await browser.newPage({viewport:{width:360,height:720},colorScheme});
   await page.goto(process.env.URL);
   await page.waitForSelector("#today button");
   const colors=await page.evaluate(()=>{
     const pair=node=>[getComputedStyle(node).color,getComputedStyle(node).backgroundColor];
     const group=document.createElement("div");
     group.className="category-options";
     group.innerHTML='<input type="radio" checked><span>選択中</span>';
     document.getElementById("child-picks").append(group);
     const result=[pair(document.body),pair(document.querySelector("#today .primary")),pair(group.lastChild)];
     const evidence=document.createElement("div");
     evidence.className="source-row evidence";
     evidence.innerHTML='<code><b class="keyword">if</b><b class="literal">1</b><b class="alert-token">error</b></code>';
     document.body.append(evidence);
     for(const token of evidence.querySelectorAll("b"))result.push([getComputedStyle(token).color,getComputedStyle(evidence).backgroundColor]);
     evidence.remove();
     group.remove();
     return result;
   });
   for(const pair of colors){
     const [a,b]=pair.map(luminance).sort((a,b)=>a-b);
     assert((b+.05)/(a+.05)>=4.5,JSON.stringify(pair));
   }
   assert.equal(luminance(colors[0][1])<.2,colorScheme==="dark");
   const action=page.locator("#today .primary");
   assert.match(await action.ariaSnapshot(),/button.*問/);
   await action.focus();
   await page.keyboard.press("Enter");
   await page.waitForSelector("#quiz .prompt");
   await page.evaluate(()=>{
     const chart=trendChart({title:"待ち時間",body:"A | 1\nB | 4\nC | 2"});
     chart.style.width="320px";
     document.body.replaceChildren(chart);
   });
   const snapshot=await page.getByRole("table").ariaSnapshot();
   assert.match(snapshot,/A.*B.*C/);
   assert.match(snapshot,/1.*4.*2/);
   // Sample the rendered chart at its three expected markers and in the empty quadrants.
   const svg=page.locator(".trend svg");
   const png=await svg.screenshot();
   const markers=await page.evaluate(async encoded=>{
     const img=new Image();
     img.src="data:image/png;base64,"+encoded;
     await img.decode();
     const ctx=document.createElement("canvas").getContext("2d");
     ctx.canvas.width=320;ctx.canvas.height=152;
     ctx.drawImage(img,0,0,320,152);
     const pixel=(x,y)=>ctx.getImageData(x,y,1,1).data;
     const bg=pixel(1,1);
     return [[16,106],[160,16],[304,76],[16,16],[304,16]].map(([x,y])=>
       pixel(x,y).some((v,i)=>Math.abs(v-bg[i])>60));
   },png.toString("base64"));
   assert.deepEqual(markers,[true,true,true,false,false]);
   await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
