import {verifyRegistrationResponse, verifyAuthenticationResponse} from "@simplewebauthn/server";

export function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
const decode = value => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")),
  char => char.charCodeAt(0));
export const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async value => encode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

function requireValid(value) {
  if (!value) throw Error("Invalid passkey response");
}

// Never trust a forwarded host, an origin supplied in JSON or a parent domain.
export function site(origin) {
  const url = new URL(origin);
  requireValid(url.origin === origin && (url.protocol === "https:" ||
    (url.hostname === "localhost" && url.protocol === "http:")));
  return {expectedOrigin:origin, expectedRPID:url.hostname};
}

const algorithms = [-7, -257]; // ES256 and RS256
const verification = "required";
export function creation(origin, handle, exclude = []) {
  return {
    rp:{id:site(origin).expectedRPID, name:new URL(origin).hostname},
    user:{id:handle, name:"学習用 " + handle.slice(0,8), displayName:"学習用 " + handle.slice(0,8)},
    challenge:random(), timeout:120000, attestation:"none",
    pubKeyCredParams:algorithms.map(alg => ({type:"public-key",alg})),
    authenticatorSelection:{residentKey:"required", requireResidentKey:true, userVerification:verification},
    excludeCredentials:exclude.map(id => ({type:"public-key",id})),
  };
}
export function requestOptions(origin, ids = []) {
  return {challenge:random(), rpId:site(origin).expectedRPID, timeout:120000,
    userVerification:verification, allowCredentials:ids.map(id => ({type:"public-key",id}))};
}

function inputs(origin, challenge, response) {
  requireValid(typeof response?.id === "string" && /^[A-Za-z0-9_-]{1,1364}$/.test(response.id)
    && response.id === response.rawId && encode(decode(response.id)) === response.id);
  const client = JSON.parse(new TextDecoder().decode(decode(response.response.clientDataJSON)));
  requireValid(!client.crossOrigin && client.topOrigin === undefined);
  return {...site(origin), expectedChallenge:challenge, response, requireUserVerification:true};
}

export async function registration(origin, challenge, response) {
  const result = await verifyRegistrationResponse({...inputs(origin, challenge, response),
    supportedAlgorithmIDs:algorithms, requireUserPresence:true});
  const info = result.registrationInfo;
  requireValid(result.verified && info.userVerified && info.fmt === "none" && info.credential.id === response.id);
  const {id, publicKey, counter} = info.credential;
  return {id, publicKey:encode(publicKey), counter};
}

export async function assertion(origin, challenge, response, stored, discoverable = true) {
  const options = inputs(origin, challenge, response);
  const handle = response.response.userHandle;
  requireValid(response.id === stored.id && (handle === stored.handle || (!discoverable && handle == null)));
  const result = await verifyAuthenticationResponse({...options, credential:{
    id:stored.id, counter:stored.counter, publicKey:decode(stored.publicKey),
  }});
  requireValid(result.verified && result.authenticationInfo.userVerified);
  return result.authenticationInfo.newCounter;
}
