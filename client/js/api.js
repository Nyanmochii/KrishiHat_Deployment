// api.js - talks to the server and remembers the login token.
const Auth = {
  key: 'kh_token',
  get() { try { return localStorage.getItem(this.key); } catch (e) { return null; } },
  set(t) { try { localStorage.setItem(this.key, t); } catch (e) { /* private mode */ } },
  clear() { try { localStorage.removeItem(this.key); } catch (e) { /* ignore */ } }
};

async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = Auth.get();
  if (token) headers.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(KH_CONFIG.API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new Error('Cannot reach the server. Check your internet connection.');
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && token) Auth.clear(); // session expired
    throw new Error(data.error || 'Request failed (' + res.status + ').');
  }
  return data;
}
