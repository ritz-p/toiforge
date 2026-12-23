const client = req => req.headers.get("CF-Connecting-IP") || "local";
export async function limited(env, key, req, binding = "ACCOUNT_LIMIT") {
  const limit = env[binding] || env.ACCOUNT_LIMIT;
  return !(await limit.limit({key:key+":"+client(req)})).success;
}

// Only challenge bursts below the hard cap. No external call on ordinary logins.
export async function challenge(req, env, send) {
  if (!env.TURNSTILE_SITE_KEY && !env.TURNSTILE_SECRET) return;
  if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET || !env.LOGIN_BURST)
    return new Response(null,{status:503});
  if (!await limited(env,"burst",req,"LOGIN_BURST")) return;
  const token = req.headers.get("X-Challenge");
  if (!token) return Response.json({sitekey:env.TURNSTILE_SITE_KEY},{status:428});
  if (token.length > 2048) return new Response(null,{status:429});
  const response = await send("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method:"POST",redirect:"error",signal:AbortSignal.timeout(5000),
    body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),
  });
  if (!response.ok) return new Response(null,{status:503});
  const result = await response.json();
  if (result.success !== true || result.hostname !== new URL(env.APP_ORIGIN).hostname || result.action !== "login")
    return new Response(null,{status:429});
}
