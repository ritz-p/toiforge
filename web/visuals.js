// Keep the original code block when the input isn't supported.
function cidrFigure(d) {
  const figure = el("figure", undefined, "cidr");
  const caption = el("figcaption");
  caption.append(
    el("strong", d.address + "/" + d.bits),
    el("span", "全 " + d.count.toLocaleString("ja-JP") + " 個"),
  );
  const legend = el("div", undefined, "cidr-key");
  legend.append(
    el("span", "固定 " + d.bits + " ビット", "fixed"),
    el("span", "可変 " + (32 - d.bits) + " ビット", "variable"),
  );
  const controls = el("div", undefined, "cidr-controls");
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "ビット表示の切り替え");
  const octets = el("div", undefined, "octets");
  octets.setAttribute("role", "img");
  const status = el("span", undefined, "cidr-live");
  status.setAttribute("role", "status");
  const options = [
    ["指定値", d.address],
    ["マスク", d.mask],
    ["先頭", d.first],
    ["末尾", d.last],
  ];
  function select(label, value) {
    for (const b of controls.children)
      b.setAttribute("aria-pressed", String(b.textContent === label));
    octets.replaceChildren();
    const decimals = value.split(".");
    const bits = decimals
      .map((n) => Number(n).toString(2).padStart(8, "0"))
      .join("");
    for (let i = 0; i < 4; i++) {
      const group = el("div", undefined, "octet");
      const row = el("div");
      for (let j = i * 8; j < i * 8 + 8; j++) {
        const bit = el("span", bits[j], j < d.bits ? "fixed" : "variable");
        if (j === d.bits && j > 0) bit.classList.add("boundary");
        row.append(bit);
      }
      group.append(el("b", decimals[i]), row);
      octets.append(group);
    }
    const description =
      label +
      " " +
      value +
      "、固定部分 " +
      (bits.slice(0, d.bits) || "なし") +
      "、可変部分 " +
      (bits.slice(d.bits) || "なし");
    octets.setAttribute("aria-label", description);
    status.textContent = description;
  }
  for (const [label, value] of options) {
    const b = button(label, () => select(label, value));
    b.type = "button";
    controls.append(b);
  }
  select(...options[0]);
  const mask = el("div", undefined, "cidr-mask");
  mask.append(el("span", "マスク"), el("b", d.mask));
  const range = el("div", undefined, "cidr-range");
  const track = el("div", undefined, "cidr-track");
  track.setAttribute("aria-hidden", "true");
  const marker = el("span");
  marker.style.left =
    (d.count === 1 ? 50 : (100 * d.offset) / (d.count - 1)) + "%";
  track.append(marker);
  const ends = el("div", undefined, "cidr-ends");
  for (const [label, value] of options.slice(2)) {
    const end = el("div");
    end.append(el("span", label), el("b", value));
    ends.append(end);
  }
  range.append(el("div", "範囲内の指定値　" + d.address), track, ends);
  figure.append(caption, legend, controls, octets, status, mask, range);
  if (d.parts) {
    const bits = d.parts[0].bits;
    figure.append(
      el(
        "strong",
        "/" + d.bits + " を " + d.parts.length + " 個の /" + bits + " に分割",
      ),
    );
    const list = el("div", undefined, "cidr-parts");
    for (const part of d.parts) {
      const row = el("div");
      const code = el("b", part.label);
      code.setAttribute("aria-label", "追加するビット " + part.label);
      row.append(code, el("span", part.first + " 〜 " + part.last));
      list.append(row);
    }
    figure.append(list);
  }
  if (d.routes) {
    figure.append(el("strong", "宛先に一致する経路を比較"));
    for (const r of d.routes) {
      const best = r.prefix === d.first + "/" + d.bits;
      const row = el("div", undefined, "cidr-route" + (best ? " chosen" : ""));
      row.append(
        el("b", r.prefix),
        el("span", best ? "最長一致" : r.matches ? "一致" : "不一致"),
      );
      figure.append(row);
    }
  }
  return figure;
}

