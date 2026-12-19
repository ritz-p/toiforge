// Only used by the local test harness. Never point a public Worker at this file.
import {handle} from "../worker/index.mjs";

async function provider(url, init) {
  if (init.method === "POST") {
    const code = init.body.get("code"), verifier = init.body.get("code_verifier");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    const [subject, expected] = code.split(".");
    if (!subject || challenge !== expected || !init.body.get("client_secret")) return Response.json({error:"invalid_grant"});
    return Response.json({access_token:subject});
  }
  const id = init.headers.Authorization.split(" ")[1];
  return Response.json(url.includes("github.com") ? {id:Number(id)} : {sub:id});
}

export default {
  fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname !== "localhost") return new Response(null, {status:403});
    return handle(req, {
      ...env, APP_ORIGIN:url.origin,
      GOOGLE_CLIENT_ID:"test", GOOGLE_CLIENT_SECRET:"dummy",
      GITHUB_CLIENT_ID:"test", GITHUB_CLIENT_SECRET:"dummy",
    }, provider);
  },
};
