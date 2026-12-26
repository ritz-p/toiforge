package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"html"
	"regexp"
	"sort"
	"strings"

	"github.com/ritz-p/toiforge/internal/quiz"
)

var tagsInPrompt = regexp.MustCompile("<[^>]*>")

func indexTerms(p quiz.Problem) string {
	clean := func(s string) string { return html.UnescapeString(tagsInPrompt.ReplaceAllString(s, " ")) }
	fields := []string{clean(p.Question), clean(p.Situation), p.Source, p.FullCode, p.Environment}
	fields = append(fields, p.Items...)
	fields = append(fields, p.Stages...)
	if p.Diagram != nil {
		fields = append(fields, p.Diagram.Rows...)
	}
	for _, a := range p.Panels {
		fields = append(fields, a.Title, a.Body)
	}
	for _, c := range p.Choices {
		fields = append(fields, clean(c.Text), c.Formal)
	}
	return strings.Join(strings.Fields(strings.Join(fields, " ")), " ")
}

// A catalog is used for filtering and scheduling only. Grading, resuming and
// rendering an item always use its complete definition from the owning chunk.
func splitBank(cfg *config, bank []quiz.Problem, files map[string][]byte) error {
	save := func(prefix string, v any) (string, error) {
		b, err := json.Marshal(v)
		if err != nil {
			return "", err
		}
		digest := sha256.Sum256(b)
		name := fmt.Sprintf("%s-%x.json", prefix, digest[:10])
		files[name] = b
		return name, nil
	}
	owners := map[string]string{}
	books := map[string][]string{}
	for i := 0; i <= len(cfg.Sets); i++ {
		group := bank
		if i < len(cfg.Sets) {
			var err error
			group, err = quiz.Match(bank, cfg.Sets[i].filter())
			if err != nil {
				return err
			}
		}
		pending := []quiz.Problem{}
		for _, p := range group {
			if owners[p.ID] == "" {
				pending = append(pending, p)
			}
		}
		for len(pending) > 0 {
			n := min(len(pending), 50)
			name, err := save("book", pending[:n])
			if err != nil {
				return err
			}
			for _, p := range pending[:n] {
				owners[p.ID] = name
			}
			pending = pending[n:]
		}
		if i < len(cfg.Sets) {
			slug := cfg.Sets[i].Slug
			have := map[string]bool{}
			for _, p := range group {
				name := "/" + owners[p.ID]
				if !have[name] {
					books[slug] = append(books[slug], name)
					have[name] = true
				}
			}
		}
	}
	cfg.offlineBooks = books
	rows := make([][]string, len(bank))
	catalog := make([]map[string]any, len(bank))
	brief := func(row map[string]any) {
		for _, k := range []string{"panels", "question", "source", "situation", "full_code", "environment", "references", "diagram", "stages", "explanation", "evidence"} {
			delete(row, k)
		}
		if row["type"] != "matching" {
			delete(row, "items")
		}
		choices, _ := row["choices"].([]any)
		if len(choices) == 2 {
			row["binary"] = true
		}
		hasContrast := false
		for _, raw := range choices {
			if raw.(map[string]any)["confused_with"] != nil {
				hasContrast = true
			}
		}
		// History needs the ordered matching keys and confusion links.
		// Rendering and grading always wait for the owning book.
		if !hasContrast && row["type"] != "matching" && row["type"] != nil {
			row["choices"] = []any{}
			row["answers"] = []any{}
			delete(row, "alternatives")
			return
		}
		for _, raw := range choices {
			c := raw.(map[string]any)
			delete(c, "explanation")
			delete(c, "text")
		}
	}
	for i, p := range bank {
		rows[i] = []string{indexTerms(p)}
		for _, v := range p.Variants {
			t, err := p.WithVariant(v)
			if err != nil {
				return err
			}
			rows[i] = append(rows[i], indexTerms(t))
		}
		data, err := json.Marshal(p)
		if err != nil {
			return err
		}
		if err = json.Unmarshal(data, &catalog[i]); err != nil {
			return err
		}
		row := catalog[i]
		row["chunk"] = owners[p.ID]
		brief(row)
		variants, _ := row["variants"].([]any)
		for _, raw := range variants {
			v := raw.(map[string]any)
			brief(v)
			if t, ok := v["task"].(map[string]any); ok {
				brief(t)
			}
		}
	}
	search, err := save("search", rows)
	if err != nil {
		return err
	}
	cfg.Catalog, err = save("catalog", map[string]any{"search": search, "bank": catalog})
	if err != nil {
		return err
	}
	return nil
}