// Each line stays meaningful in the unenhanced code block, too.
function studyFigure(code) {
  const [title, ...lines] = code.textContent.trim().split(/\r?\n/);
  const flow = code.classList.contains("language-flow");
  const figure = el("figure", undefined, flow ? "flow" : "parts");
  if (!title.trim() || !lines.length) return;
  const list = el("ol");
  list.setAttribute("role", "list");
  for (const line of lines) {
    const fields = line.split(" | ").map((s) => s.trim());
    if (fields.length !== 3 || fields.some((s) => !s)) return;
    const [label, value, note] = fields;
    const item = el("li");
    item.append(el("b", label));
    if (flow) {
      const ends = value.split(" -> ").map((s) => s.trim());
      if (ends.length !== 2 || ends.some((s) => !s)) return;
      const edge = el("div", undefined, "edge");
      const arrow = el("span", "→", "edge-arrow");
      arrow.setAttribute("aria-hidden", "true");
      edge.append(
        el("span", ends[0]),
        arrow,
        el("span", "から", "direction"),
        el("span", ends[1]),
        el("span", "へ", "direction"),
      );
      item.append(edge);
    } else item.append(el("strong", value));
    item.append(el("div", note, "figure-note"));
    list.append(item);
  }
  figure.append(el("figcaption", title), list);
  return figure;
}

// Diagram source remains readable when a renderer cannot handle it.
function visualField(tag, value) {
  const focus = value.startsWith("! ");
  const field = el(tag, focus ? value.slice(2) : value);
  if (focus) {
    field.className = "visual-focus";
    field.prepend(el("span", "注目：", "direction"));
  }
  return field;
}

function visualArray(rows) {
  const list = el("ol");
  list.setAttribute("role", "list");
  for (const fields of rows) {
    if (fields.length !== 3) return;
    const [index, value, note] = fields;
    const item = el("li");
    item.append(el("span", index), visualField("strong", value), el("span", note));
    list.append(item);
  }
  return list;
}

function visualState([headers, ...steps]) {
  if (headers.length < 2 || !steps.length) return;
  const list = el("ol");
  list.setAttribute("role", "list");
  for (const [action, ...values] of steps) {
    if (values.length !== headers.length - 1) return;
    const item = el("li");
    const fields = el("dl");
    values.forEach((value, i) => {
      const cell = el("div");
      cell.append(el("dt", headers[i + 1]), visualField("dd", value));
      fields.append(cell);
    });
    item.append(el("b", headers[0] + " " + (list.children.length + 1) + " · " + action), fields);
    list.append(item);
  }
  return list;
}

function visualTable([headers, ...rows]) {
  if (headers.length < 2 || headers.length > 4 || !rows.length) return;
  const table = el("table");
  const head = table.createTHead().insertRow();
  for (const name of headers) {
    const th = el("th", name);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const fields of rows) {
    if (fields.length !== headers.length) return;
    const tr = body.insertRow();
    for (const field of fields) tr.append(visualField("td", field));
  }
  return table;
}

function visualGraph(rows) {
  const list = el("ul");
  list.setAttribute("role", "list");
  for (const row of rows) {
    if (row.length !== 2) return;
    const [edge, note] = row;
    const ends = edge.split(" -> ");
    if (ends.length !== 2) return;
    const groups = ends.map(side => side.split(" + ").map(v => v.trim()));
    if (groups.every(group => group.length > 1) ||
        groups.some(group => group.some(v => !v || v === "!"))) return;
    const item = el("li");
    const link = el("div", undefined, "visual-link");
    for (const [i, group] of groups.entries()) {
      if (i) {
        const arrow = el("span", "→");
        link.append(arrow);
      }
      const column = el("div");
      for (const name of group) column.append(visualField("span", name));
      link.append(column);
    }
    const label = name => name.replace(/^! /, "注目：");
    const description = el("span", groups[0].map(label).join("、") + " から " +
      groups[1].map(label).join("、") + " へ。", "direction");
    link.setAttribute("aria-hidden", "true");
    item.append(link, description, el("div", note, "figure-note"));
    list.append(item);
  }
  return list;
}

function visualTree(rows) {
  const root = el("ul");
  const path = [];
  for (const fields of rows) {
    if (fields.length > 2) return;
    const match = /^(-{1,6}) (.+)$/.exec(fields[0]);
    if (!match || !match[2].trim() || match[2].trim() === "!") return;
    const depth = match[1].length;
    if (depth > path.length + 1 || (depth === 1 && root.children.length)) return;
    let list = root;
    if (depth > 1) {
      const parent = path[depth - 2];
      list = parent.querySelector(":scope > ul");
      if (!list) {
        list = el("ul");
        parent.append(list);
      }
    }
    list.setAttribute("role", "list");
    const item = el("li");
    item.append(visualField("b", match[2].trim()));
    if (fields.length === 2) item.append(el("div", fields[1], "figure-note"));
    list.append(item);
    path.length = depth - 1;
    path.push(item);
  }
  return root;
}

