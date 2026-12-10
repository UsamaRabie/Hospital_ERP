/* CSRF regression: a cookie-authenticated write must carry the double-submit
   token, and a session without the token must be refused (fail closed) while
   still receiving a token so its next attempt works. Needs a running backend. */
const BASE = process.env.API_BASE || 'http://localhost:5000/api';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' :: ' + extra}`); };
const cookiesOf = (res) => (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
const cookieValue = (res, name) => { const all = res.headers.getSetCookie?.() || []; const c = all.find((x) => x.startsWith(name + '=')); return c ? c.split(';')[0] : ''; };

(async () => {
  const login = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nurse@test.com', password: 'Demo@12345' }) });
  const authCookie = cookieValue(login, 'token');
  const csrfCookie = cookieValue(login, 'csrf');
  check('login sets the session cookie', !!authCookie);
  check('login sets the csrf cookie', !!csrfCookie);

  const write = (cookies, headers = {}) => fetch(`${BASE}/messages`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookies, ...headers }, body: JSON.stringify({ subject: 'csrf check', body: 'csrf check' }) });

  const withToken = await write(`${authCookie}; ${csrfCookie}`, { 'x-csrf-token': csrfCookie.split('=')[1] });
  /* Anything but 403 means the request passed the CSRF layer and reached the
   route's own validation, which is what this test is about. */
  check('a write with the token passes the csrf layer', withToken.status !== 403, String(withToken.status));

  const withoutToken = await write(`${authCookie}; ${csrfCookie}`);
  check('a write without the token is refused', withoutToken.status === 403, String(withoutToken.status));

  const noCsrfCookie = await write(authCookie);
  check('a write from a session without the csrf cookie is refused', noCsrfCookie.status === 403, String(noCsrfCookie.status));
  check('that refusal hands out a csrf cookie', (noCsrfCookie.headers.getSetCookie?.() || []).some((c) => c.startsWith('csrf=')));
  const issued = cookieValue(noCsrfCookie, 'csrf');
  const retry = await write(`${authCookie}; ${issued}`, { 'x-csrf-token': issued.split('=')[1] });
  check('the retry with the issued token passes the csrf layer', retry.status !== 403, String(retry.status));

  const body = await login.json().catch(() => ({}));
  if (body.token) {
    const bearer = await fetch(`${BASE}/messages`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${body.token}` }, body: JSON.stringify({ subject: 'csrf check', body: 'csrf check' }) });
    check('a bearer-token write needs no csrf token', bearer.status !== 403, String(bearer.status));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
})();
