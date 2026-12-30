/*
 * Mesón Asiste — Copyright 2026 31YC0ND3. Creado por 31YC0ND3.
 * Licencia Apache 2.0: ver los archivos LICENSE y NOTICE en la raíz del proyecto.
 *
 * Entrada con Google (Supabase Auth, flujo PKCE). La sesión queda guardada en el teléfono y se renueva sola.
 */

const errorSesion = m => new ErrorServidor(m || 'Tu sesión terminó. Entra otra vez con Google.', 'SIN_SESION');
const base64url = bytes => btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Abre la página de Google. Al volver, la dirección trae un código que solo sirve en este navegador. */
async function irAGoogle() {
  if (navigator.onLine === false) throw new Error('Para entrar con Google se necesita internet.');
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const reto = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))));
  if (!almacen.guardar('verificador', verificador)) throw new Error('El navegador no deja guardar datos. Sal del modo privado e intenta de nuevo.');
  location.assign(CONFIG.SUPABASE_URL + '/auth/v1/authorize?' + new URLSearchParams({
    provider: 'google', redirect_to: location.origin + location.pathname, prompt: 'select_account',
    code_challenge: reto, code_challenge_method: 's256',
  }));
}

async function pedirAuth(ruta, cuerpo, token) {
  const corte = new AbortController();
  const temporizador = setTimeout(() => corte.abort(), 15000);
  try {
    const r = await fetch(CONFIG.SUPABASE_URL + '/auth/v1/' + ruta, {
      method: 'POST', body: JSON.stringify(cuerpo || {}), signal: corte.signal,
      headers: Object.assign({ apikey: CONFIG.SUPABASE_CLAVE, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
    });
    const texto = await r.text();
    // Solo un "no" claro termina la sesión. Con demasiadas peticiones o un fallo del servidor, se reintenta después.
    if ([400, 401, 403, 404, 422].includes(r.status)) throw errorSesion();
    if (!r.ok) throw new SinConexion('El servidor no respondió (' + r.status + ').');
    return texto ? JSON.parse(texto) : {};
  } catch (e) {
    if (e instanceof ErrorServidor || e instanceof SinConexion) throw e;
    throw new SinConexion('Sin conexión con el servidor.');
  } finally {
    clearTimeout(temporizador);
  }
}

function guardarSesion(r) {
  if (!r.access_token || !r.refresh_token) throw new SinConexion('Respuesta no válida del servidor.');
  const s = { acceso: r.access_token, renovar: r.refresh_token, vence: Date.now() + (r.expires_in || 3600) * 1000 };
  almacen.guardar('sesion', s);
  return s;
}

const sesionVigente = s => !!s && s.vence - Date.now() > 60000 && s.vence - Date.now() < 86400000;

/** Una sola renovación a la vez, también si la app está abierta en dos pestañas (la llave cambia en cada una). */
let renovando = null;
function renovarSesion(rechazado) {
  if (renovando) return renovando;
  const tarea = async () => {
    const s = almacen.leer('sesion', null);
    if (!s) throw errorSesion();
    if (s.acceso !== rechazado && sesionVigente(s)) return s.acceso; // ya la renovó otra pestaña
    try {
      return guardarSesion(await pedirAuth('token?grant_type=refresh_token', { refresh_token: s.renovar })).acceso;
    } catch (e) {
      if (e instanceof ErrorServidor) almacen.guardar('sesion', null);
      throw e;
    }
  };
  renovando = (navigator.locks ? navigator.locks.request(CONFIG.PREFIJO + 'sesion', tarea) : tarea()).finally(() => { renovando = null; });
  return renovando;
}

async function llaveDeSesion() {
  const s = almacen.leer('sesion', null);
  if (!s) throw errorSesion();
  return sesionVigente(s) ? s.acceso : renovarSesion();
}

/** Si la dirección trae la respuesta de Google, la cambia por la sesión. Devuelve true si acaba de entrar. */
async function recibirDeGoogle() {
  const p = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const codigo = p.get('code'), error = p.get('error_description') || h.get('error_description') || p.get('error') || h.get('error');
  if (!codigo && !error) return false;
  history.replaceState(null, '', location.pathname);
  const verificador = almacen.leer('verificador', null);
  almacen.guardar('verificador', null);
  if (error) throw new Error('No se completó la entrada con Google. Intenta de nuevo.');
  if (!verificador) throw new Error('La entrada se empezó en otra ventana. Toca otra vez "Entrar con Google".');
  try {
    guardarSesion(await pedirAuth('token?grant_type=pkce', { auth_code: codigo, code_verifier: verificador }));
  } catch (e) {
    throw new Error(e instanceof SinConexion ? 'Se cortó el internet al entrar. Intenta de nuevo.' : 'Google no confirmó la entrada. Intenta de nuevo.');
  }
  return true;
}

/** Cierra la sesión de Google de esta app en este teléfono (no la de Google en el navegador). */
function soltarSesion() {
  const s = almacen.leer('sesion', null);
  almacen.guardar('sesion', null);
  if (s && navigator.onLine !== false) pedirAuth('logout?scope=local', {}, s.acceso).catch(() => {});
}