// All fields are plain text. Invalid data leaves the original Markdown visible.
const lessonKinds = ["timespan","messages","topology","memory","setmap","queryplan","rangeplot","beforeafter","codesteps"];
function lessonBody(kind, rows) {
  if (!rows.length || rows.length>40 ||
      rows.some(row=>row.length!==3 || row.some(v=>!v))) return;
  const list=el("ol",undefined,"lesson-rows");
  list.setAttribute("role","list");
  const number=s=>/^-?\d+(?:\.\d+)?$/.test(s) && Math.abs(Number(s))<=1e12;
  const names=[...new Set(rows.flatMap(([a,b])=>[a,b]))];
  if (kind==="messages") {
    if (names.length>6 || rows.some(([a,b])=>a===b)) return;
    const header=el("li",undefined,"lane-head");
    for (const name of names) header.append(el("b",name));
    list.append(header);
  }
  if (kind==="queryplan") {
    const tree=visualTree(rows.map(([node,time,detail])=>[node,time+" · "+detail]));
    if (tree) tree.classList.add("plan-tree");
    return tree;
  }
  if (kind==="rangeplot") {
    if(rows.length<2 || !rows.some(r=>r[2]==="in") ||
       rows.some(([,v,flag])=>!number(v) || !["in","out"].includes(flag))) return;
    const graph=trendChart({title:"",body:rows.map(([name,v])=>name+" | "+v).join("\n")});
    const svg=graph.querySelector("svg");
    const included=el("tr");
    const circles=svg.querySelectorAll("circle");
    rows.forEach(([,v,flag],i)=>{
      const on=flag==="in";
      included.append(el("td",on?"対象":"対象外",on?"range-in":""));
      const pt=circles[i];
      pt.setAttribute("r",on?5:3);
      pt.setAttribute("fill",on?"currentColor":"white");
      pt.setAttribute("stroke","currentColor");
      if(on) {
        const strip=document.createElementNS("http://www.w3.org/2000/svg","rect");
        const w=Math.min(28,288/(rows.length-1));
        strip.setAttribute("x",Number(pt.getAttribute("cx"))-w/2);
        strip.setAttribute("width",w);
        strip.setAttribute("height","152");
        strip.setAttribute("fill","currentColor");
        strip.setAttribute("opacity",".13");
        svg.prepend(strip);
      }
    });
    graph.querySelector("table").append(included);
    const plot=el("div",undefined,"trend");
    plot.append(svg,graph.querySelector("div"));
    return plot;
  }
  let min,max;
  if(kind==="timespan") {
    if(rows.some(([,a,b])=>!number(a)||!number(b)||Number(a)>=Number(b))) return;
    min=Math.min(...rows.map(r=>Number(r[1])));
    max=Math.max(...rows.map(r=>Number(r[2])));
  }
  for(const [a,b,c] of rows) {
    const item=el("li");
    if(kind==="timespan") {
      const rail=el("div",undefined,"time-rail"),bar=el("div");
      bar.style.marginLeft=100*(Number(b)-min)/(max-min)+"%";
      bar.style.width=100*(Number(c)-Number(b))/(max-min)+"%";
      rail.append(bar);
      item.append(el("b",a),rail,el("span",b+" 〜 "+c));
    } else if(kind==="messages") {
      const x=names.indexOf(a),y=names.indexOf(b);
      const line=el("div",undefined,"lane");
      for(const name of names) line.append(el("i"));
      const arrow=el("div",undefined,"lane-arrow");
      arrow.style.left=(Math.min(x,y)+.5)*100/names.length+"%";
      arrow.style.width=Math.abs(x-y)*100/names.length+"%";
      arrow.classList.toggle("back",x>y);
      line.append(arrow);
      line.setAttribute("aria-hidden","true");
      item.append(line,el("span",a+" → "+b+"　"+c));
    } else if(kind==="topology") {
      const edge=el("div",undefined,"nodes");
      edge.append(el("b",a),el("span","→"),el("b",b));
      item.append(edge,el("small",c));
    } else if(kind==="setmap") {
      // A partition of the union, also readable with colour disabled.
      const sets=el("div",undefined,"set-strip");
      [a,b,c].forEach((v,i)=>{
        const part=el("div");
        part.append(el("small",["左のみ","共通","右のみ"][i]),el("b",v));
        sets.append(part);
      });
      item.append(sets);
    } else if(kind==="beforeafter") {
      const pair=el("div",undefined,"compare-values");
      for(const [label,value] of [["変更前",b],["変更後",c]]) {
        const cell=el("div");
        cell.append(el("small",label),el("code",value));
        pair.append(cell);
      }
      item.append(el("b",a),pair);
    } else if(kind==="codesteps") {
      if(rows.length<2) return;
      const line=el("button"),effect=el("div",undefined,"effect");
      line.type="button";
      line.append(el("small",a),el("code",b));
      effect.append(el("small","この行の意味"),el("strong",c));
      item.append(line,effect);
    } else if(kind==="memory") {
      item.append(el("code",a),el("strong",b),el("span",c));
    } else return;
    list.append(item);
  }
  return list;
}

