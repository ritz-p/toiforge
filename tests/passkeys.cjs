const {chromium} = require("playwright");
const assert = require("node:assert/strict");

async function authenticator(page) {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  const {authenticatorId} = await client.send("WebAuthn.addVirtualAuthenticator", {options:{
    protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,
    isUserVerified:true,automaticPresenceSimulation:true,
  }});
  return {
    credentials:async () => (await client.send("WebAuthn.getCredentials",{authenticatorId})).credentials,
    add:credential => client.send("WebAuthn.addCredential",{authenticatorId,credential}),
    remove:() => client.send("WebAuthn.removeVirtualAuthenticator",{authenticatorId}),
  };
}
async function perform(page, options) {
  return page.evaluate(async opts => {
    const create = !!opts.rp;
    const publicKey = create ? PublicKeyCredential.parseCreationOptionsFromJSON(opts)
      : PublicKeyCredential.parseRequestOptionsFromJSON(opts);
    const key = await navigator.credentials[create ? "create" : "get"]({publicKey});
    return key.toJSON();
  },options);
}
module.exports = {authenticator,perform};

async function test() {
  const origin = "https://study.example.org";
  const {random,creation,requestOptions,registration,assertion,site} = await import("../worker/passkeys.mjs");
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.route("**/*",r => r.fulfill({contentType:"text/html",body:"<main>test</main>"}));
    await p.goto(origin);
    await authenticator(p);
    const handle = random();
    const create = creation(origin,handle);
    assert.equal(create.rp.id, "study.example.org");
    for (const value of ["http://study.example.org", origin+"/",origin+"/extra"]) assert.throws(()=>site(value));
    const key = await perform(p, create);
    const saved = {...await registration(origin,create.challenge,key),handle};
    await assert.rejects(registration(origin,random(),key));
    await assert.rejects(registration("https://example.org",create.challenge,key));
    await assert.rejects(registration(origin,create.challenge,{...key,id:handle,rawId:handle}));
    const get = requestOptions(origin);
    const result = await perform(p,get);
    const check = (r,stored=saved) => assertion(origin,get.challenge,r,stored);
    const counter = await check(result);
    assert.ok(counter>0);
    await assert.rejects(check(result,{...saved,counter}));
    await assert.rejects(check(result,{...saved,handle:random()}));
    await assert.rejects(assertion(origin,random(),result,saved));
    for (const field of ["signature","authenticatorData","userHandle"]) {
      const invalid = structuredClone(result);
      invalid.response[field] = random();
      await assert.rejects(check(invalid));
    }
    const altered = structuredClone(key);
    const client = JSON.parse(Buffer.from(key.response.clientDataJSON,"base64url"));
    altered.response.clientDataJSON = Buffer.from(JSON.stringify({...client,crossOrigin:true})).toString("base64url");
    await assert.rejects(registration(origin,create.challenge,altered));
    console.log("WebAuthn registration, assertion, origin, challenge, account, signature and counter OK");
  } finally { await browser.close(); }
}
if (require.main === module) test().catch(e=>{console.error(e);process.exitCode=1});
