package main

import (
	"os/exec"
	"testing"
)

func TestOfflineSelectionSurvivesWaitingWorker(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("requires Node.js")
	}
	script := `
 const assert=require('node:assert/strict');
 const version="toiforge-next", handlers={};
 const self={registration:{active:{}},addEventListener:(name,fn)=>handlers[name]=fn};
 let records;
 const caches={keys:async()=>Object.keys(records),open:async key=>({
   match:async path=>path==="/" ? true : records[key] && {json:async()=>records[key]}
 })};
 ` + offlineWorker + `
 let actual;
 storeBooks=async slugs=>{actual=slugs};
 (async()=>{
 const active={at:5,slugs:["a"]}, waiting={at:9,slugs:["b"]};
 for(const [first,second,expected] of [[active,waiting,["b"]],[waiting,active,["b"]],[active,{at:10,slugs:null},null],[null,active,["a"]],[null,null,null]]) {
   records={"toiforge-a":first,"toiforge-b":second,"toiforge-next":{at:20,slugs:[]},"other":{at:30,slugs:[]}};
   let pending;
   handlers.install({waitUntil:p=>pending=p});
   await pending;
   assert.deepEqual(actual,expected);
 }
 })().catch(err=>{console.error(err);process.exitCode=1});
 `
	if output, err := exec.Command(node, "-e", script).CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, output)
	}
}