function renderLessons(root) {
  for(const code of root.querySelectorAll("pre > code")) {
    const kind=lessonKinds.find(k=>code.classList.contains("language-"+k));
    if(!kind) continue;
    const [title,...lines]=code.textContent.trim().split(/\r?\n/);
    if(!title.trim()) continue;
    const body=lessonBody(kind,lines.map(line=>line.split(" | ").map(s=>s.trim())));
    if(!body) continue;
    const fig=el("figure",undefined,"visual lesson visual-"+kind);
    if(kind==="queryplan") fig.classList.add("visual-tree");
    fig.append(el("figcaption",title),body);
    code.parentElement.replaceWith(fig);
    lessonControls(fig);
  }
}

const visualRenderers = {
  tree: visualTree,
  graph: visualGraph,
  table: visualTable,
  state: visualState,
  array: visualArray,
};

function renderVisuals(content) {
  renderLessons(content);
  for (const code of content.querySelectorAll("pre > code")) {
    const kind = Object.keys(visualRenderers).find(k => code.classList.contains("language-" + k));
    if (!kind) continue;
    const [title, ...lines] = code.textContent.trim().split(/\r?\n/);
    const rows = lines.map(line => line.split(" | ").map(field => field.trim()));
    if (!title || !rows.length || rows.some(row => row.some(v => !v || v === "!"))) continue;
    const body = visualRenderers[kind](rows);
    if (!body) continue;
    const fig = el("figure", undefined, "visual visual-" + kind);
    fig.append(el("figcaption", title), body);
    code.parentElement.replaceWith(fig);
  }
}

function sequenceFigure(left, right, rows) {
  const figure = el("figure", undefined, "sequence");
  const heading = el("figcaption");
  heading.append(el("span", left), el("span", right));
  const steps = el("ol");
  steps.setAttribute("role", "list");
  for (const [, from, to, message] of rows) {
    const [label, ...notes] = message.split(" | ");
    const step = el("li", undefined, from === left ? "outgoing" : "incoming");
    const arrow = el("span", undefined, "arrow");
    arrow.setAttribute("aria-hidden", "true");
    step.append(
      el("span", from + "から" + to + "へ、", "direction"),
      el("b", label),
    );
    if (notes.length) step.append(el("span", notes.join(" | "), "step-note"));
    step.append(arrow);
    steps.append(step);
  }
  figure.append(heading, steps);
  return figure;
}


function replay(figure,tools,size,current,show){
  let timer;
  const play=button("自動再生",()=>{
    if(timer) return stop();
    if(current()<1 || current()===size) show(1);
    play.textContent="一時停止";
    timer=setInterval(()=>{
      if(!figure.isConnected || !figure.getClientRects().length || document.hidden) return stop();
      if(current()<size) show(current()+1);
      if(current()>=size) stop();
    },2200);
  });
  function stop(){
    clearInterval(timer);
    timer=null;
    play.textContent="自動再生";
  }
  figure.addEventListener("click",e=>{if(e.target!==play) stop()},true);
  tools.lastElementChild.before(play);
}