func offlineAssets(files map[string][]byte, home []byte, books map[string][]string) {
	names := []string{"/"}
	for name := range files {
		if name != "offline.js" && name != "questions.json" && (strings.HasSuffix(name, ".json") || strings.HasSuffix(name, ".js") || strings.HasSuffix(name, ".css") || strings.HasSuffix(name, ".wasm") || name == "favicon.png") {
			names = append(names, "/"+name)
		}
	}
	sort.Strings(names)
	h := sha256.New()
	h.Write(home)
	sizes := map[string]int{"/": len(home)}
	for _, name := range names {
		if name != "/" {
			sizes[name] = len(files[name[1:]])
		}
	}
	data, _ := json.Marshal(books)
	sizeData, _ := json.Marshal(sizes)
	h.Write(data)
	h.Write([]byte(offlineWorker))
	for _, name := range names {
		fmt.Fprint(h, name)
		h.Write(files[strings.TrimPrefix(name, "/")])
	}
	manifest, _ := json.Marshal(names)
	files["offline.js"] = []byte(fmt.Sprintf("const version='toiforge-%x', paths=%s, books=%s, sizes=%s;\n", h.Sum(nil)[:12], manifest, data, sizeData) + offlineWorker)
}

// Only public generated assets are eligible. No cookies, APIs, redirects,
// query strings or arbitrary visited pages ever go into the offline cache.
const offlineWorker = `
const meta="/__toiforge_offline_status";
let saving;
async function saved(cache) {
 const info=await cache.match(meta);
 return info && info.json();
}
function selection(slugs) {
 if(slugs===null) return paths;
 const wanted=new Set(slugs.flatMap(slug=>Object.hasOwn(books,slug)?books[slug]:[]));
 return paths.filter(p=>!p.startsWith("/book-") || wanted.has(p));
}
async function storeBooks(slugs,notify=()=>{}) {
 const cache=await caches.open(version);
 const selected=selection(slugs);
 const wanted=new Set(selected);
 const remaining=[];
 for(const p of selected) if(!await cache.match(p)) remaining.push(p);
 let done=selected.length-remaining.length;
 notify({done,total:selected.length});
 for(let i=0;i<remaining.length;i+=6) {
   const group=remaining.slice(i,i+6);
   await cache.addAll(group.map(p=>new Request(p,{credentials:"omit",cache:"reload",redirect:"error"})));
   done+=group.length;
   notify({done,total:selected.length});
 }
 const info={slugs,bytes:selected.reduce((sum,path)=>sum+sizes[path],0),at:Date.now()};
 await cache.put(meta,new Response(JSON.stringify(info)));
 for(const path of paths) if(!wanted.has(path)) await cache.delete(path);
 return info;
}
self.addEventListener("install",event=>event.waitUntil((async()=>{
 // An automatic upgrade inherits only this site's previously selected books.
 let slugs=[], newest;
 if(self.registration.active) {
  for(const key of await caches.keys()) {
   if(key.startsWith("toiforge-") && key!==version) {
    const cache=await caches.open(key);
    const last=await saved(cache);
    if(last) {
     if(!newest || last.at>=newest.at) newest=last;
    } else if(await cache.match("/")) slugs=null;
   }
  }
 }
 await storeBooks(newest ? newest.slugs : slugs);
})()));
self.addEventListener("message",event=>{
 const port=event.ports[0], msg=event.data;
 if(!port || !msg || !["info","save"].includes(msg.op)) return;
 event.waitUntil((async()=>{
  try {
   if(msg.op==="info") {
    port.postMessage({info:await saved(await caches.open(version))});
    return;
   }
   if(saving || (msg.slugs!==null && (!Array.isArray(msg.slugs)||!msg.slugs.length||
      msg.slugs.some(slug=>typeof slug!=="string"||!Object.hasOwn(books,slug))))) throw Error();
   saving=storeBooks(msg.slugs,progress=>port.postMessage(progress));
   try {port.postMessage({info:await saving})} finally {saving=null}
  }catch{port.postMessage({error:true})}
 })());
});
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for (const key of await caches.keys()) if(key.startsWith("toiforge-") && key!==version) await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const r=event.request, u=new URL(r.url);
 if(r.method!=="GET" || u.origin!==self.location.origin || r.headers.has("Authorization")) return;
 // A shared pattern can use the same cached shell as a bare question.
 // Never use a query as a cache key or intercept unrelated parameters.
 if(u.search && !(r.mode==="navigate" && /^\/questions\/[0-9]+\/?$/.test(u.pathname) &&
   u.searchParams.size===2 && u.searchParams.has("version") && u.searchParams.has("variant") &&
   /^[0-9]+$/.test(u.searchParams.get("version")) && /^[A-Za-z0-9_-]*$/.test(u.searchParams.get("variant")))) return;
 const nav=r.mode==="navigate" && /^\/(?:$|history\/?$|setup\/?$|(?:questions|sets|categories)\/)/.test(u.pathname);
 if(!nav && (!paths.includes(u.pathname) || u.pathname==="/")) return;
 event.respondWith((async()=>{
   const cache=await caches.open(version);
   const key=nav?"/":u.pathname;
   if(!nav && key.endsWith(".json")) return (await cache.match(key)) || fetch(r);
   try {return await fetch(r)} catch(e) {return (await cache.match(key)) || Promise.reject(e)}
 })());
});
`