function codeGuide(code){
  if(code.dataset.guided)return;
  code.dataset.guided="true";
  const nodes=document.createTreeWalker(code,NodeFilter.SHOW_TEXT);
  const runs=[];
  while(nodes.nextNode())runs.push(nodes.currentNode);
  const stack=[],pairs=[],raw=code.textContent;
  let quote="",escape=false,lead=true,offset=0,lineComment=false,blockEnd=-1;
  const lang=code.className.match(/language-([\w+-]+)/)?.[1]||"";
  const slash=/^(js|ts|javascript|typescript|go|rust|c|cpp|java|hcl|terraform|jsonc|csharp|swift|kotlin)$/.test(lang);
  const hash=/^(bash|sh|python|py|yaml|yml|toml|hcl|terraform|dockerfile|ruby|ini|conf)$/.test(lang);
  const mark=pair=>{
    for(const s of code.querySelectorAll(".bracket-on"))s.classList.remove("bracket-on");
    pair?.forEach(s=>s.classList.add("bracket-on"));
  };
  for(const node of runs){
    const part=document.createDocumentFragment(),s=node.data;
    let start=0;
    for(let i=0;i<s.length;i++,offset++){
      const ch=s[i];
      if(ch==="\n"){lead=true;escape=false;lineComment=false;continue;}
      if(lead && /[ \t]/.test(ch)){
        const pad=s.slice(i).match(/^[ \t]+/)[0];
        part.append(s.slice(start,i),el("span",pad,"indent-guide"));
        start=i+pad.length;
        i+=pad.length-1;offset+=pad.length-1;
        continue;
      }
      lead=false;
      if(lineComment || offset<blockEnd)continue;
      if(escape){escape=false;continue}
      if(ch==="\\" && !(quote.charCodeAt(0)===96 && lang==="go")){escape=true;continue}
      if(quote){if(ch===quote)quote="";continue}
      if(ch==="'" && lang==="rust" && /^'[a-zA-Z_]\w*(?![\w'])/.test(raw.slice(offset)))continue;
      if(ch==='"'||ch==="'"||ch.charCodeAt(0)===96){quote=ch;continue}
      if((slash && raw.startsWith("//",offset)) || (hash && ch==="#") ||
         (["sql","lean"].includes(lang) && raw.startsWith("--",offset))){
        lineComment=true;continue;
      }
      if(((slash || lang==="sql") && raw.startsWith("/*",offset)) || (lang==="lean" && raw.startsWith("/-",offset))){
        const end=raw.indexOf(lang==="lean"?"-/":"*/",offset+2);
        blockEnd=end<0?raw.length:end+2;
        continue;
      }
      if(!"()[]{}".includes(ch))continue;
      const token=el("span",ch);
      part.append(s.slice(start,i),token);
      start=i+1;
      if("([{".includes(ch)){stack.push([token,offset]);continue}
      const open=stack.pop();
      if(!open || "([{".indexOf(open[0].textContent)!==")]}".indexOf(ch)){stack.length=0;continue}
      const pair=[open[0],token];
      pairs.push(pair);
      pair.forEach((t,j)=>{
        t.className="bracket";
        t.title="対応する括弧は "+raw.slice(0,j?open[1]:offset).split("\n").length+" 行目";
        t.onpointerenter=t.onclick=()=>mark(pair);
      });
    }
    if(start){part.append(s.slice(start));node.replaceWith(part)}
  }
  if(!pairs.length)return;
  code.tabIndex=0;
  code.setAttribute("aria-label","左右の矢印キーで括弧の対応を確認、Esc で解除");
  let at=-1;
  code.onkeydown=e=>{
    if(e.key==="Escape"){at=-1;mark();return}
    if(!["ArrowLeft","ArrowRight"].includes(e.key)||e.shiftKey||e.metaKey||e.altKey||e.ctrlKey)return;
    e.preventDefault();
    at=(at<0 && e.key==="ArrowLeft")?pairs.length-1:(at+(e.key==="ArrowLeft"?pairs.length-1:1))%pairs.length;
    mark(pairs[at]);
    pairs[at][0].scrollIntoView({block:"nearest",inline:"nearest"});
  };
}

function inlineWords(content){
  if(!dictionary.length)return;
  const words=new Map(dictionary.slice().sort((a,b)=>b[0].length-a[0].length));
  const walk=document.createTreeWalker(content,NodeFilter.SHOW_TEXT),nodes=[];
  while(walk.nextNode())if(!walk.currentNode.parentElement.closest("pre,code,a,button,summary,figure,select,svg"))nodes.push(walk.currentNode);
  for(const node of nodes){
    const s=node.data,parts=document.createDocumentFragment();
    let at=0;
    for(let i=0;i<s.length;i++){
      for(const [word,meaning] of words){
        if(!word || !s.startsWith(word,i))continue;
        if(/^[a-zA-Z0-9]/.test(word) && /[a-zA-Z0-9_]/.test((s[i-1]||"")+(s[i+word.length]||"")))continue;
        const note=el("span","（"+meaning+"）","term-note");
        note.hidden=true;
        const b=button(word,()=>{
          note.hidden=!note.hidden;
          b.setAttribute("aria-expanded",String(!note.hidden));
        },"term-help");
        b.setAttribute("aria-expanded","false");
        parts.append(s.slice(at,i),b,note);
        at=i+word.length;
        i=at-1;
        break;
      }
    }
    if(at){parts.append(s.slice(at));node.replaceWith(parts)}
  }
}
