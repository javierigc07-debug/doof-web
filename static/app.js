/* DoofApp — la lógica del cliente. Sin frameworks: un archivo, estados chiquitos y el mismo
   contrato que ya usa el HUD (POST /mensaje, /conversaciones). La app no habla con Telegram ni con el
   bot: habla con el puente de servidor.py. Se sirve desde GitHub Pages (dirección fija) y encuentra ese
   puente a través de un quick tunnel, cuya dirección cambia y se publica cifrada. */

(() => {
  'use strict';

  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

  const S = {
    vista: 'inicio',
    sesion: null,
    sesionVista: null,
    inicioVista: null,
    mensajes: [],
    conversaciones: [],
    esperando: false,
    desde: 0,
    herramienta: '',
    conectado: null,          // null = todavía no sé, true/false = cómo le fue a la última consulta
    salud: null,
    soloLectura: false,
    adjunto: null,
    adjuntoUrl: null,
    cargado: false,
    token: '',
    base: '',                 // dirección del puente; vacía si la app se abre desde el propio puente
    cursor: -1,               // último evento recibido de /novedades
    ciclo: null,              // cambia si servidor.py reinicia: los números de evento ya no valen
    vuelta: 0,                // cambiarla deja sin efecto cualquier bucle de red anterior
    conectando: false,
    sobreEnlace: null,
    evitarRepetidos: false,
    enlaceInicialVisto: false,
    aprobaciones: [],
    huellaRegistrada: false,
    pidiendoCodigo: false,
    instalable: null,
    filtroHistorial: '',
    luz: null,
    luzFalla: null,
    pc: null,
    pcFalla: null,
    apagadoHasta: 0,          // en el reloj del teléfono: el servidor manda cuánto falta, no una hora
    turnoSeccion: 0,          // cambiarlo deja sin efecto el refresco de una sección que ya no se ve
    arranque: null,           // lo que entregó /arranque en el último sondeo; ponerseAlDia lo consume
    sinArranque: false,       // el puente es viejo y no tiene /arranque: se sigue por /salud
    luzLeida: null,
    presencia: null,          // sección experimental: dónde ubica el Centinela a Javier
    presenciaFalla: null,
    presenciaLeida: null,
    cache: null,              // lo último que se vio, para pintar el inicio antes de que conteste la PC
    pcLeida: null,
  };

  const NOMBRE = 'Javier';
  const VERSION = '2026.12.10-ee62cf8e2e';       // al publicar (publicar_web.py) queda 'AAAA.MM.DD-<id>': se ve al pie del menú, para saber qué versión corre de verdad en el teléfono
  const MAX_MENSAJES = 200;
  const MAX_BYTES = 25 * 1024 * 1024;
  const ES_REMOTO = location.hostname.endsWith('.github.io');
  // raw.githubusercontent.com no tiene el tope de 60 consultas/h por IP de api.github.com (25 nov 2026: la IP de la casa quedó en 403 y el teléfono no descubría el túnel).
  // api.github.com queda solo como respaldo si raw trae en caché de 5 min la dirección vieja tras una rotación.
  const URL_DIRECCION_RAW = 'https://raw.githubusercontent.com/javierigc07-debug/doof-web/tunel/tunel.json';
  const URL_DIRECCION = 'https://api.github.com/repos/javierigc07-debug/doof-web/contents/tunel.json?ref=tunel';
  const PATRON_TUNEL = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;
  const ESPERA_NOVEDADES_S = 25;
  // Con esto el puente sabe qué pantalla mira (teléfono, ventana de la PC): si ninguna, una respuesta de Doof llega por push.
  const PANTALLA = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  // Probar la dirección conocida no gasta nada, así que se hace seguido: esperar hasta 5 min aquí dejaba a Javier sin app con la PC ya de vuelta (6 nov 2026).
  const REINTENTOS_S = [5, 5, 10, 10, 15];
  // Con raw.githubusercontent.com no se quema el cupo de 60/h de la API REST; aun así se espacia si la PC sigue apagada.
  const espacioEntreLecturasS = (n) => (n < 6 ? 15 : n < 14 ? 30 : 60);
  const ESPERA_SI_GITHUB_LIMITA_S = 300;
  const REFRESCO_LUZ_MS = 15000;
  const REFRESCO_INICIO_MS = 30000;       // las tarjetas del inicio se renuevan solas mientras se mira
  const LUZ_FRESCA_MS = 3 * 60 * 1000;    // una lectura de luz más vieja que esto se rotula como "última lectura", nunca como "hay luz"
  const PC_FRESCA_MS = 2 * 60 * 1000;
  const CLAVE_CACHE = 'doof_cache_v1';
  const REFRESCO_PC_MS = 10000;
  const TIEMPO_LUZ_MS = 35000;
  const APAGANDO_COMO_MAXIMO_MS = 3 * 60 * 1000;   // si sigue viva pasado esto, Windows no llegó a apagarse
  const TIPO_APAGAR = 'apagar_pc';
  const TIPO_PAGO = 'pago_movil';
  const TIPO_LLAVE = 'mini_doof_llave';
  const TIPO_RESPONDER = 'responder_agente';
  const TIPO_CONTACTAR = 'contactar_agente';     // abre un agente de Antigravity en la PC (agentes_terminal.pedir_contacto)
  const MAX_RESPUESTA_AGENTE = 2000;      // el bot rechaza más que esto
  const MAX_TEXTO_MINI = 200;     // la Pi recorta lo que pase de ahí sin avisar
  const MAX_MENSAJES_MINI = 200;      // por chat, guardado en el teléfono
  const ESPERA_ABRIR_MINI_MS = 15000;
  // Una respuesta que no llegó en esto ya no va a llegar: la Pi espera al modelo hasta 5 min (ESPERA_CHARLA_MS en mini_doof.js), y EMQX guarda lo que mande.
  const ESPERA_TARDIA_MINI_MS = 7 * 60 * 1000;
  const CLAVE_CHAT_MINI = 'mini_chat_actual';
  const MINI_CON_CONFIRMACION = new Set(['encender', 'modo_seguro', 'modo_normal']);
  const TITULOS_DE_VISTA = { luz: 'Luz de la casa', pc: 'La PC', usdt: 'USDT', radio: 'Radio', presencia: 'Presencia', novedades: 'Novedades', agentes: 'Agentes', mini: 'Charlene', 'agente-p': 'Agente P', investigador: 'Investigador' };

  // Los botones que manda Telegram no tienen callback acá: se convierten al texto que el router
  // ya sabe interpretar. Es la misma tabla de static/mente.html, a propósito.
  const TEXTO_DE_BOTON = {
    'arch|resolver': 'resuélvelo',
    'arch|explicar': 'explícamelo',
    'arch|opinar': 'solo opina',
    'arch|descartar': 'nada, déjalo',
    'arch|probar': 'pruébalo',
  };

  const TOOL_ES = {
    buscar_en_curso: 'buscando en el aula',
    revisar_calendario: 'mirando el calendario',
    ver_semana: 'armando la semana',
    ver_notas: 'buscando calificaciones',
    mandar_whatsapp: 'escribiendo por WhatsApp',
    pagar_movil: 'preparando el pago',
    pago_aprobado: 'pagando en Ubii',
    convertir_moneda: 'calculando la tasa',
    comprar_usdt: 'revisando Binance',
    abrir_tutorial: 'buscando el tutorial',
    como_llegar: 'mirando las rutas',
    analizar_archivo: 'mirando el archivo',
    declarar_evento_academico: 'anotando la fecha',
    buscar_en_web: 'buscando en internet',
  };

  const ICONOS = {
    copiar: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/></svg>',
    archivo: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/></svg>',
    imagen: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>',
    pdf: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/><path d="M8 13h8M8 17h5"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 01-8 8H7l-4 3v-6.5A8 8 0 1121 12z"/></svg>',
    campana: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/></svg>',
  };

  // ---------------------------------------------------------------- utilidades
  function limpiarHtml(t) {
    const limpiarSegmento = (s) => s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(?:b|i|u|s|em|strong|code|pre|a|span|div|p|blockquote|tg-spoiler|h[1-6]|ul|ol|li|hr)(?:\s+[^>]*)?>/gi, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
    // Preservar intacto el contenido dentro de bloques ```...``` (por ejemplo ```html)
    const partes = String(t || '').split(/(```[\s\S]*?(?:```|$))/g);
    return partes.map((p, i) => (i % 2 === 1 ? p : limpiarSegmento(p))).join('');
  }

  const normalizar = (t) => limpiarHtml(t).replace(/\s+/g, ' ').trim().toLowerCase();

  function pesoLegible(b) {
    if (!b) return '';
    return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  function urlAdjunto(url) {
    if (!url) return null;
    if (url.startsWith('/mente/adjunto/')) return '/api/adjunto/' + url.split('/').pop();
    if (url.startsWith('/mente/archivo/')) return '/api/archivo/' + url.split('/').pop();
    return url;
  }

  async function descargarArchivoAdjunto(urlApi, nombre) {
    try {
      const r = await fetch(S.base + urlApi, { headers: { 'X-Doof-Token': S.token }, referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('error ' + r.status);
      const blobUrl = URL.createObjectURL(await r.blob());
      const enlace = document.createElement('a');
      enlace.href = blobUrl;
      enlace.download = nombre || 'archivo';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    } catch (e) {
      avisar('No pude descargar el archivo: ' + e.message);
    }
  }

  // Un <img> no puede mandar el token en un encabezado: las vistas previas se piden aparte y se muestran como blob.
  const adjuntosCargados = new Map();
  async function ponerImagen(img, url) {
    try {
      if (!url.startsWith('/api/')) { img.src = url; return; }
      if (!adjuntosCargados.has(url)) {
        const r = await fetch(S.base + url, { headers: { 'X-Doof-Token': S.token }, referrerPolicy: 'no-referrer' });
        if (!r.ok) throw new Error('error ' + r.status);
        adjuntosCargados.set(url, URL.createObjectURL(await r.blob()));
      }
      img.src = adjuntosCargados.get(url);
    } catch (e) {
      img.dispatchEvent(new Event('error'));
    }
  }

  function ojo(clase = 'chico') {
    const original = $('#barra .ojo');
    const nodo = original.cloneNode(true);
    nodo.setAttribute('class', 'ojo ' + clase);
    nodo.removeAttribute('id');
    return nodo;
  }

  function fechaLarga(d = new Date()) {
    return new Intl.DateTimeFormat('es-VE', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  }

  function capitalizar(t) {
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  }

  function hora(d) {
    return new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  }

  function fechaCorta(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const hoy = new Date();
    const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
    const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (mismoDia(d, hoy)) return 'Hoy ' + hora(d);
    if (mismoDia(d, ayer)) return 'Ayer ' + hora(d);
    return new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'short' }).format(d);
  }

  function grupoFecha(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return 'Anteriores';
    const hoy = new Date();
    const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
    const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (mismoDia(d, hoy)) return 'Hoy';
    if (mismoDia(d, ayer)) return 'Ayer';
    if ((hoy - d) / 86400000 < 7) return 'Últimos 7 días';
    return 'Anteriores';
  }

  function saludo() {
    const h = new Date().getHours();
    if (h < 6) return 'Buenas noches';
    if (h < 12) return 'Buenos días';
    if (h < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }

  // ---------------------------------------------------------------- red
  function leerGuardado(clave) {
    try { return localStorage.getItem(clave) || ''; } catch (e) { return ''; }
  }

  function guardar(clave, valor) {
    try {
      if (valor) localStorage.setItem(clave, valor);
      else localStorage.removeItem(clave);
    } catch (e) { /* sigue en memoria mientras la app esté abierta */ }
  }

  // ---------------------------------------------------------------- colores
  // Grafito por defecto; «Azul noche» son los colores de antes (Ajustes). Se aplica lo antes posible para no pintar uno y saltar al otro.
  const COLOR_BARRA = { grafito: '#0e0f12', azul: '#0a0f1e' };

  function aplicarTema(tema) {
    const azul = tema === 'azul';
    if (azul) document.documentElement.dataset.tema = 'azul';
    else delete document.documentElement.dataset.tema;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', azul ? COLOR_BARRA.azul : COLOR_BARRA.grafito);
    const interruptor = document.getElementById('menu-tema');
    if (interruptor) {
      interruptor.classList.toggle('activo', azul);
      interruptor.setAttribute('aria-checked', String(azul));
    }
  }

  function cambiarTema() {
    const nuevo = document.documentElement.dataset.tema === 'azul' ? '' : 'azul';
    document.documentElement.classList.add('cambiando-tema');
    aplicarTema(nuevo);
    guardar('doof_tema', nuevo);
    setTimeout(() => document.documentElement.classList.remove('cambiando-tema'), 400);
  }

  aplicarTema(leerGuardado('doof_tema'));

  function ponerBase(url) {
    S.base = url;
    if (ES_REMOTO) guardar('doof_base', url);
  }

  async function api(ruta, opciones = {}, tiempoMs = 20000, silencioso = false) {
    if (ES_REMOTO && !S.base) {
      const err = new Error('sin conexión con la PC');
      err.sinRed = true;
      throw err;
    }
    // Con tiempo máximo: si la PC se apaga de golpe, una consulta abierta puede quedar colgada sin fallar nunca.
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), tiempoMs);
    try {
      let r;
      try {
        r = await fetch(S.base + '/api' + ruta, {
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          ...opciones,
          signal: control.signal,
          headers: { ...(S.token ? { 'X-Doof-Token': S.token } : {}), ...(opciones.headers || {}) },
        });
      } catch (e) {
        const err = new Error('sin conexión con la PC');
        err.sinRed = true;
        throw err;
      }
      let datos = {};
      try { datos = await r.json(); } catch (e) { /* respuesta sin JSON */ }
      if (r.status === 401) {
        if (!silencioso) mostrarLogin('Ese token ya no sirve.');
        const err = new Error('no autorizado');
        err.status = 401;
        throw err;
      }
      if (!r.ok) {
        const err = new Error(datos.error || ('error ' + r.status));
        err.status = r.status;
        throw err;
      }
      return datos;
    } finally {
      clearTimeout(reloj);
    }
  }

  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  // Cifrado con autenticación: si esto abre, la dirección la publicó quien tiene el token. Por eso la app se la
  // cree y le manda el token, aunque el archivo esté en un repo público.
  async function abrirSobre(sobre) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(S.token), 'PBKDF2', false, ['deriveKey']);
    const clave = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64(sobre.sal), iterations: sobre.iteraciones },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(sobre.iv) }, clave, b64(sobre.cifrado));
    const datos = JSON.parse(new TextDecoder().decode(claro));
    if (!PATRON_TUNEL.test(datos.url)) throw new Error('dirección inválida');
    return datos;
  }

  let proximaLecturaApi = 0;
  let etagDireccionApi = '';
  let datosDireccionApi = null;

  async function fetchConTiempo(url, opciones = {}, ms = 8000) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), ms);
    try {
      return await fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer', ...opciones, signal: control.signal });
    } finally {
      clearTimeout(reloj);
    }
  }

  async function leerDireccionPublicada() {
    let desdeRaw = null;
    let errorRaw = null;
    try {
      const r = await fetchConTiempo(`${URL_DIRECCION_RAW}?_=${Date.now()}`, {}, 8000);
      if (r.ok) {
        desdeRaw = await abrirSobre(await r.json());
        if (desdeRaw.url && desdeRaw.url !== S.base) return desdeRaw;
      } else {
        errorRaw = new Error('raw GitHub respondió ' + r.status);
      }
    } catch (e) {
      if (e.name === 'OperationError') throw e;
      errorRaw = e;
    }

    // Solo consulta api.github.com si raw falló o devolvió en caché la dirección vieja que ya probamos y no responde.
    // Usa ETag (`If-None-Match`): un 304 Not Modified no consume cupo de las 60 consultas/h de la API REST.
    if (Date.now() >= proximaLecturaApi) {
      try {
        const cabeceras = { Accept: 'application/vnd.github.raw' };
        if (etagDireccionApi) cabeceras['If-None-Match'] = etagDireccionApi;
        const r = await fetchConTiempo(URL_DIRECCION, { headers: cabeceras }, 8000);
        if (r.status === 304 && datosDireccionApi) return datosDireccionApi;
        if (r.ok) {
          const datos = await abrirSobre(await r.json());
          etagDireccionApi = r.headers.get('ETag') || '';
          datosDireccionApi = datos;
          return datos;
        }
        if (r.status === 403 || r.status === 429) proximaLecturaApi = Date.now() + ESPERA_SI_GITHUB_LIMITA_S * 1000;
        if (!desdeRaw) {
          const err = new Error('GitHub respondió ' + r.status);
          err.limiteGitHub = r.status === 403 || r.status === 429;
          throw err;
        }
      } catch (e) {
        if (e.name === 'OperationError') throw e;
        if (!desdeRaw) throw e;
      }
    }

    if (desdeRaw) return desdeRaw;
    throw errorRaw || new Error('no pude leer la dirección del túnel');
  }

  function sobreDelEnlace() {
    const m = location.hash.match(/^#s=(.+)$/);
    if (!m) return null;
    history.replaceState(history.state, '', location.pathname);
    try {
      return JSON.parse(atob(decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/')));
    } catch (e) {
      return null;
    }
  }

  // ---------------------------------------------------------------- conexión
  let despertadores = [];
  function despertar() { despertadores.splice(0).forEach((f) => f()); }

  function pausa(ms) {
    return new Promise((listo) => {
      const reloj = setTimeout(listo, ms);
      despertadores.push(() => { clearTimeout(reloj); listo(); });
    });
  }

  async function esperarVisible() {
    while (document.hidden) await pausa(60000);
  }

  const esperar = (ms, valor) => new Promise((listo) => setTimeout(() => listo(valor), ms));
  const T = { inicio: 0, enlinea: 0, alDia: 0, cache: 0 };     // tiempos (ms desde que abrió la página) para el diagnóstico del menú

  // /arranque entrega en un viaje lo que antes eran seis; con "ligera" solo se pregunta si la PC vive (volver al primer plano).
  async function probarBase(ms = 10000, ligera = false) {
    if (ES_REMOTO && !S.base) return 'sin-red';
    if (!ligera && !S.sinArranque) {
      try {
        const d = await api('/arranque' + (leerGuardado('doof_conv') ? '?conv=' + encodeURIComponent(leerGuardado('doof_conv')) : ''), {}, ms, true);
        S.arranque = d;
        S.salud = !!d.hud;
        return 'ok';
      } catch (e) {
        if (e.status === 401) return 'token';
        if (e.status !== 404) return 'sin-red';
        S.sinArranque = true;       // puente viejo, recién actualizado Pages: sigue por /salud
      }
    }
    try {
      const d = await api('/salud', {}, ms, true);
      S.salud = !!d.hud;
      return d.auth ? 'ok' : 'token';
    } catch (e) {
      return 'sin-red';
    }
  }

  let lecturasDeDireccion = 0;
  let proximaLectura = 0;
  let ultimaLecturaForzada = 0;

  // Al volver a primer plano o recuperar señal, el espaciado de lecturas no debe tener a la app esperando 1-2 min con la dirección nueva ya publicada.
  function permitirLecturaYa() {
    if (S.conectado === true || Date.now() - ultimaLecturaForzada < 10000) return;
    ultimaLecturaForzada = Date.now();
    proximaLectura = 0;
    lecturasDeDireccion = Math.min(lecturasDeDireccion, 2);
  }

  // La dirección nueva, 'token' si el sobre no abre con este token, o null si no toca leer o no se pudo.
  async function direccionPublicadaSiToca() {
    if (Date.now() < proximaLectura) return null;
    proximaLectura = Date.now() + espacioEntreLecturasS(lecturasDeDireccion++) * 1000;
    try {
      return (await leerDireccionPublicada()).url;
    } catch (e) {
      return e.name === 'OperationError' ? 'token' : null;
    }
  }

  async function intentarConexion() {
    if (S.sobreEnlace) {
      const sobre = S.sobreEnlace;
      S.sobreEnlace = null;
      // Un link viejo o mal pegado no debe sacar a nadie: si no abre, sigue el camino normal.
      try { ponerBase((await abrirSobre(sobre)).url); } catch (e) { /* nada */ }
    }
    const baseInicial = S.base;
    const prueba = probarBase();
    let primera = await Promise.race([prueba, esperar(3000, 'lenta')]);
    let lectura = null;
    if (primera === 'lenta') {
      // La dirección guardada no contesta en 3 s: busca la nueva en paralelo. Si llega una distinta antes de que venza la vieja, cambia de inmediato.
      if (ES_REMOTO) {
        lectura = direccionPublicadaSiToca();
        const ganador = await Promise.race([
          prueba.then((r) => ({ tipo: 'prueba', r })),
          lectura.then((u) => ({ tipo: 'lectura', u })),
        ]);
        if (ganador.tipo === 'lectura') {
          if (ganador.u === 'token') return 'token';
          if (ganador.u && ganador.u !== baseInicial) {
            ponerBase(ganador.u);
            return probarBase();
          }
          primera = await prueba;
        } else {
          primera = ganador.r;
        }
      } else {
        primera = await prueba;
      }
    }
    if (primera !== 'sin-red' || !ES_REMOTO) return primera;
    const url = await (lectura || direccionPublicadaSiToca());
    if (url === 'token') return 'token';
    if (!url || url === S.base) return 'sin-red';
    ponerBase(url);
    return probarBase();
  }

  async function ponerseAlDia() {
    let d = S.arranque;
    S.arranque = null;
    if (!d) {
      // Puente sin /arranque: lo mismo, pero en paralelo y no en fila.
      const sinSerFatal = (e) => { if (e.status === 401) throw e; return null; };
      const convGuardada = leerGuardado('doof_conv');
      const [nov, ses, conv, apr, hue] = await Promise.all([
        api('/novedades?desde=-1', {}, 15000),
        convGuardada ? api('/conversaciones/' + encodeURIComponent(convGuardada)).catch(sinSerFatal) : Promise.resolve(null),
        api('/conversaciones').catch(sinSerFatal),
        api('/aprobaciones').catch(sinSerFatal),
        api('/huella').catch(sinSerFatal),
      ]);
      d = { ciclo: nov.ciclo, ultimo: nov.ultimo, sesion: ses, sesion_id: ses ? convGuardada : null, conversaciones: conv, aprobaciones: apr, huella: hue };
    }
    // Tras una caída breve el cursor sigue valiendo y /novedades entrega lo perdido. Solo se recarga todo si el puente reinició.
    if (d.ciclo !== S.ciclo || !S.cargado) {
      S.ciclo = d.ciclo;
      S.cursor = d.ultimo;
      if (d.sesion && d.sesion_id) {
        S.sesion = d.sesion_id;
        S.mensajes = (d.sesion.mensajes || []).map(normalizarMensaje).slice(-MAX_MENSAJES);
      } else if (d.hud !== false && Array.isArray(d.conversaciones) && leerGuardado('doof_conv')) {
        // El chat que recordaba ya no existe (se borró o se podó): se parte de uno nuevo, que se crea al escribir.
        S.sesion = null;
        guardar('doof_conv', '');
      }
      S.cargado = true;           // sin sesión es un chat nuevo, o el HUD caído: la app igual abre, en modo sin conexión
      S.evitarRepetidos = true;     // lo que llegó entre el cursor y la sesión vendría dos veces
      pintarMensajes();
    }
    S.conversaciones = Array.isArray(d.conversaciones) ? d.conversaciones : (S.conversaciones || []);
    S.aprobaciones = d.aprobaciones?.pendientes || [];
    S.huellaRegistrada = !!d.huella?.registrada;
    pintarAprobaciones();
    pintarInicio();
    actualizarBarra();
    T.alDia = Math.round(performance.now());
    guardarCache();
    if (!S.enlaceInicialVisto) {
      S.enlaceInicialVisto = true;
      // Deep link desde una notificación: ?sesion=<id> abre ese archivo.
      const params = new URLSearchParams(location.search);
      const sesion = params.get('sesion');
      const novedad = params.get('novedad');      // el push de una novedad: abre (o crea) el chat que parte de ella
      if (sesion) {
        history.replaceState(history.state, '', location.pathname);
        verConversacion(sesion);
      } else if (novedad && /^[0-9a-f]{12}$/.test(novedad)) {
        history.replaceState(history.state, '', location.pathname);
        abrirNovedad(novedad);
      } else if (['luz', 'usdt', 'radio', 'pc', 'agentes', 'novedades', 'investigador'].includes(params.get('seccion'))) {
        // El menú de la bandeja de la PC: "Luz" y "USDT" abren la ventana ya en esa sección.
        const seccion = params.get('seccion');
        history.replaceState(history.state, '', location.pathname);
        irASeccion(seccion);
      } else if (params.get('nuevo') === '1') {
        history.replaceState(history.state, '', location.pathname);
        nuevaConversacion(false);
      }
    }
  }

  // ---------------------------------------------------------------- aprobaciones con huella
  const b64uABytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const bytesAB64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const huellaDisponible = () => ES_REMOTO && !!window.PublicKeyCredential;

  function postJson(ruta, cuerpo = {}) {
    return api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  }

  async function cargarAprobaciones() {
    try {
      const [a, h] = await Promise.all([api('/aprobaciones'), api('/huella')]);
      S.aprobaciones = a.pendientes || [];
      S.huellaRegistrada = !!h.registrada;
    } catch (e) {
      S.aprobaciones = [];
    }
    pintarAprobaciones();
  }

  function mensajeDeHuella(e) {
    // NotAllowedError es lo que da Android si se cancela el diálogo o vence: no es una falla del servidor.
    if (e.name === 'NotAllowedError') return 'Cancelaste la huella: no hice nada.';
    if (e.name === 'InvalidStateError') return 'Este teléfono ya tiene la huella activada.';
    return e.message || 'No pude verificar la huella.';
  }

  async function aplicarResultadoAprobacion(aprobacion, resultado) {
    if (aprobacion.tipo === TIPO_APAGAR) {
      ponerCuentaApagado(resultado.apagado_faltan_seg || 0);
      pintarPc();
    } else if (aprobacion.tipo === TIPO_RESPONDER) {
      // Contesta por el chat de Doof cuando el agente termine: aquí no hay nada que esperar en pantalla.
      avisar('Enviado. Te aviso por el chat cuando conteste.');
      await cargarAprobaciones();
      await cargarAgentes();
      return true;
    } else if (aprobacion.tipo === TIPO_CONTACTAR) {
      avisar(`Enviado a Antigravity en «${resultado.proyecto || 'el proyecto'}». Te aviso por el chat cuando termine.`);
      await cargarAprobaciones();
      await cargarAgentes();
      return true;
    } else if (aprobacion.tipo === TIPO_LLAVE) {
      await window.MiniDoof.instalar(resultado.clave);
      await cargarAprobaciones();
      avisar('Llave instalada. Ya sirve con la PC apagada.');
      await irASeccion('mini');
      return true;
    } else {
      S.esperando = true;
      S.desde = Date.now();
      S.herramienta = aprobacion.tipo === TIPO_PAGO ? 'pago_aprobado' : 'mandar_whatsapp';
      irAChat();
      pintarMensajes();
    }
    return false;
  }

  async function confirmarConHuella(aprobacion, boton) {
    boton.disabled = true;
    try {
      const o = await postJson(`/aprobaciones/${aprobacion.id}/opciones`);
      const firma = await navigator.credentials.get({ publicKey: {
        ...o,
        challenge: b64uABytes(o.challenge),
        allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64uABytes(c.id) })),
      } });
      const r = firma.response;
      const resultado = await postJson(`/aprobaciones/${aprobacion.id}/confirmar`, {
        id: firma.id,
        rawId: bytesAB64u(firma.rawId),
        type: firma.type,
        response: {
          clientDataJSON: bytesAB64u(r.clientDataJSON),
          authenticatorData: bytesAB64u(r.authenticatorData),
          signature: bytesAB64u(r.signature),
          userHandle: r.userHandle ? bytesAB64u(r.userHandle) : null,
        },
        clientExtensionResults: firma.getClientExtensionResults(),
      });
      if (await aplicarResultadoAprobacion(aprobacion, resultado)) return;
    } catch (e) {
      avisar(mensajeDeHuella(e));
    }
    await cargarAprobaciones();
  }

  async function confirmarLocalEnPc(aprobacion, boton) {
    boton.disabled = true;
    try {
      const resultado = await postJson(`/aprobaciones/${aprobacion.id}/confirmar-local`);
      if (await aplicarResultadoAprobacion(aprobacion, resultado)) return;
    } catch (e) {
      avisar(e.message || 'No pude confirmarlo en la PC.');
    }
    await cargarAprobaciones();
  }

  async function cancelarAprobacion(aprobacion) {
    try {
      await postJson(`/aprobaciones/${aprobacion.id}/cancelar`);
      const avisos = { [TIPO_APAGAR]: 'Cancelado: la PC sigue prendida.', [TIPO_PAGO]: 'Cancelado: no se movió nada.', [TIPO_LLAVE]: 'Cancelado: la llave no salió de la PC.', [TIPO_RESPONDER]: 'Cancelado: no le dije nada al agente.', [TIPO_CONTACTAR]: 'Cancelado: no abrí ningún agente.' };
      avisar(avisos[aprobacion.tipo] || 'Cancelado: no envié nada.');
    } catch (e) {
      avisar('No pude cancelarlo: ' + e.message);
    }
    await cargarAprobaciones();
  }

  async function pedirCodigo(boton) {
    boton.disabled = true;
    try {
      await postJson('/huella/codigo');
      S.pidiendoCodigo = true;
      avisar('Te mandé el código por Telegram.');
    } catch (e) {
      avisar(e.message);
    }
    pintarAprobaciones();
  }

  async function activarHuella(codigo, boton) {
    boton.disabled = true;
    try {
      const o = await postJson('/huella/registro/opciones', { codigo });
      const nueva = await navigator.credentials.create({ publicKey: {
        ...o,
        challenge: b64uABytes(o.challenge),
        user: { ...o.user, id: b64uABytes(o.user.id) },
        excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64uABytes(c.id) })),
      } });
      const r = nueva.response;
      await postJson('/huella/registro', {
        id: nueva.id,
        rawId: bytesAB64u(nueva.rawId),
        type: nueva.type,
        response: {
          clientDataJSON: bytesAB64u(r.clientDataJSON),
          attestationObject: bytesAB64u(r.attestationObject),
          transports: r.getTransports ? r.getTransports() : [],
        },
        clientExtensionResults: nueva.getClientExtensionResults(),
      });
      S.pidiendoCodigo = false;
      avisar('Huella activada.');
    } catch (e) {
      avisar(mensajeDeHuella(e));
    }
    await cargarAprobaciones();
  }

  function botonDe(texto, alTocar, principal = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    if (principal) b.className = 'principal';
    b.addEventListener('click', () => alTocar(b));
    return b;
  }

  // Todo con textContent: el mensaje y el contacto salen del modelo, y aquí se aprueba. No pueden traer HTML que cambie lo que se ve.
  function tarjetaAprobacion(aprobacion) {
    const r = aprobacion.resumen || {};
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const titulo = document.createElement('h3');
    titulo.textContent = 'Revisa antes de enviar por WhatsApp';
    const para = document.createElement('p');
    para.className = 'para';
    para.textContent = 'Para: ' + [r.contacto, r.numero].filter(Boolean).join(' · ');
    caja.append(titulo, para);
    if (r.desde) {
      const desde = document.createElement('p');
      desde.className = 'para';
      desde.textContent = 'Desde: ' + r.desde;
      caja.append(desde);
    }
    if (r.mensaje) {
      const cuerpo = document.createElement('p');
      cuerpo.className = 'cuerpo';
      cuerpo.textContent = r.mensaje;
      caja.append(cuerpo);
    }
    if ((r.archivos || []).length) {
      const adjuntos = document.createElement('p');
      adjuntos.className = 'nota';
      adjuntos.textContent = 'Archivos: ' + r.archivos.join(', ');
      caja.append(adjuntos);
    }
    ponerAccionesDeHuella(caja, aprobacion, 'Enviar con huella', 'Para enviar desde la app, primero activa la huella en este teléfono.');
    return caja;
  }

  // Lo que se muestra viene de la pantalla de Ubii, ya comprobado por el piloto, y formateado en la PC: aquí no se hace ninguna cuenta.
  function tarjetaPago(aprobacion) {
    const r = aprobacion.resumen || {};
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const parrafo = (clase, texto) => {
      const p = document.createElement('p');
      p.className = clase;
      p.textContent = texto;
      return p;
    };
    const titulo = document.createElement('h3');
    titulo.textContent = 'Revisa antes de pagar';
    caja.append(titulo, parrafo('monto', r.monto || ''));
    if (r.equivalente) caja.append(parrafo('dato', r.equivalente));
    caja.append(parrafo('para', 'Para: ' + (r.contacto || '')));
    [['Banco', r.banco], ['Cédula', r.documento], ['Teléfono', r.telefono]].forEach(([etiqueta, valor]) => {
      if (valor) caja.append(parrafo('dato', `${etiqueta}: ${valor}`));
    });
    if (r.nuevo) {
      caja.append(parrafo('dato aparte', r.guardar_frecuente ? 'Destinatario nuevo: queda guardado en Ubii como frecuente.' : 'Destinatario nuevo: no se guarda en Ubii.'));
    }
    if (r.comprobante) caja.append(parrafo('dato aparte', r.comprobante));
    if ((r.pantalla || []).length) {
      const detalle = document.createElement('details');
      detalle.className = 'pantalla-ubii';
      const resumen = document.createElement('summary');
      resumen.textContent = 'Lo que dice la pantalla de Ubii';
      detalle.append(resumen, parrafo('nota', r.pantalla.join('\n')));
      caja.append(detalle);
    }
    ponerAccionesDeHuella(caja, aprobacion, 'Pagar con huella', 'Para pagar desde la app, primero activa la huella en este teléfono.');
    return caja;
  }

  function tarjetaApagado(aprobacion) {
    const margen = (aprobacion.resumen || {}).margen_seg;
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const titulo = document.createElement('h3');
    titulo.textContent = '¿Apagar la PC?';
    const cuerpo = document.createElement('p');
    cuerpo.className = 'cuerpo';
    cuerpo.textContent = `Se apaga ${margen} segundos después de aprobar. Lo que esté abierto sin guardar se pierde.`;
    const nota = document.createElement('p');
    nota.className = 'cuerpo';
    nota.textContent = 'Doof se apaga con ella: sin Telegram ni avisos, y desde la app no se puede volver a encender.';
    caja.append(titulo, cuerpo, nota);
    ponerAccionesDeHuella(caja, aprobacion, 'Apagar con huella', 'Para apagar desde la app, primero activa la huella en este teléfono.');
    return caja;
  }

  function tarjetaLlave(aprobacion) {
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const titulo = document.createElement('h3');
    titulo.textContent = 'Instalar la llave de Charlene';
    const cuerpo = document.createElement('p');
    cuerpo.className = 'cuerpo';
    cuerpo.textContent = ES_REMOTO
      ? 'Queda guardada en este teléfono y sirve con la PC apagada. Quien tenga el teléfono desbloqueado podrá encender la PC con ella.'
      : 'En esta PC la llave ya vive aquí: puedes instalarla directo sin huella para abrir Charlene.';
    caja.append(titulo, cuerpo);
    if (!ES_REMOTO) {
      const acciones = document.createElement('div');
      acciones.className = 'acciones';
      acciones.append(
        botonDe('Instalar en esta PC', async (b) => {
          b.disabled = true;
          try {
            await instalarLlaveLocalMini();
            avisar('Llave de Charlene instalada en esta PC.');
            await irASeccion('mini');
          } catch (e) {
            b.disabled = false;
            avisar('No pude instalarla: ' + e.message);
          }
        }, true),
        botonDe('Cancelar', () => cancelarAprobacion(aprobacion)),
      );
      caja.append(acciones);
    } else {
      ponerAccionesDeHuella(caja, aprobacion, 'Instalar con huella', 'Para instalarla, primero activa la huella en este teléfono.');
    }
    return caja;
  }

  function tarjetaRespuestaAgente(aprobacion) {
    const r = aprobacion.resumen || {};
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const titulo = document.createElement('h3');
    titulo.textContent = `Responderle a «${r.agente || 'el agente'}»`;
    const texto = document.createElement('p');
    texto.className = 'cuerpo agente-texto-a-enviar';
    texto.textContent = r.texto || '';
    const nota = document.createElement('p');
    nota.className = 'cuerpo';
    nota.textContent = 'Corre con los permisos normales de tu PC: lo que pida confirmación se niega y él te lo dirá. La terminal donde está abierto no verá este intercambio en vivo.';
    caja.append(titulo, texto, nota);
    ponerAccionesDeHuella(caja, aprobacion, 'Enviar con huella', 'Para responderle desde la app, primero activa la huella en este teléfono.');
    return caja;
  }

  function tarjetaContactoAgente(aprobacion) {
    const r = aprobacion.resumen || {};
    const caja = document.createElement('section');
    caja.className = 'aprobacion';
    const titulo = document.createElement('h3');
    titulo.textContent = `Contactar a ${r.agente || 'Antigravity'} en «${r.proyecto || 'el proyecto'}»`;
    const texto = document.createElement('p');
    texto.className = 'cuerpo agente-texto-a-enviar';
    texto.textContent = r.texto || '';
    const nota = document.createElement('p');
    nota.className = 'cuerpo';
    nota.textContent = 'Antigravity trabaja en segundo plano en ese proyecto y te avisa por el chat cuando termine. También queda en Agentes para leerlo y seguir hablándole.';
    caja.append(titulo, texto, nota);
    ponerAccionesDeHuella(caja, aprobacion, 'Enviar con huella', 'Para contactar un agente desde la app, primero activa la huella en este teléfono.');
    return caja;
  }

  function ponerAccionesDeHuella(caja, aprobacion, textoPrincipal, textoSinHuella) {
    const acciones = document.createElement('div');
    acciones.className = 'acciones';
    if (!ES_REMOTO) {
      const textoLocal = textoPrincipal.replace(/\s+con huella$/i, '') + ' en esta PC';
      acciones.append(botonDe(textoLocal, (b) => confirmarLocalEnPc(aprobacion, b), true));
    } else if (!huellaDisponible()) {
      const nota = document.createElement('p');
      nota.className = 'nota';
      nota.textContent = 'La huella solo funciona en la app instalada del teléfono.';
      caja.append(nota);
    } else if (S.huellaRegistrada) {
      acciones.append(botonDe(textoPrincipal, (b) => confirmarConHuella(aprobacion, b), true));
    } else if (S.pidiendoCodigo) {
      const campo = document.createElement('input');
      campo.id = 'codigo-huella';
      campo.placeholder = 'Código de Telegram';
      campo.autocomplete = 'one-time-code';
      campo.setAttribute('aria-label', 'Código de Telegram');
      caja.append(campo);
      acciones.append(botonDe('Activar huella', (b) => activarHuella(campo.value, b), true));
    } else {
      const nota = document.createElement('p');
      nota.className = 'nota';
      nota.textContent = textoSinHuella;
      caja.append(nota);
      acciones.append(botonDe('Activar huella', pedirCodigo, true));
    }
    acciones.append(botonDe('Cancelar', () => cancelarAprobacion(aprobacion)));
    caja.append(acciones);
  }

  const esDeOtraSeccion = (a) => a.tipo === TIPO_APAGAR || a.tipo === TIPO_LLAVE
    || (a.tipo === TIPO_RESPONDER && a.resumen?.origen !== 'chat')
    || (a.tipo === TIPO_CONTACTAR && a.resumen?.origen !== 'chat');

  // La de apagar vive en la sección PC: en el chat, un botón de apagar junto a lo que se escribe sería un mal toque esperando a pasar.
  function pintarAprobaciones() {
    const caja = $('#aprobaciones');
    const cajaPc = $('#pc-aprobacion');
    const escrito = $('#codigo-huella')?.value;
    const delChat = S.aprobaciones.filter((a) => !esDeOtraSeccion(a));
    caja.textContent = '';
    cajaPc.textContent = '';
    $('#agente-aprobacion').textContent = '';
    S.aprobaciones.filter((a) => a.tipo === TIPO_RESPONDER).slice(0, 1).forEach((a) => $('#agente-aprobacion').appendChild(tarjetaRespuestaAgente(a)));
    S.aprobaciones.filter((a) => a.tipo === TIPO_CONTACTAR).slice(0, 1).forEach((a) => $('#agente-aprobacion').appendChild(tarjetaContactoAgente(a)));
    pintarResponder();
    pintarContactar();
    delChat.forEach((a) => caja.appendChild(
      a.tipo === TIPO_PAGO ? tarjetaPago(a)
        : a.tipo === TIPO_RESPONDER ? tarjetaRespuestaAgente(a)
        : a.tipo === TIPO_CONTACTAR ? tarjetaContactoAgente(a)
        : tarjetaAprobacion(a)
    ));
    S.aprobaciones.filter((a) => a.tipo === TIPO_APAGAR).slice(0, 1).forEach((a) => cajaPc.appendChild(tarjetaApagado(a)));
    S.aprobaciones.filter((a) => a.tipo === TIPO_LLAVE).slice(0, 1).forEach((a) => cajaPc.appendChild(tarjetaLlave(a)));
    if (escrito && $('#codigo-huella')) $('#codigo-huella').value = escrito;
    if (S.vista === 'pc') pintarAccesoMini();
    caja.hidden = !delChat.length;
    document.body.classList.toggle('con-aprobacion', delChat.length > 0);     // el aviso flotante no debe tapar sus botones; la de apagar no está abajo
    if (S.vista === 'pc') pintarAccionesPc();
  }

  async function conectar() {
    if (S.conectando) return;
    S.conectando = true;
    const vuelta = ++S.vuelta;
    let intento = 0;
    T.inicio = Math.round(performance.now());
    try {
      while (vuelta === S.vuelta) {
        await esperarVisible();
        const resultado = await intentarConexion();
        if (vuelta !== S.vuelta) return;
        if (resultado === 'token') {
          mostrarLogin('Ese token no abre a Doof.');
          return;
        }
        if (resultado === 'ok') {
          lecturasDeDireccion = 0;
          proximaLectura = 0;
          // "En línea" apenas contestó la PC: el resto de la puesta al día ya no depende de ningún viaje largo.
          S.conectado = true;
          T.enlinea = Math.round(performance.now());
          actualizarEstado();
          try {
            await ponerseAlDia();
            if (vuelta !== S.vuelta) return;
            S.conectando = false;
            actualizarEstado();
            bucleNovedades(vuelta);
            cargarEstadoInicio();
            return;
          } catch (e) {
            if (e.status === 401) return;
          }
        }
        S.conectado = false;
        S.salud = false;
        actualizarEstado();
        await pausa(REINTENTOS_S[Math.min(intento, REINTENTOS_S.length - 1)] * 1000);
        intento += 1;
      }
    } finally {
      if (vuelta === S.vuelta) S.conectando = false;
    }
  }

  async function bucleNovedades(vuelta) {
    let fallosSeguidos = 0;
    while (vuelta === S.vuelta) {
      await esperarVisible();
      try {
        const d = await api(`/novedades?desde=${S.cursor}&espera=${ESPERA_NOVEDADES_S}&pantalla=${PANTALLA}`, {}, (ESPERA_NOVEDADES_S + 10) * 1000);
        if (vuelta !== S.vuelta) return;
        fallosSeguidos = 0;
        S.conectado = true;
        S.salud = !!d.hud;
        actualizarEstado();
        if (d.ciclo !== S.ciclo || d.perdidos) {
          S.ciclo = d.ciclo;
          S.cursor = d.ultimo;
          await cargarSesion();
          S.evitarRepetidos = true;
          pintarMensajes();
          pintarInicio();
          continue;
        }
        S.cursor = d.ultimo;
        d.eventos.forEach((e) => manejarEvento(e.tipo, e.datos || {}));
        if (d.eventos.length) S.evitarRepetidos = false;
      } catch (e) {
        if (vuelta !== S.vuelta || e.status === 401) return;
        if (e.status === 429) { await pausa(60000); continue; }
        // Un microcorte de señal o reconexión de 2 s de cloudflared no debe tumbar la sesión de golpe: reintenta una vez en el mismo túnel.
        if (fallosSeguidos === 0) {
          fallosSeguidos = 1;
          await pausa(2000);
          continue;
        }
        conectar();
        return;
      }
    }
  }

  async function revisarAlVolver() {
    permitirLecturaYa();
    despertar();
    if (!$('#login').hidden || S.conectando) return;
    // El sistema pudo congelar la consulta abierta mientras la app estaba en segundo plano: esto no la espera.
    if ((await probarBase(6000, true)) !== 'ok') { conectar(); return; }
    // Y la consulta larga que quedó abierta suele estar muerta: Android la deja colgando hasta su tiempo máximo (35 s), y la respuesta de Doof que
    // llegó mientras tanto no aparecía hasta entonces (14 nov 2026). Se abre otra ya desde el mismo cursor: el buzón del puente guarda lo que llegó.
    if (!S.conectando && S.conectado === true && S.cursor >= 0) bucleNovedades(++S.vuelta);
  }

  // Al salir de la app: el puente deja de contar esta pantalla y la próxima respuesta de Doof llega por push. keepalive porque la página se congela enseguida.
  function avisarQueSeOculta() {
    if ((ES_REMOTO && !S.base) || !S.token) return;
    try {
      fetch(S.base + '/api/oculta', {
        method: 'POST', keepalive: true, cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'X-Doof-Token': S.token },
        body: JSON.stringify({ pantalla: PANTALLA }),
      }).catch(() => {});
    } catch (e) { /* sin aviso, el push sale igual cuando venza la consulta abierta */ }
  }

  // ---------------------------------------------------------------- estado visual
  function actualizarEstado() {
    const pill = $('#estado-pc');
    let clase = 'conectando';
    let texto = 'Conectando…';
    if (S.conectado === true && S.salud !== false) { clase = 'conectado'; texto = 'PC en línea'; }
    else if (S.conectado === false || S.salud === false) { clase = 'sin-conexion'; texto = 'PC sin conexión'; }
    pill.className = 'pastilla-estado ' + clase;
    pill.querySelector('span').textContent = texto;

    const enMini = S.vista === 'mini';
    const chipModo = $('#btn-modo-mini');
    if (enMini && xboxMiniDisponible() && chipModo) {
      const xboxActivo = modoXboxMiniActivo();
      $('#barra-sub').hidden = true;
      chipModo.hidden = false;
      chipModo.classList.toggle('xbox', xboxActivo);
      chipModo.textContent = xboxActivo ? 'Xbox (xllama) · ⇄ Pi' : `${textoConexionMini() || 'Raspberry'} · ⇄ Xbox`;
      chipModo.setAttribute('aria-label', xboxActivo ? 'Modo Xbox. Toca para cambiar a Raspberry' : 'Modo Raspberry. Toca para cambiar a Xbox');
    } else {
      if (chipModo) chipModo.hidden = true;
      $('#barra-sub').hidden = false;
      $('#barra-sub').textContent = enMini ? textoConexionMini() : S.soloLectura ? 'solo lectura' : texto;
    }

    const mostrar = (S.conectado === false || S.salud === false) && !S.soloLectura;
    $('#banda').hidden = !mostrar;
    if (mostrar) $('#banda-texto').textContent = 'PC sin conexión · reintentando…';
    $('#banda-mini').hidden = S.vista === 'mini';
    alCambiarConexionMini();
    pintarEstadoCasa();
    pintarMenuConexion();
  }

  function actualizarBarra() {
    document.body.dataset.vista = S.vista;
    $('#vista-inicio').classList.toggle('activa', S.vista === 'inicio');
    $('#vista-chat').classList.toggle('activa', S.vista === 'chat');
    $('#vista-luz').classList.toggle('activa', S.vista === 'luz');
    $('#vista-pc').classList.toggle('activa', S.vista === 'pc');
    $('#vista-usdt').classList.toggle('activa', S.vista === 'usdt');
    $('#vista-radio')?.classList.toggle('activa', S.vista === 'radio');      // la pinta radio.js, que mira body[data-vista]
    $('#vista-presencia').classList.toggle('activa', S.vista === 'presencia');
    $('#vista-novedades').classList.toggle('activa', S.vista === 'novedades');
    $('#vista-agentes').classList.toggle('activa', S.vista === 'agentes');
    $('#vista-investigador')?.classList.toggle('activa', S.vista === 'investigador');
    $('#vista-mini').classList.toggle('activa', S.vista === 'mini');
    $('#vista-agente-p')?.classList.toggle('activa', S.vista === 'agente-p');
    // En el teléfono manda el ☰ de la izquierda (el gesto atrás de Android sigue volviendo a Inicio); la flecha queda para la pantalla ancha.
    $('#btn-atras').hidden = S.vista === 'inicio' || esTelefono();
    $('#btn-nueva-barra').hidden = !['inicio', 'chat', 'mini'].includes(S.vista);
    // Solo con un chat de la app abierto (los viejos de Telegram/HUD son de lectura), o uno de Charlene.
    $('#btn-borrar-chat').hidden = !((S.vista === 'chat' && S.sesion && !S.soloLectura) || (S.vista === 'mini' && mini.chat));
    $('#btn-chats-mini').hidden = !(S.vista === 'mini' && window.MiniDoof.instalada());
    $('#btn-historial').hidden = false;
    $('#barra-titulo').textContent = S.vista === 'chat' && S.soloLectura && S.inicioVista
      ? capitalizar(fechaLarga(new Date(S.inicioVista)))
      : TITULOS_DE_VISTA[S.vista] || 'Doof';
    $('#aviso-lectura').hidden = !(S.vista === 'chat' && S.soloLectura);
    actualizarEstado();
    acomodarEscritorio();
  }

  // ---------------------------------------------------------------- escritorio
  // En una ventana ancha (la de la bandeja agrandada, o el navegador de la PC) la app era el teléfono metido en una columna de 640 px con
  // vacío a los lados. Desde 700 px hay riel de secciones; desde 1100, lateral con los chats y, mientras se conversa, el estado de la casa a la
  // derecha. No se duplica nada: el panel de la casa es el mismo bloque del inicio, mudado de sitio, y la lista de chats usa filaConversacion.
  // Debajo de 700 px esto no hace nada visible y el teléfono queda como estaba.
  const ANCHO_MEDIO = window.matchMedia('(min-width: 700px)');
  const ANCHO_ESCRITORIO = window.matchMedia('(min-width: 1100px)');
  const esEscritorio = () => ANCHO_ESCRITORIO.matches;
  const esTelefono = () => !ANCHO_MEDIO.matches;
  const panelCasaVisible = () => esEscritorio() && (S.vista === 'chat' || S.vista === 'mini');
  let panelCasaEstaba = false;

  function acomodarEscritorio() {
    if (!$('#lateral')) return;        // HTML viejo del caché junto a este app.js: sigue como teléfono
    $('#lateral').inert = esTelefono() && !lateralAbierta();     // cerrado y fuera de la pantalla: ni el foco ni el lector entran
    document.body.classList.toggle('ancho-medio', ANCHO_MEDIO.matches);
    document.body.classList.toggle('escritorio', esEscritorio());
    const conPanel = panelCasaVisible();
    document.body.classList.toggle('con-panel', conPanel);
    const casa = $('#estado-casa');
    if (casa) {
      if (conPanel && casa.parentElement !== $('#panel-casa-hueco')) $('#panel-casa-hueco').appendChild(casa);
      else if (!conPanel && casa.parentElement !== $('#vista-inicio')) $('#vista-inicio').insertBefore(casa, $('#chips'));
    }
    for (const b of $$('#lateral .lateral-item[data-destino]')) {
      const actual = b.dataset.destino === S.vista;
      b.classList.toggle('actual', actual);
      if (actual) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    // Con la lateral a la vista, o en el teléfono, "Doof" arriba del chat no dice nada: el título del chat sí.
    if ((esEscritorio() || esTelefono()) && S.vista === 'chat' && !S.soloLectura) {
      const conv = S.sesion && (S.conversaciones || []).find(c => c.id === S.sesion);
      $('#barra-titulo').textContent = conv ? tituloConversacion(conv) : 'Conversación nueva';
    }
    pintarLateral();
    if (conPanel && !panelCasaEstaba) cargarEstadoInicio();     // las tarjetas se renuevan solas mientras se ven, también aquí
    panelCasaEstaba = conPanel;
  }

  function pintarLateral() {
    const caja = $('#lateral-lista');
    if (!caja || !(esEscritorio() || lateralAbierta())) return;
    const filtro = normalizar(S.filtroLateral || '');
    const lista = (S.conversaciones || [])
      .filter(c => c.cantidad > 0)
      .filter(c => !filtro || normalizar((c.titulo || '') + ' ' + (c.adelanto || '')).includes(filtro));
    caja.textContent = '';
    if (!lista.length) {
      const vacio = document.createElement('p');
      vacio.className = 'lateral-vacio';
      vacio.textContent = filtro ? 'No hay nada que diga eso.' : 'Tus chats van a aparecer aquí.';
      caja.appendChild(vacio);
      return;
    }
    let grupoAnterior = '';
    for (const c of lista) {
      const grupo = grupoFecha(c.actualizada || c.inicio);
      if (grupo !== grupoAnterior) {
        const etiqueta = document.createElement('div');
        etiqueta.className = 'grupo';
        etiqueta.textContent = grupo;
        caja.appendChild(etiqueta);
        grupoAnterior = grupo;
      }
      const fila = filaConversacion(c, true);
      if (S.vista !== 'chat') fila.classList.remove('actual');      // resaltado solo si ese chat es lo que se está mirando
      fila.title = tituloConversacion(c);
      caja.appendChild(fila);
    }
  }

  function enfocarBuscadorLateral() {
    const buscador = $('#lateral-buscar');
    if (!buscador) return;
    buscador.focus();
    buscador.select();
  }

  function enfocarEntrada() {
    if (S.vista !== 'inicio' && S.vista !== 'chat') irAChat();
    setTimeout(() => $('#entrada').focus(), 30);
  }

  const ATAJOS_SECCIONES = ['inicio', 'luz', 'pc', 'usdt', 'novedades', 'mini', 'investigador', 'agentes', 'agente-p'];
  const escribiendoEn = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

  // Ctrl+N y Ctrl+1..9 los reserva el navegador (ventana nueva, pestañas), por eso nueva conversación es Ctrl+Shift+O y las secciones van con Alt.
  function atajoEscritorio(e) {
    if (!ANCHO_MEDIO.matches || e.isComposing || !$('#login').hidden) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const tecla = e.key.toLowerCase();
    if (ctrl && !e.shiftKey && !e.altKey && tecla === 'k') {
      e.preventDefault();
      if (esEscritorio()) enfocarBuscadorLateral();
      else abrirHoja('hoja-historial');
    } else if (ctrl && e.shiftKey && !e.altKey && tecla === 'o') {
      e.preventDefault();
      nuevaConversacion(false);
      setTimeout(() => $('#entrada').focus(), 60);
    } else if (e.altKey && !ctrl && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
      e.preventDefault();
      alElegirDelMenu(ATAJOS_SECCIONES[Number(e.code.slice(5)) - 1]);
    } else if (e.key === '/' && !ctrl && !e.altKey && !escribiendoEn(e.target) && !hojaAbierta()) {
      e.preventDefault();
      enfocarEntrada();
    }
  }

  function cablearEscritorio() {
    const lateral = $('#lateral');
    if (!lateral) return;
    lateral.addEventListener('click', (e) => {
      const b = e.target.closest('.lateral-item[data-destino]');
      if (b) alElegirDelMenu(b.dataset.destino);
    });
    $('#lateral-nueva').addEventListener('click', () => {
      nuevaConversacion(false);
      setTimeout(() => $('#entrada').focus(), 60);
    });
    $('#lateral-ajustes').addEventListener('click', () => abrirHoja('hoja-menu'));
    const buscador = $('#lateral-buscar');
    buscador.addEventListener('input', () => { S.filtroLateral = buscador.value; pintarLateral(); });
    buscador.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        buscador.value = '';
        S.filtroLateral = '';
        pintarLateral();
        buscador.blur();
      } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        $('#lateral-lista .fila')?.focus();
      }
    });
    const alCambiarAncho = () => {
      if (!ANCHO_MEDIO.matches || lateralAbierta()) cerrarHojasUI();     // un diálogo centrado no tiene sentido al volver a teléfono, ni el panel del teléfono en la PC
      acomodarEscritorio();
    };
    ANCHO_MEDIO.addEventListener('change', alCambiarAncho);
    ANCHO_ESCRITORIO.addEventListener('change', alCambiarAncho);

    // Arrastrar un archivo sobre la ventana: que se vea dónde cae. Soltar ya lo manejaba cablear().
    let capas = 0;
    const tieneArchivos = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    document.addEventListener('dragenter', (e) => {
      if (!tieneArchivos(e) || !$('#login').hidden) return;
      capas++;
      document.body.classList.add('arrastrando');
    });
    document.addEventListener('dragleave', (e) => {
      if (!tieneArchivos(e)) return;
      capas = Math.max(0, capas - 1);
      if (!capas) document.body.classList.remove('arrastrando');
    });
    document.addEventListener('drop', () => {
      capas = 0;
      document.body.classList.remove('arrastrando');
    });
  }

  // ---------------------------------------------------------------- historial: "atrás"
  // Cada capa que tapa lo de abajo (una vista distinta de Inicio, una hoja, el visor de imagen) lleva su propia entrada en el historial y "atrás" cierra
  // solo la de arriba. Antes las hojas no apilaban nada: con el menú abierto en Inicio el gesto de Android no tenía qué retroceder y cerraba la app.
  // Debajo de todo hay una guarda ('raiz'): el primer atrás desde Inicio avisa y el segundo sale de verdad.
  // Todo cambio del historial pasa por una cola: history.back() es asíncrono y empujar justo después caía sobre la entrada equivocada.
  const H = { capas: [], ignorar: 0, alVolver: null, cola: Promise.resolve(), relojGuarda: null };
  const enCola = (f) => { H.cola = H.cola.then(f).catch(() => {}); return H.cola; };

  function guarda() {
    if (history.state?.doof === 'raiz') history.pushState({ doof: 'app' }, '');
  }

  function empujarCapa(tipo) {
    H.capas.push(tipo);
    const n = H.capas.length;
    enCola(() => { guarda(); history.pushState({ doof: 'capa', n }, ''); });
  }

  function quitarCapas(cuantas) {
    const n = Math.min(cuantas, H.capas.length);
    if (n <= 0) return Promise.resolve();
    H.capas.length -= n;
    return enCola(() => new Promise((listo) => {
      H.ignorar += 1;
      const terminar = () => {
        if (H.alVolver === terminar) { H.alVolver = null; H.ignorar = Math.max(0, H.ignorar - 1); }   // popstate no llegó: no se queda esperando
        listo();
      };
      H.alVolver = terminar;
      setTimeout(terminar, 500);
      history.go(-n);
    }));
  }

  function iniciarHistorial() {
    const e = history.state;
    if (e?.doof === 'capa') {
      // Recarga con capas apiladas: la app arranca en Inicio, así que se deshace lo que quedó encima.
      H.ignorar = 1;
      setTimeout(() => { H.ignorar = 0; }, 800);
      history.go(-(e.n || 1));
    } else if (!e?.doof) {
      history.replaceState({ doof: 'raiz' }, '');
      history.pushState({ doof: 'app' }, '');
    } else if (e.doof === 'raiz') {
      history.pushState({ doof: 'app' }, '');
    }
  }

  // El gesto o botón del sistema. El navegador ya sacó una entrada: aquí solo se cierra la capa que le correspondía.
  function alGestoAtras() {
    if (H.ignorar > 0) {
      H.ignorar -= 1;
      const f = H.alVolver;
      H.alVolver = null;
      if (f) f();
      return;
    }
    if (history.state?.doof === 'raiz') {
      H.capas.length = 0;
      cerrarVisorUI();
      cerrarPdfUI();
      cerrarHojasUI();
      if (S.vista !== 'inicio') irAInicioUI();
      avisar('Atrás otra vez para salir');
      clearTimeout(H.relojGuarda);
      H.relojGuarda = setTimeout(() => enCola(guarda), 2600);
      return;
    }
    const capa = H.capas.pop();
    if (capa === 'visor') cerrarVisorUI();
    else if (capa === 'pdf') cerrarPdfUI();
    else if (capa === 'hoja') cerrarHojasUI();
    else if (capa === 'vista') volverUI();
  }

  // Lo mismo, pedido por la barra o por Escape: aquí sí hay que sacar la entrada del historial.
  function atras() {
    const tope = H.capas[H.capas.length - 1];
    if (tope === 'visor') cerrarVisor();
    else if (tope === 'pdf') cerrarPdf();
    else if (tope === 'hoja') cerrarHojas();
    else if (S.vista !== 'inicio') volver();
  }

  function irAInicioUI() {
    if (S.vista === 'inicio') return;
    S.vista = 'inicio';
    actualizarBarra();
    cerrarHojasUI();
    pintarInicio();
    cargarEstadoInicio();
  }

  function irAInicio() {
    cerrarVisorUI();
    cerrarHojasUI();
    irAInicioUI();
    quitarCapas(H.capas.length);
  }

  // Entre vistas no se apilan entradas: la capa 'vista' es una sola y "atrás" siempre vuelve al inicio.
  function entrarAVista(vista) {
    cerrarHojas();
    S.vista = vista;
    actualizarBarra();
    if (!H.capas.includes('vista')) empujarCapa('vista');
  }

  function irAChat() {
    if (S.vista !== 'chat') entrarAVista('chat');
    pintarMensajes();
    setTimeout(() => alFinal(true), 30);
  }

  async function irASeccion(vista) {
    cerrarHojas();
    if (S.soloLectura) await volverActiva(false);
    if (S.vista !== vista) entrarAVista(vista);
    pintarAprobaciones();
    if (vista === 'luz') pintarLuz();
    else if (vista === 'usdt') pintarUsdt();
    else if (vista === 'radio') { /* radio.js entra solo al ver body[data-vista="radio"] */ }
    else if (vista === 'presencia') pintarPresencia();
    else if (vista === 'novedades') pintarNovedades();
    else if (vista === 'agentes') pintarAgentes();
    else if (vista === 'investigador') pintarInvestigador();
    else if (vista === 'mini') abrirMini();
    else if (vista === 'agente-p') abrirAgenteP();
    else { pintarPc(); pintarAccesoWacon(); pintarAccesoMini(); cargarServicioPcMini(); }
    $('#vista-' + vista).scrollTop = 0;
    refrescarSeccion();
  }

  async function irAlChatDesdeElMenu() {
    if (S.soloLectura) await volverActiva(true);
    else irAChat();
  }

  function alElegirDelMenu(destino) {
    if (destino === 'conversaciones' && esEscritorio()) { enfocarBuscadorLateral(); return; }     // en pantalla ancha los chats ya están en la lateral
    if (destino === 'conversaciones') { abrirHoja('hoja-historial'); return; }     // una hoja reemplaza a la otra: no apila entradas
    cerrarHojas();
    if (destino === 'inicio') {
      if (S.soloLectura) volverActiva(false);
      else irAInicio();
    } else if (destino === 'chat') irAlChatDesdeElMenu();
    else irASeccion(destino);
  }

  async function volverActiva(abrirChat = false) {
    S.soloLectura = false;
    S.inicioVista = null;
    S.sesionVista = null;
    try {
      await cargarSesion();
    } catch (e) {
      if (e.status === 401) return;
    }
    S.vista = abrirChat ? 'chat' : 'inicio';
    actualizarBarra();
    pintarMensajes();
    pintarInicio();
    if (abrirChat) {
      if (!H.capas.includes('vista')) empujarCapa('vista');
      setTimeout(() => alFinal(true), 30);
    } else {
      quitarCapas(H.capas.length);
      cargarEstadoInicio();
    }
  }

  function volverUI() {
    if (S.soloLectura) volverActiva(false);
    else irAInicioUI();
  }

  function volver() {
    if (S.soloLectura) volverActiva(false);
    else irAInicio();
  }

  // ---------------------------------------------------------------- investigador
  // El investigador.py corre como proceso aparte y escribe en investigador/investigador.db; el HUD lo lee en modo solo lectura y lo sirve aquí.
  // La entrevista ocurre en el chat con Doof (responder_borrador -> investigar_producto): esta sección muestra el pulso del proceso, el estado y el PDF.
  const REFRESCO_INVESTIGADOR_MS = 20000;
  const Inv = { datos: null, falla: null, leida: null, abierto: null, detalle: null, detalleFalla: null };
  const ESTADOS_INV = {
    pendiente: ['En cola', 'alerta'],
    buscando: ['Buscando', 'alerta'],
    esperando: ['Esperando respuestas', 'alerta'],
    cerrada: ['Terminada', 'bien'],
    error: ['Con error', 'mal'],
    cancelada: ['Cancelada', ''],
  };

  function estadoInvInfo(inv) {
    return ESTADOS_INV[inv.estado] || [inv.etiqueta || inv.estado || '—', inv.activa ? 'alerta' : ''];
  }

  function textoLatidoInv(d) {
    if (!d.vivo) return 'El proceso no está corriendo.';
    if (d.latido) return 'Último latido: ' + fechaCorta(d.latido);
    if (typeof d.segundos_latido === 'number') {
      const seg = Math.max(0, Math.round(d.segundos_latido));
      return seg < 60 ? `Último latido hace ${seg} s` : `Último latido hace ${Math.round(seg / 60)} min`;
    }
    return 'Proceso corriendo.';
  }

  async function irInvestigadorAChat(textoInicial) {
    cerrarHojas();
    if (S.soloLectura) await volverActiva(true);
    else irAChat();
    const entrada = $('#entrada');
    if (textoInicial && entrada && !entrada.value.trim()) {
      entrada.value = textoInicial;
      ajustarEntrada();
    }
    if (entrada) setTimeout(() => entrada.focus(), 60);
  }

  async function cargarInvestigador() {
    try {
      Inv.datos = await api('/investigador');
      Inv.falla = null;
      Inv.leida = new Date();
      if (Inv.abierto) {
        try {
          Inv.detalle = await api('/investigador/' + encodeURIComponent(Inv.abierto));
          Inv.detalleFalla = null;
        } catch (e) {
          if (e.status === 401) return;
          Inv.detalleFalla = e;
        }
      }
    } catch (e) {
      if (e.status === 401) return;
      Inv.datos = null;
      Inv.falla = e;
    }
    if (S.vista === 'investigador') pintarInvestigador();
  }

  function tarjetaInvestigacion(inv) {
    const activa = !!inv.activa;
    const card = elemento('button', 'inv-tarjeta' + (activa ? ' inv-activa' : ''));
    card.type = 'button';

    const cab = elemento('div', 'inv-cab');
    const tit = elemento('strong', 'inv-producto', inv.producto || '(sin nombre)');
    const [textoEst, claseEst] = estadoInvInfo(inv);
    const badge = elemento('span', 'inv-badge' + (claseEst ? ' inv-badge-' + claseEst : ''), textoEst);
    cab.append(tit, badge);
    card.append(cab);

    if (inv.pedido?.fuentes?.length) {
      card.append(elemento('p', 'inv-fuentes', 'Fuentes: ' + inv.pedido.fuentes.join(', ')));
    }

    const pie = elemento('div', 'inv-pie');
    const meta = [];
    if (inv.creada_en) meta.push(fechaCorta(inv.creada_en));
    if (inv.tiene_pdf) meta.push('PDF listo');
    pie.append(elemento('span', 'casa-nota', meta.join(' · ')));
    if (activa) pie.append(elemento('span', 'inv-pulso'));
    card.append(pie);

    card.addEventListener('click', () => {
      Inv.abierto = inv.id;
      Inv.detalle = null;
      Inv.detalleFalla = null;
      cargarInvestigadorDetalle(inv.id);
    });
    return card;
  }

  async function cargarInvestigadorDetalle(id) {
    pintarInvestigador();
    try {
      const resp = await api('/investigador/' + encodeURIComponent(id));
      if (Inv.abierto === id) { Inv.detalle = resp; Inv.detalleFalla = null; }
    } catch (e) {
      if (e.status === 401) return;
      if (Inv.abierto === id) { Inv.detalle = null; Inv.detalleFalla = e; }
    }
    if (S.vista === 'investigador') pintarInvestigador();
  }

  function resumenFuentesInv(datos) {
    if (!datos) return [];
    const fuentes = [
      ['MercadoLibre', datos.mercadolibre],
      ['Marketplace', datos.marketplace],
      ['Instagram', datos.instagram],
      ['Tiendas', datos.tiendas],
      ['Google Maps', datos.mapas],
      ['Preguntas', datos.preguntas],
    ];
    return fuentes
      .filter(([, v]) => Array.isArray(v) && v.length > 0)
      .map(([nombre, v]) => [nombre, String(v.length)]);
  }

  function pintarDetalleInvestigacion(caja) {
    caja.appendChild(botonCasa('‹ Todas las investigaciones', '', () => {
      Inv.abierto = null;
      Inv.detalle = null;
      Inv.detalleFalla = null;
      pintarInvestigador();
    }));

    if (Inv.detalleFalla) {
      caja.appendChild(encabezadoCasa('mal', 'No pude cargar esta investigación', textoDeFalla(Inv.detalleFalla)));
      return;
    }
    const d = Inv.detalle?.investigacion || (Inv.detalle?.id ? Inv.detalle : null);
    if (!d) {
      caja.appendChild(encabezadoCasa('', 'Cargando…'));
      return;
    }

    const [textoEst, claseEst] = estadoInvInfo(d);
    caja.appendChild(encabezadoCasa(claseEst, d.producto || '(sin nombre)', d.etiqueta || textoEst));

    if (d.error) caja.appendChild(elemento('p', 'casa-nota usdt-error', 'Error: ' + d.error));

    if (d.pedido) {
      const filasPedido = [];
      if (d.pedido.fuentes?.length) filasPedido.push(['Fuentes', d.pedido.fuentes.join(', ')]);
      if (d.pedido.zona) filasPedido.push(['Zona', d.pedido.zona]);
      if (d.pedido.modo) filasPedido.push(['Modo', d.pedido.modo]);
      if (filasPedido.length) caja.appendChild(lecturas(filasPedido));
      if (d.pedido.ficha) caja.appendChild(elemento('p', 'inv-ficha', d.pedido.ficha));
    }

    const filasResultados = resumenFuentesInv(d.datos);
    if (filasResultados.length) {
      caja.appendChild(elemento('h3', 'casa-subtitulo', 'Hallazgos por fuente'));
      caja.appendChild(lecturas(filasResultados));
    }

    if (d.datos?.informe) {
      caja.appendChild(elemento('h3', 'casa-subtitulo', 'Conclusión'));
      const inf = elemento('div', 'inv-informe');
      inf.append(renderMarkdown(d.datos.informe));
      caja.appendChild(inf);
    }

    if (d.acciones?.length) {
      caja.appendChild(elemento('h3', 'casa-subtitulo', 'Acciones de seguimiento'));
      const lista = elemento('ul', 'inv-acciones');
      for (const ac of d.acciones) {
        const desc = ac.datos?.titulo || ac.datos?.texto || ac.datos?.tipo || 'Acción';
        const estadoAc = ac.estado ? ` (${ac.estado})` : '';
        lista.appendChild(elemento('li', 'inv-accion', desc + estadoAc));
      }
      caja.appendChild(lista);
    }

    if (d.tiene_pdf) {
      const pie = elemento('div', 'inv-acciones-pie');
      const urlPdf = (S.base || '') + '/api/investigador/' + encodeURIComponent(d.id) + '/pdf';
      pie.appendChild(botonCasa('Ver informe PDF', 'principal', () => verPdf({
        url: urlPdf,
        titulo: d.producto || 'Investigación',
        nombre: `investigacion_${d.id}.pdf`,
      })));
      caja.appendChild(pie);
    }

    const fechas = [];
    if (d.creada_en) fechas.push('Iniciada: ' + fechaCorta(d.creada_en));
    if (d.actualizada_en) fechas.push('Actualizada: ' + fechaCorta(d.actualizada_en));
    if (fechas.length) caja.appendChild(elemento('p', 'casa-nota', fechas.join(' · ')));
  }

  function pintarInvestigador() {
    const caja = $('#investigador-contenido');
    caja.replaceChildren();

    if (Inv.abierto) {
      pintarDetalleInvestigacion(caja);
      return;
    }

    if (Inv.datos) {
      const vivo = Inv.datos.vivo;
      caja.appendChild(encabezadoCasa(vivo ? 'bien' : '', vivo ? 'Investigador activo' : 'Investigador inactivo', textoLatidoInv(Inv.datos)));
    } else if (Inv.falla) {
      caja.appendChild(encabezadoCasa('mal', 'No llego al investigador', textoDeFalla(Inv.falla)));
    } else {
      caja.appendChild(encabezadoCasa('', 'Consultando…'));
    }

    const cabAcciones = elemento('div', 'inv-acciones-cab');
    if (Inv.datos?.borrador) {
      cabAcciones.appendChild(botonCasa('Hay una entrevista en curso — abre el chat con Doof', 'alerta', () => irInvestigadorAChat()));
    }
    cabAcciones.appendChild(botonCasa('Nueva investigación', '', () => irInvestigadorAChat('Averíguame un producto')));
    caja.appendChild(cabAcciones);

    if (Inv.datos?.investigaciones?.length) {
      caja.appendChild(elemento('h3', 'casa-subtitulo', 'Investigaciones'));
      const lista = elemento('div', 'inv-lista');
      for (const inv of Inv.datos.investigaciones) lista.appendChild(tarjetaInvestigacion(inv));
      caja.appendChild(lista);
    } else if (Inv.datos) {
      caja.appendChild(elemento('p', 'casa-nota', 'Todavía no hay investigaciones. Pídeselo a Doof en el chat.'));
    }

    if (Inv.leida) caja.appendChild(elemento('p', 'casa-nota', 'Leído a las ' + hora(Inv.leida) + '.'));
  }

  // ---------------------------------------------------------------- agentes
  // Doof lista las sesiones de agentes de terminal de la PC y lo que dejaron. Responderles pasa por la huella (tarjeta TIPO_RESPONDER): el agente tiene
  // permisos sobre la PC. El aviso de "terminó" y su respuesta llegan como un mensaje más de Doof por el chat, así que no hay nada que escuchar aparte.
  const REFRESCO_AGENTES_MS = 8000;
  const A = { lista: null, falla: null, abierto: null, detalle: null, detalleFalla: null, leida: null };

  async function cargarAgentes() {
    try {
      A.lista = await api('/agentes');
      A.falla = null;
      A.leida = new Date();
      if (A.abierto) {
        try {
          A.detalle = await api('/agentes/' + encodeURIComponent(A.abierto));
          A.detalleFalla = null;
        } catch (e) {
          if (e.status === 401) return;
          A.detalleFalla = e;     // 404: la sesión se cerró mientras se miraba
        }
      }
    } catch (e) {
      if (e.status === 401) return;
      A.lista = null;             // una lista vieja haría creer que un agente sigue trabajando
      A.falla = e;
    }
    if (S.vista === 'agentes') pintarAgentes();
    else if (S.vista === 'inicio') pintarEstadoCasa();
    guardarCache();
  }

  // Convierte comandos LaTeX comunes ($...$, \rightarrow, \infty, \in, etc.) a símbolos Unicode limpios.
  const LATEX_SIMBOLOS = {
    rightarrow: '→', to: '→', leftarrow: '←', leftrightarrow: '↔',
    Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', mapsto: '↦',
    infty: '∞', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
    approx: '≈', equiv: '≡', pm: '±', times: '×', cdot: '·', div: '÷',
    in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
    cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
    forall: '∀', exists: '∃', land: '∧', wedge: '∧', lor: '∨', vee: '∨', neg: '¬', lnot: '¬',
    sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ',
    lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω',
    Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π',
    dots: '…', ldots: '…', cdots: '⋯',
  };

  function formatearLatex(expr) {
    let s = String(expr || '').trim();
    s = s.replace(/\\\{/g, '\uE000').replace(/\\\}/g, '\uE001');
    s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1');
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    s = s.replace(/\\([a-zA-Z]+)/g, (_, cmd) => (cmd in LATEX_SIMBOLOS ? LATEX_SIMBOLOS[cmd] : cmd));
    s = s.replace(/[{}]/g, '');
    s = s.replace(/\uE000/g, '{').replace(/\uE001/g, '}');
    return s.replace(/\s{2,}/g, ' ').trim();
  }

  // Lo que escribe un agente viene en Markdown (títulos, listas, citas, **negritas**, `código`, $fórmulas$, [archivo](file://...) y [enlaces](https://...)).
  // Se pinta con nodos DOM y textContent, nunca con innerHTML: el texto sale de una sesión con permisos sobre la PC y no debe poder inyectar HTML.
  function mdEnLinea(padre, texto, nivel = 0) {
    const re = /(\[[^\]\n]+\]\((?:https?:\/\/|file:\/\/\/)[^)\s]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`|\$(?!\s)(?:(?:[a-zA-Z\\{(][^$\n]*?)|(?:[0-9][^$\n]*?(?:\\[a-zA-Z]+|[=+\-*/^_<>])[^$\n]*?))(?<!\s)\$|\*[^*\s][^*\n]*\*)/g;
    let ultimo = 0, m;
    while ((m = re.exec(texto))) {
      if (m.index > ultimo) padre.append(texto.slice(ultimo, m.index));
      const t = m[0];
      if (t.startsWith('[')) {
        const corte = t.indexOf('](');
        const etiqueta = t.slice(1, corte);
        const url = t.slice(corte + 2, -1);
        if (url.startsWith('file:///')) {
          padre.append(elemento('code', 'md-archivo', etiqueta));
        } else {
          const a = elemento('a', 'md-enlace', etiqueta);
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          padre.append(a);
        }
      } else if (t.startsWith('**')) {
        const st = elemento('strong', '');
        if (nivel < 2) mdEnLinea(st, t.slice(2, -2), nivel + 1);
        else st.textContent = t.slice(2, -2);
        padre.append(st);
      } else if (t.startsWith('`')) padre.append(elemento('code', '', t.slice(1, -1)));
      else if (t.startsWith('$') && t.endsWith('$')) padre.append(elemento('span', 'md-math', formatearLatex(t.slice(1, -1))));
      else {
        const em = elemento('em', '');
        if (nivel < 2) mdEnLinea(em, t.slice(1, -1), nivel + 1);
        else em.textContent = t.slice(1, -1);
        padre.append(em);
      }
      ultimo = m.index + t.length;
    }
    if (ultimo < texto.length) padre.append(texto.slice(ultimo));
  }

  function parsearDatosGrafo(textoJson) {
    let data;
    const limpio = String(textoJson || '').trim().replace(/,\s*([}\]])/g, '$1');
    try { data = JSON.parse(limpio); } catch { return null; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const rawAristas = Array.isArray(data.aristas || data.edges) ? (data.aristas || data.edges) : [];
    const aristas = [];
    const setNodos = new Set(Array.isArray(data.nodos || data.nodes) ? (data.nodos || data.nodes).map(String) : []);
    for (const a of rawAristas) {
      let u, v, w = 1;
      if (Array.isArray(a) && a.length >= 2) {
        u = String(a[0]); v = String(a[1]);
        if (a.length >= 3 && !isNaN(Number(a[2]))) w = Number(a[2]);
      } else if (a && typeof a === 'object') {
        u = String(a.origen ?? a.from ?? a.u ?? '');
        v = String(a.destino ?? a.to ?? a.v ?? '');
        const p = a.peso ?? a.weight ?? a.costo ?? a.w;
        if (p !== undefined && !isNaN(Number(p))) w = Number(p);
      }
      if (u && v) { setNodos.add(u); setNodos.add(v); aristas.push([u, v, w]); }
    }
    const nodos = [...setNodos];
    if (!nodos.length || !aristas.length) return null;
    return {
      titulo: String(data.titulo || data.title || 'Grafo & Árbol de Dijkstra'),
      dirigido: Boolean(data.dirigido ?? data.directed ?? false),
      origen: data.origen && setNodos.has(String(data.origen)) ? String(data.origen) : nodos[0],
      destino: data.destino && setNodos.has(String(data.destino)) ? String(data.destino) : nodos[nodos.length - 1],
      nodos,
      aristas,
    };
  }

  // Visor nativo DOM+SVG interactivo de grafos y Dijkstra (cumple CSP estricta script-src 'self', sin inline script).
  function crearVisorGrafoDom(D) {
    const wrap = elemento('div', 'grafo-wrap');
    const top = elemento('div', 'grafo-top');
    const info = elemento('div', '');
    info.append(
      elemento('div', 'grafo-ttl', D.titulo),
      elemento('div', 'grafo-sub', (D.dirigido ? 'Grafo dirigido' : 'Grafo no dirigido') + ' · ' + D.nodos.length + ' nodos · ' + D.aristas.length + ' aristas · clic en un nodo = destino'),
    );
    const ctrl = elemento('div', 'grafo-ctrl');
    const lblO = elemento('label', '', 'Origen ');
    const sO = document.createElement('select');
    const lblD = elemento('label', '', 'Destino ');
    const sD = document.createElement('select');
    const bT = elemento('button', '');
    bT.type = 'button';
    for (const n of D.nodos) {
      sO.add(new Option(n, n));
      sD.add(new Option(n, n));
    }
    sO.value = D.origen;
    sD.value = D.destino;
    lblO.append(sO);
    lblD.append(sD);
    ctrl.append(lblO, lblD, bT);
    top.append(info, ctrl);

    const grid = elemento('div', 'grafo-grid');
    const panelSvg = elemento('div', 'grafo-panel');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'grafo-svg');
    svg.setAttribute('viewBox', '0 0 420 300');
    panelSvg.append(svg);

    const panelInfo = elemento('div', 'grafo-panel');
    const badge = elemento('span', 'grafo-badge', '—');
    const rutaEl = elemento('div', 'grafo-ruta', '—');
    const tabla = elemento('table', 'grafo-tabla');
    const thead = document.createElement('thead');
    const trH = document.createElement('tr');
    for (const h of ['Nodo', 'Dist.', 'Previo']) trH.append(elemento('th', '', h));
    thead.append(trH);
    const tbody = document.createElement('tbody');
    tabla.append(thead, tbody);
    panelInfo.append(badge, rutaEl, tabla);
    grid.append(panelSvg, panelInfo);
    wrap.append(top, grid);

    const pos = {};
    const cx = 210, cy = 150, rx = 148, ry = 108;
    D.nodos.forEach((n, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, D.nodos.length);
      pos[n] = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    });
    const adj = {};
    D.nodos.forEach((n) => { adj[n] = []; });
    D.aristas.forEach(([u, v, w]) => {
      adj[u].push([v, w]);
      if (!D.dirigido) adj[v].push([u, w]);
    });

    const dijkstra = (s) => {
      const dist = {}, prev = {}, vis = new Set();
      D.nodos.forEach((n) => { dist[n] = Infinity; prev[n] = null; });
      dist[s] = 0;
      while (vis.size < D.nodos.length) {
        let u = null;
        for (const n of D.nodos) if (!vis.has(n) && (u === null || dist[n] < dist[u])) u = n;
        if (u === null || dist[u] === Infinity) break;
        vis.add(u);
        for (const [v, w] of adj[u]) {
          if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
        }
      }
      return { dist, prev };
    };

    const key = (a, b) => (D.dirigido ? a + '->' + b : (a < b ? a + '-' + b : b + '-' + a));
    const uid = 'g' + Math.random().toString(36).slice(2, 8);
    let verArbol = true;

    const render = () => {
      const o = sO.value, d = sD.value;
      const { dist, prev } = dijkstra(o);
      const cam = [];
      for (let c = d; c !== null; c = prev[c]) cam.unshift(c);
      const ok = cam[0] === o && dist[d] !== Infinity;
      const pE = new Set(), pN = new Set(ok ? cam : []), tE = new Set();
      if (ok) for (let i = 0; i < cam.length - 1; i++) pE.add(key(cam[i], cam[i + 1]));
      for (const [n, p] of Object.entries(prev)) if (p) tE.add(key(p, n));

      svg.replaceChildren();
      if (D.dirigido) {
        const defs = document.createElementNS(ns, 'defs');
        ['#3a4458', '#58a6ff', '#3fb950'].forEach((col, idx) => {
          const mk = document.createElementNS(ns, 'marker');
          mk.setAttribute('id', uid + '-arr' + idx);
          mk.setAttribute('viewBox', '0 0 10 10');
          mk.setAttribute('refX', '22');
          mk.setAttribute('refY', '5');
          mk.setAttribute('markerWidth', '6');
          mk.setAttribute('markerHeight', '6');
          mk.setAttribute('orient', 'auto-start-reverse');
          const p = document.createElementNS(ns, 'path');
          p.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
          p.setAttribute('fill', col);
          mk.appendChild(p);
          defs.appendChild(mk);
        });
        svg.appendChild(defs);
      }

      const usadas = [];
      const ubicarEtiqueta = (a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const candidatos = [
          [0.5, 0], [0.36, 0], [0.64, 0], [0.5, 14], [0.5, -14], [0.28, 0], [0.72, 0],
        ];
        for (const [t, off] of candidatos) {
          const x = a.x + dx * t + nx * off;
          const y = a.y + dy * t + ny * off;
          if (!usadas.some((p) => Math.abs(p.x - x) < 30 && Math.abs(p.y - y) < 18)) {
            usadas.push({ x, y });
            return { x, y };
          }
        }
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        usadas.push({ x, y });
        return { x, y };
      };

      D.aristas.forEach(([u, v, w]) => {
        const a = pos[u], b = pos[v], k = key(u, v);
        const isP = pE.has(k), isT = verArbol && tE.has(k);
        const ln = document.createElementNS(ns, 'line');
        ln.setAttribute('x1', a.x); ln.setAttribute('y1', a.y);
        ln.setAttribute('x2', b.x); ln.setAttribute('y2', b.y);
        ln.setAttribute('class', 'grafo-edge' + (isP ? ' path' : isT ? ' tree' : ''));
        if (D.dirigido) ln.setAttribute('marker-end', 'url(#' + uid + '-arr' + (isP ? 2 : isT ? 1 : 0) + ')');
        svg.appendChild(ln);
        const { x: mx, y: my } = ubicarEtiqueta(a, b);
        const tw = String(w).length * 7 + 10;
        const rc = document.createElementNS(ns, 'rect');
        rc.setAttribute('x', mx - tw / 2); rc.setAttribute('y', my - 8);
        rc.setAttribute('width', tw); rc.setAttribute('height', 16);
        rc.setAttribute('rx', 4); rc.setAttribute('class', 'grafo-wb');
        svg.appendChild(rc);
        const tx = document.createElementNS(ns, 'text');
        tx.setAttribute('x', mx); tx.setAttribute('y', my);
        tx.setAttribute('class', 'grafo-wt' + (isP ? ' path' : ''));
        tx.textContent = String(w);
        svg.appendChild(tx);
      });

      D.nodos.forEach((id) => {
        const p = pos[id];
        const g = document.createElementNS(ns, 'g');
        g.setAttribute('class', 'grafo-node' + (id === o ? ' start' : pN.has(id) ? ' path' : ''));
        g.addEventListener('click', () => { sD.value = id; render(); });
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); c.setAttribute('r', 18);
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('x', p.x); t.setAttribute('y', p.y);
        t.textContent = id;
        g.append(c, t);
        svg.appendChild(g);
      });

      badge.textContent = ok ? 'Costo mínimo (' + o + ' → ' + d + '): ' + dist[d] : 'Sin camino de ' + o + ' a ' + d;
      rutaEl.textContent = ok ? 'Ruta: ' + cam.join(' → ') : 'No alcanzable';
      tbody.replaceChildren();
      D.nodos.forEach((n) => {
        const tr = document.createElement('tr');
        if (pN.has(n)) tr.className = 'act';
        tr.append(
          elemento('td', '', n),
          elemento('td', '', dist[n] === Infinity ? '∞' : String(dist[n])),
          elemento('td', '', prev[n] || '—'),
        );
        tbody.appendChild(tr);
      });
      bT.textContent = verArbol ? 'Ocultar árbol' : 'Mostrar árbol';
    };

    sO.addEventListener('change', render);
    sD.addEventListener('change', render);
    bT.addEventListener('click', () => { verArbol = !verArbol; render(); });
    render();
    return wrap;
  }

  // Genera un documento HTML autocontenido (para el botón "Abrir" en pestaña nueva) a partir de un bloque ```grafo JSON.
  function construirHtmlGrafo(textoJson) {
    const parsed = parsearDatosGrafo(textoJson);
    if (!parsed) return null;
    const payload = JSON.stringify(parsed).replace(/<\/script>/gi, '<\\/script>');
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{--bg:#0f1117;--card:#161b22;--b:#2a3140;--tx:#e6edf3;--mu:#8b949e;--ac:#58a6ff;--ok:#3fb950}
*{box-sizing:border-box}body{margin:0;padding:12px;background:var(--bg);color:var(--tx);font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}
.wrap{display:grid;gap:10px}.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:var(--card);border:1px solid var(--b);border-radius:10px;padding:9px 12px}
.ttl{font-weight:700;font-size:14px}.sub{color:var(--mu);font-size:11.5px}.ctrl{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
select,button{background:#0d1117;color:var(--tx);border:1px solid var(--b);border-radius:7px;padding:4px 8px;font:inherit;cursor:pointer}
.grid{display:grid;grid-template-columns:1.3fr 1fr;gap:10px}@media(max-width:620px){.grid{grid-template-columns:1fr}}
.panel{background:var(--card);border:1px solid var(--b);border-radius:10px;padding:10px}svg{width:100%;height:auto;display:block}
.edge{stroke:#3a4458;stroke-width:2.3}.edge.tree{stroke:rgba(88,166,255,.55);stroke-width:2.8;stroke-dasharray:5 4}.edge.path{stroke:var(--ok);stroke-width:4.2;stroke-dasharray:none}
.wb{fill:#0f1117;stroke:#2a3140;stroke-width:1}.wt{fill:#c9d1d9;font-size:10.5px;font-weight:600;text-anchor:middle;dominant-baseline:central}.wt.path{fill:var(--ok)}
.node circle{fill:#1c2433;stroke:#55627a;stroke-width:2.3;cursor:pointer}.node.path circle{fill:#122b1d;stroke:var(--ok);stroke-width:3.2}.node.start circle{fill:#132844;stroke:var(--ac);stroke-width:3.2}
.node text{fill:var(--tx);font-weight:700;font-size:12px;text-anchor:middle;dominant-baseline:central;pointer-events:none}
.badge{display:inline-block;padding:3px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:rgba(63,185,80,.15);color:var(--ok);border:1px solid rgba(63,185,80,.35)}
.ruta{margin:8px 0;padding:8px 10px;border-radius:7px;background:#0d1117;border:1px solid var(--b);font-family:ui-monospace,Consolas,monospace;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:5px 7px;border-bottom:1px solid var(--b);text-align:left}th{color:var(--mu)}tr.act td{color:var(--ok);font-weight:600}
</style></head><body><div class="wrap"><div class="top"><div><div class="ttl" id="ttl"></div><div class="sub" id="sub"></div></div>
<div class="ctrl"><label>Origen <select id="o"></select></label><label>Destino <select id="d"></select></label><button id="tb" type="button">Árbol</button></div></div>
<div class="grid"><div class="panel"><svg id="g" viewBox="0 0 420 300"></svg></div>
<div class="panel"><span class="badge" id="cb">—</span><div class="ruta" id="rt">—</div><table><thead><tr><th>Nodo</th><th>Dist.</th><th>Previo</th></tr></thead><tbody id="tbdy"></tbody></table></div></div></div>
<script>
const D=${payload};
document.getElementById('ttl').textContent=D.titulo;
document.getElementById('sub').textContent=(D.dirigido?'Grafo dirigido':'Grafo no dirigido')+' · '+D.nodos.length+' nodos · '+D.aristas.length+' aristas · clic en un nodo = destino';
const pos={};const cx=210,cy=150,rx=148,ry=108;
D.nodos.forEach((n,i)=>{const a=-Math.PI/2+(2*Math.PI*i)/Math.max(1,D.nodos.length);pos[n]={x:cx+rx*Math.cos(a),y:cy+ry*Math.sin(a)};});
const adj={};D.nodos.forEach(n=>adj[n]=[]);
D.aristas.forEach(([u,v,w])=>{adj[u].push([v,w]);if(!D.dirigido)adj[v].push([u,w]);});
function dijkstra(s){const dist={},prev={},vis=new Set();D.nodos.forEach(n=>{dist[n]=Infinity;prev[n]=null;});dist[s]=0;
while(vis.size<D.nodos.length){let u=null;for(const n of D.nodos)if(!vis.has(n)&&(u===null||dist[n]<dist[u]))u=n;
if(u===null||dist[u]===Infinity)break;vis.add(u);for(const[v,w]of adj[u])if(dist[u]+w<dist[v]){dist[v]=dist[u]+w;prev[v]=u;}}return{dist,prev};}
const sO=document.getElementById('o'),sD=document.getElementById('d'),bT=document.getElementById('tb');
D.nodos.forEach(n=>{sO.add(new Option(n,n));sD.add(new Option(n,n));});sO.value=D.origen;sD.value=D.destino;let verArbol=true;
const key=(a,b)=>D.dirigido?a+'->'+b:(a<b?a+'-'+b:b+'-'+a);
function render(){const o=sO.value,d=sD.value,{dist,prev}=dijkstra(o);const cam=[];for(let c=d;c!==null;c=prev[c])cam.unshift(c);
const ok=cam[0]===o&&dist[d]!==Infinity;const pE=new Set(),pN=new Set(ok?cam:[]),tE=new Set();
if(ok)for(let i=0;i<cam.length-1;i++)pE.add(key(cam[i],cam[i+1]));
for(const[n,p]of Object.entries(prev))if(p)tE.add(key(p,n));
const svg=document.getElementById('g'),ns='http://www.w3.org/2000/svg';svg.innerHTML='';
if(D.dirigido){const defs=document.createElementNS(ns,'defs');['#3a4458','#58a6ff','#3fb950'].forEach((col,idx)=>{
const m=document.createElementNS(ns,'marker');m.setAttribute('id','arr'+idx);m.setAttribute('viewBox','0 0 10 10');m.setAttribute('refX','22');m.setAttribute('refY','5');
m.setAttribute('markerWidth','6');m.setAttribute('markerHeight','6');m.setAttribute('orient','auto-start-reverse');
const p=document.createElementNS(ns,'path');p.setAttribute('d','M 0 1 L 10 5 L 0 9 z');p.setAttribute('fill',col);m.appendChild(p);defs.appendChild(m);});svg.appendChild(defs);}
const usadas=[];function ub(a,b){const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
for(const[t,o]of[[.5,0],[.36,0],[.64,0],[.5,14],[.5,-14],[.28,0],[.72,0]]){const x=a.x+dx*t+nx*o,y=a.y+dy*t+ny*o;
if(!usadas.some(p=>Math.abs(p.x-x)<30&&Math.abs(p.y-y)<18)){usadas.push({x,y});return{x,y};}}const r={x:(a.x+b.x)/2,y:(a.y+b.y)/2};usadas.push(r);return r;}
D.aristas.forEach(([u,v,w])=>{const a=pos[u],b=pos[v],k=key(u,v),isP=pE.has(k),isT=verArbol&&tE.has(k);
const ln=document.createElementNS(ns,'line');ln.setAttribute('x1',a.x);ln.setAttribute('y1',a.y);ln.setAttribute('x2',b.x);ln.setAttribute('y2',b.y);
ln.setAttribute('class','edge'+(isP?' path':isT?' tree':''));if(D.dirigido)ln.setAttribute('marker-end','url(#arr'+(isP?2:isT?1:0)+')');svg.appendChild(ln);
const{x:mx,y:my}=ub(a,b),rc=document.createElementNS(ns,'rect');const tw=String(w).length*7+10;
rc.setAttribute('x',mx-tw/2);rc.setAttribute('y',my-8);rc.setAttribute('width',tw);rc.setAttribute('height',16);rc.setAttribute('rx',4);rc.setAttribute('class','wb');svg.appendChild(rc);
const tx=document.createElementNS(ns,'text');tx.setAttribute('x',mx);tx.setAttribute('y',my);tx.setAttribute('class','wt'+(isP?' path':''));tx.textContent=w;svg.appendChild(tx);});
D.nodos.forEach(id=>{const p=pos[id],g=document.createElementNS(ns,'g');g.setAttribute('class','node'+(id===o?' start':pN.has(id)?' path':''));
g.addEventListener('click',()=>{sD.value=id;render();});const c=document.createElementNS(ns,'circle');c.setAttribute('cx',p.x);c.setAttribute('cy',p.y);c.setAttribute('r',18);
const t=document.createElementNS(ns,'text');t.setAttribute('x',p.x);t.setAttribute('y',p.y);t.textContent=id;g.append(c,t);svg.appendChild(g);});
document.getElementById('cb').textContent=ok?'Costo mínimo ('+o+' → '+d+'): '+dist[d]:'Sin camino de '+o+' a '+d;
document.getElementById('rt').textContent=ok?'Ruta: '+cam.join(' → '):'No alcanzable';
const tb=document.getElementById('tbdy');tb.innerHTML='';D.nodos.forEach(n=>{const tr=document.createElement('tr');if(pN.has(n))tr.className='act';
tr.innerHTML='<td>'+n+'</td><td>'+(dist[n]===Infinity?'∞':dist[n])+'</td><td>'+(prev[n]||'—')+'</td>';tb.appendChild(tr);});
bT.textContent=verArbol?'Ocultar árbol':'Mostrar árbol';}
sO.onchange=render;sD.onchange=render;bT.onclick=()=>{verArbol=!verArbol;render();};render();
</script></body></html>`;
  }

  function crearBloqueCodigo(lang) {
    const langNorm = String(lang || '').trim().toLowerCase();
    const esGrafo = langNorm === 'grafo' || langNorm === 'graph' || langNorm === 'json';
    const esHtml = langNorm === 'html' || langNorm === 'htm' || langNorm === 'svg' || esGrafo;
    const caja = elemento('div', 'md-codigo-caja');
    const cab = elemento('div', 'md-codigo-cab');
    const etiqueta = elemento('span', 'md-codigo-lang', langNorm || 'código');
    const acciones = elemento('div', 'md-codigo-acciones');
    const pre = elemento('pre', 'md-codigo');
    let vistaEl = null;
    let viendoPreview = false;

    const construirDoc = () => {
      const src = pre.textContent || '';
      if (esGrafo) return construirHtmlGrafo(src);
      if (langNorm === 'svg' && !/<html[\s>]/i.test(src)) {
        return `<!doctype html><html><body style="margin:0;padding:12px;background:#0f1117;color:#e6edf3;display:flex;justify-content:center;align-items:center;min-height:100vh;box-sizing:border-box;">${src}</body></html>`;
      }
      return src;
    };

    let btnToggle = null;
    let btnAbrir = null;
    if (esHtml) {
      if (!esGrafo) {
        const iframe = document.createElement('iframe');
        iframe.className = 'md-html-preview';
        iframe.setAttribute('sandbox', 'allow-scripts');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.title = 'Vista previa HTML';
        vistaEl = iframe;
      }

      btnToggle = elemento('button', 'md-codigo-copiar md-codigo-toggle');
      btnToggle.type = 'button';
      btnToggle.textContent = 'Código';
      btnToggle.title = 'Alternar entre vista previa y código';
      btnToggle.addEventListener('click', () => {
        if (!vistaEl) return;
        viendoPreview = !viendoPreview;
        vistaEl.hidden = !viendoPreview;
        pre.hidden = viendoPreview;
        btnToggle.textContent = viendoPreview ? 'Código' : 'Vista previa';
      });

      btnAbrir = elemento('button', 'md-codigo-copiar');
      btnAbrir.type = 'button';
      btnAbrir.textContent = 'Abrir';
      btnAbrir.title = 'Abrir vista previa en una pestaña nueva';
      btnAbrir.addEventListener('click', () => {
        const doc = construirDoc();
        if (!doc) return;
        const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });

      acciones.append(btnToggle, btnAbrir);
    }

    const copiar = elemento('button', 'md-codigo-copiar');
    copiar.type = 'button';
    copiar.innerHTML = ICONOS.copiar + '<span>Copiar</span>';
    copiar.title = 'Copiar código';
    copiar.addEventListener('click', async () => {
      const ok = await copiarTexto(pre.textContent || '');
      avisar(ok ? 'Código copiado' : 'No pude copiar');
      if (ok) {
        const sp = copiar.querySelector('span');
        if (sp) { sp.textContent = 'Copiado'; setTimeout(() => { sp.textContent = 'Copiar'; }, 1500); }
      }
    });
    acciones.append(copiar);
    cab.append(etiqueta, acciones);
    caja.append(cab, pre);
    if (vistaEl) caja.append(vistaEl);

    const finalizar = () => {
      if (!esHtml) return;
      if (esGrafo) {
        const datos = parsearDatosGrafo(pre.textContent || '');
        if (!datos) {
          pre.hidden = false;
          if (btnToggle) btnToggle.hidden = true;
          if (btnAbrir) btnAbrir.hidden = true;
          return;
        }
        vistaEl = crearVisorGrafoDom(datos);
        caja.append(vistaEl);
        viendoPreview = true;
        vistaEl.hidden = false;
        pre.hidden = true;
        if (btnToggle) btnToggle.textContent = 'Código';
        return;
      }
      if (!vistaEl) return;
      const doc = construirDoc();
      if (!doc) {
        vistaEl.hidden = true;
        pre.hidden = false;
        if (btnToggle) btnToggle.hidden = true;
        if (btnAbrir) btnAbrir.hidden = true;
        return;
      }
      vistaEl.srcdoc = doc;
      viendoPreview = true;
      vistaEl.hidden = false;
      pre.hidden = true;
      if (btnToggle) btnToggle.textContent = 'Código';
    };

    return { caja, pre, lineas: [], finalizar };
  }

  function renderMarkdown(texto) {
    const raiz = elemento('div', 'md');
    const lineas = String(texto || '').replace(/\r\n?/g, '\n').split('\n');
    let lista = null, parrafo = null, cita = null, codigo = null;
    const cerrar = () => { lista = null; parrafo = null; cita = null; };
    for (const linea of lineas) {
      const mFence = /^\s*```([a-zA-Z0-9_+-]*)\s*$/.exec(linea);
      if (mFence) {                                      // la fence abre y cierra un bloque de código
        if (codigo) { codigo.finalizar(); raiz.append(codigo.caja); codigo = null; } else { cerrar(); codigo = crearBloqueCodigo(mFence[1]); }
        continue;
      }
      if (codigo) { codigo.lineas.push(linea); codigo.pre.textContent = codigo.lineas.join('\n'); continue; }
      let m;
      if (!linea.trim()) { cerrar(); continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(linea)) {
        cerrar();
        raiz.append(elemento('hr', 'md-sep'));
      } else if ((m = /^(#{1,6})\s+(.*)$/.exec(linea))) {
        cerrar();
        const h = elemento('p', 'md-titulo n' + Math.min(m[1].length, 3));
        mdEnLinea(h, m[2]);
        raiz.append(h);
      } else if ((m = /^\s*>\s?(.*)$/.exec(linea))) {
        lista = null;
        parrafo = null;
        if (!cita) { cita = elemento('blockquote', 'md-cita'); raiz.append(cita); }
        else cita.append(document.createElement('br'));
        mdEnLinea(cita, m[1]);
      } else if ((m = /^\s*([-*•]|\d+[.)])\s+(.*)$/.exec(linea))) {
        parrafo = null;
        cita = null;
        const ordenada = /\d/.test(m[1]);
        if (!lista || lista.ordenada !== ordenada) {
          const elLista = elemento(ordenada ? 'ol' : 'ul', 'md-lista');
          if (ordenada) {
            const inicio = parseInt(m[1], 10);
            if (inicio > 1) elLista.start = inicio;
          }
          lista = { ordenada, el: elLista };
          raiz.append(lista.el);
        }
        const li = elemento('li', '');
        mdEnLinea(li, m[2]);
        lista.el.append(li);
      } else {
        lista = null;
        cita = null;
        if (!parrafo) { parrafo = elemento('p', 'md-parrafo'); raiz.append(parrafo); }
        else parrafo.append(document.createElement('br'));
        mdEnLinea(parrafo, linea.trim());
      }
    }
    if (codigo) { codigo.finalizar(); raiz.append(codigo.caja); } // una fence sin cerrar (el texto se recorta) igual se muestra
    return raiz;
  }

  // El campo vive fuera de #agentes-contenido y se crea una sola vez: ese contenedor se repinta cada 8 s, y repintar un textarea borraría lo que
  // Javier está escribiendo y le quitaría el teclado.
  function pintarResponder() {
    const caja = $('#agente-responder');
    if (!caja) return;
    const d = S.vista === 'agentes' && A.abierto && !A.detalleFalla ? A.detalle : null;
    const esperandoHuella = S.aprobaciones.some((a) => a.tipo === TIPO_RESPONDER);
    caja.hidden = !d || esperandoHuella;
    if (caja.hidden) return;
    if (!A.campo) {
      A.espera = elemento('div', 'agente-espera');
      A.esperaPunto = elemento('i', 'agente-punto');
      A.esperaTexto = elemento('span', '');
      A.espera.append(A.esperaPunto, A.esperaTexto);
      A.composer = elemento('div', 'agente-composer');
      A.campo = elemento('textarea', 'agente-campo');
      A.campo.rows = 3;
      A.campo.maxLength = MAX_RESPUESTA_AGENTE;
      A.campo.setAttribute('aria-label', 'Respuesta para el agente');
      A.campo.placeholder = 'Respóndele a este agente…';
      A.composerPie = elemento('div', 'agente-composer-pie');
      A.nota = elemento('p', 'casa-nota');
      A.boton = botonDe('Responder', pedirRespuestaAgente, true);
      A.composerPie.append(A.nota, A.boton);
      A.composer.append(A.campo, A.composerPie);
      caja.append(A.espera, A.composer);
    }
    if (A.campoPara !== A.abierto) { A.campo.value = ''; A.campoPara = A.abierto; }     // el borrador de un agente no se le manda a otro
    const puede = !!d.puede_responder;
    A.composer.hidden = !puede;
    A.espera.hidden = puede;
    A.espera.classList.toggle('trabajando', d.estado === 'trabajando');
    if (puede) {
      A.campo.disabled = false;
      A.boton.disabled = false;
      A.nota.textContent = 'Pide tu huella antes de enviar. La respuesta llega por el chat.';
    } else {
      A.esperaTexto.textContent = (d.agente !== 'claude_code' && d.agente !== 'antigravity')
        ? 'A este agente solo se le puede leer.'
        : 'Sigue trabajando — podrás responderle aquí apenas termine.';
    }
  }

  async function pedirRespuestaAgente(boton) {
    const texto = A.campo.value.trim();
    if (!texto) { avisar('Escribe qué le quieres decir.'); return; }
    boton.disabled = true;
    try {
      await postJson(`/agentes/${encodeURIComponent(A.abierto)}/responder`, { texto });
      A.campo.value = '';
      await cargarAprobaciones();      // deja la tarjeta con la huella y esconde el campo
    } catch (e) {
      avisar(e.message || 'No pude preparar la respuesta.');
    }
    boton.disabled = false;
  }

  // «Contactar agente»: Javier elige un repo de la lista fija que manda Doof y escribe la mejora o el bug; tras la huella Antigravity
  // corre el pedido en segundo plano, aparece trabajando en Agentes, avisa por el chat al terminar y queda disponible para seguir hablándole.
  function pintarContactar() {
    const caja = $('#agente-contactar');
    if (!caja) return;
    const esperandoHuella = S.aprobaciones.some((a) => a.tipo === TIPO_CONTACTAR);
    caja.hidden = S.vista !== 'agentes' || !!A.abierto || !A.lista || esperandoHuella;
    if (caja.hidden) return;
    if (!A.contacto) {
      const c = A.contacto = {};
      c.abrir = botonDe('Contactar agente', () => { A.contactoAbierto = !A.contactoAbierto; pintarContactar(); if (A.contactoAbierto) c.campo.focus(); }, true);
      c.form = elemento('div', 'agente-contactar-form');
      c.proyecto = elemento('select', 'agente-proyecto');
      c.proyecto.setAttribute('aria-label', 'Proyecto');
      c.campo = elemento('textarea', 'agente-campo');
      c.campo.rows = 4;
      c.campo.maxLength = MAX_RESPUESTA_AGENTE;
      c.campo.setAttribute('aria-label', 'Qué quieres que haga el agente');
      c.campo.placeholder = 'Qué mejora quieres o qué bug arreglar…';
      c.boton = botonDe('Enviar con huella', pedirContactoAgente, true);
      c.nota = elemento('p', 'casa-nota');
      c.form.append(c.proyecto, c.campo, c.boton, c.nota);
      caja.append(c.abrir, c.form);
    }
    const c = A.contacto;
    const proyectos = A.lista.proyectos || [];
    const clave = proyectos.map((p) => p.id).join('|');
    if (c.claveProyectos !== clave) {      // se rehace solo si cambió la lista: rehacerla cada 8 s perdería lo elegido
      const elegido = c.proyecto.value;
      c.proyecto.replaceChildren(...proyectos.map((p) => { const o = elemento('option', '', p.nombre); o.value = p.id; return o; }));
      if (proyectos.some((p) => p.id === elegido)) c.proyecto.value = elegido;
      c.claveProyectos = clave;
    }
    const puede = !!A.lista.puede_contactar && proyectos.length > 0;
    c.abrir.textContent = A.contactoAbierto ? 'Cerrar' : 'Contactar agente';
    c.abrir.className = A.contactoAbierto ? '' : 'principal';
    c.form.hidden = !A.contactoAbierto;
    c.proyecto.disabled = c.campo.disabled = !puede || !!A.enviandoContacto;
    c.boton.disabled = !puede || !!A.enviandoContacto;
    c.nota.textContent = !A.lista.puede_contactar
      ? 'No encuentro la CLI de Antigravity (agy) en la PC.'
      : !proyectos.length
        ? 'No hay proyectos disponibles en la PC.'
        : 'Antigravity trabaja en segundo plano en ese proyecto, te avisa por el chat al terminar y queda aquí para seguir hablándole.';
  }

  async function pedirContactoAgente(boton) {
    const c = A.contacto;
    const texto = c.campo.value.trim();
    if (!texto) { avisar('Escribe qué quieres que haga.'); return; }
    A.enviandoContacto = true;
    boton.disabled = true;
    try {
      await postJson('/agentes/contactar', { proyecto: c.proyecto.value, texto });
      c.campo.value = '';
      A.contactoAbierto = false;
      await cargarAprobaciones();      // deja la tarjeta con la huella y esconde el formulario
    } catch (e) {
      avisar(e.message || 'No pude preparar el pedido.');
    }
    A.enviandoContacto = false;
    pintarContactar();
  }

  const etiquetaAgente = (tipo) => (tipo === 'antigravity' ? 'Antigravity' : tipo === 'claude_code' ? 'Claude Code' : '');

  function metaAgente(a) {
    const partes = [etiquetaAgente(a.agente), a.proyecto].filter(Boolean);
    if (partes.length === 2 && partes[0] === partes[1]) partes.pop();
    partes.push(`${a.estado === 'trabajando' ? 'trabajando desde' : 'libre desde'} ${a.hace}`);
    return partes.join(' · ');
  }

  function filaAgente(a) {
    const b = elemento('button', 'agente-fila' + (a.estado === 'trabajando' ? ' trabajando' : ''));
    b.type = 'button';
    const texto = elemento('span', 'agente-texto');
    texto.append(elemento('b', '', a.nombre), elemento('small', '', metaAgente(a)));
    b.append(elemento('i', 'agente-punto'), texto);
    b.addEventListener('click', () => { A.abierto = a.id; A.detalle = null; A.detalleFalla = null; pintarAgentes(); cargarAgentes(); });
    return b;
  }

  function pintarDetalleAgente(caja) {
    const wrap = elemento('div', 'agente-detalle');
    const nav = elemento('div', 'agente-nav');
    nav.appendChild(botonCasa('‹ Todos los agentes', '', () => { A.abierto = null; pintarAgentes(); }));
    const d = A.detalle;
    if (d) {
      const chips = elemento('div', 'agente-chips');
      const tipo = etiquetaAgente(d.agente);
      if (tipo) chips.appendChild(elemento('span', 'agente-chip ' + (d.agente === 'antigravity' ? 'agy' : 'claude'), tipo));
      if (d.proyecto && d.proyecto !== tipo) chips.appendChild(elemento('span', 'agente-chip', d.proyecto));
      nav.appendChild(chips);
    }
    wrap.appendChild(nav);
    caja.appendChild(wrap);
    if (A.detalleFalla) {
      wrap.appendChild(encabezadoCasa('', 'Esa sesión ya no está', 'Se cerró mientras la mirabas.'));
      return;
    }
    if (!d) {
      wrap.appendChild(encabezadoCasa('', 'Leyendo la sesión…'));
      return;
    }
    const trabajando = d.estado === 'trabajando';
    const cab = elemento('div', 'agente-cab' + (trabajando ? ' trabajando' : ''));
    const estadoFila = elemento('div', 'agente-estado-fila');
    estadoFila.append(elemento('i', 'agente-punto'), elemento('span', '', `${trabajando ? 'Trabajando' : 'Libre'} · ${d.hace}`));
    cab.append(elemento('h2', 'agente-titulo', d.nombre), estadoFila);
    if (trabajando && d.actividad) {
      const act = elemento('div', 'agente-actividad');
      act.append(elemento('span', 'agente-actividad-etiqueta', 'Ahora'), elemento('span', 'agente-actividad-texto', d.actividad));
      cab.appendChild(act);
    }
    wrap.appendChild(cab);

    if (d.pasos && d.pasos.length) {
      const hechos = d.pasos.filter((p) => p.estado === 'done').length;
      const tarjetaPasos = elemento('div', 'agente-pasos');
      const cabPasos = elemento('div', 'agente-pasos-cab');
      cabPasos.append(elemento('span', '', 'Plan en curso'), elemento('small', '', `${hechos}/${d.pasos.length}`));
      const listaPasos = elemento('ul', 'agente-pasos-lista');
      const iconoPaso = { done: '✓', in_progress: '●', failed: '✕', skipped: '–', pending: '○' };
      for (const p of d.pasos) {
        const li = elemento('li', 'agente-paso ' + (p.estado || 'pending'));
        li.append(elemento('span', 'agente-paso-ico', iconoPaso[p.estado] || '○'), elemento('span', '', p.titulo));
        listaPasos.appendChild(li);
      }
      tarjetaPasos.append(cabPasos, listaPasos);
      wrap.appendChild(tarjetaPasos);
    }

    if (d.archivos && d.archivos.length) {
      const filaArch = elemento('div', 'agente-archivos');
      filaArch.appendChild(elemento('span', 'agente-archivos-lbl', 'Archivos tocados'));
      for (const nombre of d.archivos) filaArch.appendChild(elemento('code', 'md-archivo', nombre));
      wrap.appendChild(filaArch);
    }

    const hilo = elemento('div', 'agente-hilo');
    if (d.titulo || d.pedido) {
      const yo = elemento('div', 'agente-burbuja-yo');
      yo.append(elemento('span', 'agente-rol', 'Tú'), elemento('p', 'agente-pedido', d.pedido || d.titulo));
      hilo.appendChild(yo);
    }

    const msgs = d.mensajes && d.mensajes.length ? d.mensajes : (d.resultado ? [d.resultado] : []);
    if (msgs.length > 2) {
      const mas = elemento('details', 'agente-mas');
      mas.append(elemento('summary', '', `Avances anteriores del turno (${msgs.length - 1})`));
      for (const m of msgs.slice(0, -1)) {
        const c = elemento('div', 'agente-resultado anterior');
        c.append(renderMarkdown(m));
        mas.append(c);
      }
      hilo.appendChild(mas);
    } else if (msgs.length === 2) {
      const prev = elemento('div', 'agente-resultado anterior');
      prev.append(elemento('span', 'agente-rol', 'Antes en este turno'), renderMarkdown(msgs[0]));
      hilo.appendChild(prev);
    }

    const ultimo = elemento('div', 'agente-resultado principal');
    const etiquetaIA = elemento('span', 'agente-rol', trabajando ? 'Lo último que dijo' : 'Respuesta');
    ultimo.appendChild(etiquetaIA);
    if (msgs.length) ultimo.append(renderMarkdown(msgs[msgs.length - 1]));
    else ultimo.append(elemento('p', 'agente-vacio', trabajando ? 'Sigue en eso: todavía no ha escrito texto en este turno.' : 'No dejó ningún texto.'));
    hilo.appendChild(ultimo);
    wrap.appendChild(hilo);
  }

  function pintarAgentes() {
    const caja = $('#agentes-contenido');
    caja.replaceChildren();
    if (A.abierto) {
      pintarDetalleAgente(caja);
    } else if (A.falla) {
      caja.appendChild(encabezadoCasa('mal', 'No llego a los agentes', textoDeFalla(A.falla)));
    } else if (!A.lista) {
      caja.appendChild(encabezadoCasa('', 'Preguntándole a la PC…'));
    } else if (!A.lista.sesiones.length) {
      caja.appendChild(encabezadoCasa('', 'No hay agentes abiertos', 'Cuando abras una sesión de Claude Code o Antigravity en la PC aparecerá aquí.'));
    } else {
      const n = A.lista.trabajando;
      caja.appendChild(encabezadoCasa(n ? 'alerta' : 'bien', n ? `${n} trabajando` : 'Todos libres', n ? 'Te aviso por el chat cuando termine cada uno.' : 'Ninguno está ocupado ahora.'));
      const lista = elemento('div', 'agentes-lista');
      for (const a of A.lista.sesiones) lista.appendChild(filaAgente(a));
      caja.appendChild(lista);
    }
    if (A.leida && !A.abierto) caja.appendChild(elemento('p', 'casa-nota', `Leído a las ${hora(A.leida)}. Toca uno para ver lo que dejó y responderle.`));
    pintarResponder();
    pintarContactar();
  }

  // ---------------------------------------------------------------- USDT
  // Doof ya trae el precio, la brecha, la tendencia y los textos: aquí solo se pinta (y se escala la gráfica). El modo vigía es un interruptor:
  // el aviso de caída llega como un mensaje más de Doof por el chat, así que no hay nada que escuchar aparte.
  const REFRESCO_USDT_MS = 20000;
  const U = { datos: null, falla: null, leida: null, cambiando: false, falloModo: null };

  // 1045.5 -> "1.046" ; 16.43 con 1 decimal -> "16,4": punto de miles y coma decimal, como se escribe aquí.
  function bs(n, dec = 0) {
    const [entero, fraccion] = Math.abs(n).toFixed(dec).split('.');
    return (n < 0 ? '-' : '') + entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraccion ? ',' + fraccion : '');
  }
  const conSigno = (n, dec = 1) => (n > 0 ? '+' : '') + bs(n, dec);

  async function cargarUsdt() {
    try {
      U.datos = await api('/usdt', {}, TIEMPO_LUZ_MS);
      U.falla = null;
      U.leida = new Date();
    } catch (e) {
      if (e.status === 401) return;
      U.datos = null;         // un precio viejo se leería como el de ahora
      U.falla = e;
    }
    if (S.vista === 'usdt') pintarUsdt();
  }

  async function cambiarModoUsdt(activo) {
    U.cambiando = true;
    U.falloModo = null;
    pintarUsdt();
    try {
      U.datos = await api('/usdt/modo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activo }) }, TIEMPO_LUZ_MS);
      U.falla = null;
      U.leida = new Date();
    } catch (e) {
      if (e.status === 401) return;
      U.falloModo = textoDeFalla(e);    // el interruptor queda como estaba: no se pinta un estado que no se confirmó
    } finally {
      U.cambiando = false;
    }
    if (S.vista === 'usdt') pintarUsdt();
  }

  function encabezadoUsdt() {
    const d = U.datos;
    if (U.falla) return encabezadoCasa('', 'No sé cómo está el USDT', textoDeFalla(U.falla));
    if (!d) return encabezadoCasa('', 'Mirando el USDT…', '');
    if (d.estado === 'sin_datos') return encabezadoCasa('', 'No veo el precio del USDT', d.error || 'Binance P2P no respondió.');
    const p = d.precio;
    const clase = d.tendencia.direccion === 'baja' ? 'mal' : d.tendencia.direccion === 'sube' ? 'bien' : '';
    const brecha = p.brecha_pct === null ? 'Sin el BCV de hoy, no hay brecha.' : `Brecha de ${bs(p.brecha_pct, 1)} % sobre el BCV.`;
    const viejo = d.estado === 'viejo' ? ` Dato de hace ${p.hace}: ahora no logro leer Binance.` : '';
    return encabezadoCasa(clase, `${bs(p.usdt)} Bs`, brecha + viejo);
  }

  function nodoModoUsdt(d) {
    const caja = elemento('div', 'usdt-modo');
    const activo = d.modo.activo;
    const boton = elemento('button', 'usdt-interruptor' + (activo ? ' activo' : ''));
    boton.type = 'button';
    boton.setAttribute('role', 'switch');
    boton.setAttribute('aria-checked', String(activo));
    boton.disabled = U.cambiando;
    const texto = elemento('span', 'usdt-interruptor-texto');
    texto.append(elemento('b', '', 'Vigía de caídas'), elemento('small', '', U.cambiando ? 'Un momento…' : activo ? `Activo${d.modo.desde ? ' desde ' + d.modo.desde : ''}` : 'Apagado'));
    boton.append(texto, elemento('i', 'usdt-palanca'));
    boton.addEventListener('click', () => cambiarModoUsdt(!activo));
    caja.append(boton);
    caja.append(elemento('p', 'casa-nota', activo
      ? `Doof lee el precio cada 5 minutos y te avisa por Telegram y por aquí si el USDT cae ${bs(d.umbrales.caida_pct, 1)} % en una hora, o si la brecha con el BCV baja ${bs(d.umbrales.brecha_pp, 1)} puntos en 6 horas.`
      : 'Apagado, Doof no lee nada en segundo plano ni te avisa. Aquí abajo ves el precio de ahora, pero sin historia.'));
    if (U.falloModo) caja.append(elemento('p', 'casa-nota usdt-error', 'No pude cambiar el modo: ' + U.falloModo));
    return caja;
  }

  function nodoTendenciaUsdt(t) {
    const caja = elemento('div', 'usdt-tendencia');
    caja.append(elemento('h3', 'casa-subtitulo', 'Hacia dónde va'));
    caja.append(elemento('p', 'usdt-tendencia-texto', t.texto));
    const c = t.cambios || {};
    const filas = [['1 hora', c['1h']], ['6 horas', c['6h']], ['24 horas', c['24h']]]
      .map(([nombre, v]) => [nombre, v === null || v === undefined ? '—' : `${conSigno(v, 2)} %`]);
    caja.append(lecturas(filas));
    if (t.confianza) caja.append(elemento('p', 'casa-nota', `Confianza de la estimación: ${t.confianza}. Sale de las últimas 3 horas de lecturas y no sabe nada de lo que haga el BCV.`));
    return caja;
  }

  function nodoGraficaUsdt(puntos) {
    const caja = elemento('div', 'usdt-grafica-caja');
    if (!puntos || puntos.length < 2) {
      caja.append(elemento('p', 'casa-nota', 'Todavía no hay lecturas guardadas para dibujar. Con el vigía activo se juntan solas.'));
      return caja;
    }
    const NS = 'http://www.w3.org/2000/svg';
    const W = 300, H = 90, P = 4;
    const precios = puntos.map((p) => p.usdt);
    const min = Math.min(...precios), max = Math.max(...precios);
    const rango = Math.max(max - min, 1);
    const viejo = Math.max(...puntos.map((p) => p.hace_min), 1);
    const xy = (p) => [P + (1 - p.hace_min / viejo) * (W - 2 * P), P + (1 - (p.usdt - min) / rango) * (H - 2 * P)];
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'usdt-grafica');
    svg.setAttribute('role', 'img');
    const horas = viejo >= 90 ? `${Math.round(viejo / 60)} horas` : `${viejo} minutos`;
    svg.setAttribute('aria-label', `Precio del USDT en las últimas ${horas}: entre ${bs(min)} y ${bs(max)} bolívares.`);
    const linea = document.createElementNS(NS, 'polyline');
    linea.setAttribute('points', puntos.map((p) => xy(p).map((v) => v.toFixed(1)).join(',')).join(' '));
    svg.append(linea);
    const [ux, uy] = xy(puntos[puntos.length - 1]);
    const punto = document.createElementNS(NS, 'circle');
    punto.setAttribute('cx', ux.toFixed(1));
    punto.setAttribute('cy', uy.toFixed(1));
    punto.setAttribute('r', '3');
    svg.append(punto);
    caja.append(elemento('h3', 'casa-subtitulo', `Últimas ${horas}`), svg, elemento('p', 'casa-nota', `Mínimo ${bs(min)} Bs · máximo ${bs(max)} Bs`));
    return caja;
  }

  function pintarUsdt() {
    const caja = $('#usdt-contenido');
    caja.textContent = '';
    caja.appendChild(encabezadoUsdt());
    const d = U.datos;
    if (!d) return;
    if (d.estado !== 'sin_datos' && d.precio) {
      const p = d.precio;
      const sin = (v, dec = 0) => (v === null || v === undefined ? '—' : bs(v, dec));
      // "Vender" solo si hay: los anuncios de compra de USDT alcanzables para una persona escasean (los mejor pagados piden mínimos de millones de Bs).
      const pares = [['USDT', sin(p.usdt)], ['BCV', sin(p.bcv, 2)]];
      if (p.venta !== null && p.venta !== undefined) pares.splice(1, 0, ['Vender', sin(p.venta)]);
      caja.append(lecturas(pares));
    }
    caja.append(nodoModoUsdt(d));
    if (d.tendencia) {
      caja.append(nodoTendenciaUsdt(d.tendencia));
      caja.append(nodoGraficaUsdt(d.grafica));
    }
    if (d.avisos?.length) {
      caja.append(elemento('h3', 'casa-subtitulo', 'Últimos avisos'));
      for (const a of d.avisos) {
        const fila = elemento('div', 'usdt-aviso');
        fila.append(elemento('small', '', a.cuando), elemento('p', '', a.texto));
        caja.append(fila);
      }
    }
    const partes = ['Precio de Binance P2P (mediana de los mejores anuncios con USDT de sobra y vendedores confiables), contra la tasa oficial del BCV.'];
    if (U.leida) partes.push(`Leído a las ${hora(U.leida)}.`);
    caja.append(elemento('p', 'casa-nota', partes.join(' ')));
  }

  // ---------------------------------------------------------------- Novedades
  // El feed de releases de GitHub que Doof vigila. Todo llega resuelto (títulos, resúmenes, "hace 3 h"): aquí solo se pinta. Tocar una novedad le pide al
  // HUD el chat de esa novedad (lo crea sembrado con el resumen de Doof, o devuelve el que ya existe) y lo abre como cualquier otro chat de la app.
  // Los textos vienen de GitHub (terceros): siempre con textContent, nunca como HTML.
  const REFRESCO_NOVEDADES_MS = 45000;
  const TIEMPO_ABRIR_NOVEDAD_MS = 70000;       // abrir una por primera vez puede armar su dossier (lecturas de GitHub y una llamada al modelo)
  const N = {
    datos: null, falla: null, abriendo: null, agregando: false,
    quitando: null, temporizadorQuitar: null,
    tab: 'feed', filtro: 'todas', marcando: new Set(), marcandoTodas: false, revisando: false,
  };

  function svgNovedad(rutas) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of rutas) {
      if (typeof d === 'string') {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', d);
        svg.appendChild(p);
      } else {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', String(d.cx));
        c.setAttribute('cy', String(d.cy));
        c.setAttribute('r', String(d.r));
        svg.appendChild(c);
      }
    }
    return svg;
  }

  const ICONO_GH_EXTERNO = ['M14 5h5v5', 'M10 14L19 5', 'M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4'];
  const ICONO_NOV_CHAT = ['M21 12a8.5 8.5 0 0 1-12.5 7.5L4 20.5l1-4.5A8.5 8.5 0 1 1 21 12z'];
  const ICONO_NOV_CHECK = ['M5 13l4 4L19 7'];
  const ICONO_NOV_REFRESCAR = ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'];
  const ICONO_NOV_REPO = ['M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5z', 'M4 18.5A2.5 2.5 0 0 1 6.5 16H20'];
  const ICONO_NOV_ALERTA = [{ cx: 12, cy: 12, r: 9 }, 'M12 8v4', 'M12 16h.01'];

  function urlGitHubSegura(url, repo) {
    if (typeof url === 'string' && /^https:\/\/github\.com\/[^\s]+$/.test(url.trim())) return url.trim();
    if (typeof repo === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo.trim())) return 'https://github.com/' + repo.trim();
    return null;
  }

  async function abrirEnlaceGitHub(url) {
    if (!url) return;
    if (!ES_REMOTO) {
      try {
        await api('/pc/abrir-enlace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }, 5000);
        return;
      } catch (e) {
        if (e.status === 401) return;
        // Si el puente aún no se reinició con la ruta nueva, cae a abrir normalmente.
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function partirRepo(repo) {
    const s = String(repo || '');
    const idx = s.indexOf('/');
    if (idx <= 0 || idx === s.length - 1) return { dueno: '', nombre: s };
    return { dueno: s.slice(0, idx + 1), nombre: s.slice(idx + 1) };
  }

  function cambiarTabNovedades(tab) {
    N.tab = tab === 'repos' ? 'repos' : 'feed';
    const vista = $('#vista-novedades');
    if (vista) vista.dataset.tab = N.tab;
    document.querySelectorAll('#novedades-tabs .novedades-tab').forEach((b) => {
      const activo = b.dataset.tab === N.tab;
      b.classList.toggle('activo', activo);
      b.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
  }

  function pintarInsigniaNovedades() {
    const n = N.datos?.no_leidas || 0;
    const insignia = $('#novedades-insignia');
    insignia.hidden = n === 0;
    insignia.textContent = String(n);
    const enLateral = $('#lateral-insignia');
    if (enLateral) { enLateral.hidden = n === 0; enLateral.textContent = String(n); }
    const enTab = $('#novedades-tab-badge');
    if (enTab) { enTab.hidden = n === 0; enTab.textContent = String(n); }
    const tabRepos = $('#novedades-tab-repos');
    if (tabRepos && N.datos) tabRepos.textContent = String(N.datos.fuentes.length);
  }

  async function cargarNoticias() {
    try {
      N.datos = await api('/noticias', {}, TIEMPO_LUZ_MS);
      N.falla = null;
    } catch (e) {
      if (e.status === 401) return;
      N.falla = e;          // el feed anterior se queda: son noticias, no un dato que caduque en segundos
    }
    pintarInsigniaNovedades();
    if (S.vista === 'novedades') pintarNovedades();
  }

  function encabezadoNovedades() {
    const d = N.datos;
    if (!d) return N.falla ? encabezadoCasa('', 'No llego a las novedades', textoDeFalla(N.falla)) : encabezadoCasa('', 'Buscando novedades…', '');
    const n = d.no_leidas;
    const vigilo = d.fuentes.length === 1 ? 'Vigilo 1 repo.' : `Vigilo ${d.fuentes.length} repos.`;
    if (!d.items.length) {
      return encabezadoCasa('', 'Nada por ahora', d.fuentes.length ? 'Te aviso al teléfono cuando salga una versión nueva.' : 'Agrega un repo de GitHub y empiezo a vigilarlo.');
    }
    return encabezadoCasa(n ? 'bien' : '', n ? (n === 1 ? '1 novedad sin leer' : `${n} novedades sin leer`) : 'Estás al día', vigilo);
  }

  async function marcarNovedadLeida(id) {
    if (N.marcando.has(id)) return;
    N.marcando.add(id);
    if (S.vista === 'novedades') pintarNovedades();
    try {
      await api('/noticias/' + encodeURIComponent(id) + '/leida', { method: 'POST' }, TIEMPO_LUZ_MS);
      const it = N.datos?.items.find((i) => i.id === id);
      if (it && !it.leida) {
        it.leida = true;
        if (N.datos.no_leidas > 0) N.datos.no_leidas -= 1;
      }
      pintarInsigniaNovedades();
    } catch (e) {
      if (e.status === 401) return;
      avisar('No pude marcarla como leída: ' + textoDeFalla(e));
    } finally {
      N.marcando.delete(id);
      if (S.vista === 'novedades') pintarNovedades();
    }
  }

  async function revisarNoticiasAhora() {
    if (N.revisando) return;
    N.revisando = true;
    if (S.vista === 'novedades') pintarNovedades();
    try {
      const r = await api('/noticias/revisar', { method: 'POST' }, TIEMPO_ABRIR_NOVEDAD_MS);
      if (r?.panel) N.datos = r.panel;
      N.falla = null;
      pintarInsigniaNovedades();
      const n = r?.nuevas || 0;
      avisar(n > 0 ? (n === 1 ? '1 novedad nueva.' : `${n} novedades nuevas.`) : 'Todo al día, sin novedades nuevas.');
    } catch (e) {
      if (e.status === 401) return;
      avisar('No pude revisar ahora: ' + textoDeFalla(e));
    } finally {
      N.revisando = false;
      if (S.vista === 'novedades') pintarNovedades();
    }
  }

  async function marcarTodasLeidas() {
    if (N.marcandoTodas || !N.datos) return;
    const pendientes = N.datos.items.filter((i) => !i.leida);
    if (!pendientes.length) return;
    N.marcandoTodas = true;
    pintarNovedades();
    try {
      const resultados = await Promise.allSettled(
        pendientes.map((it) => api('/noticias/' + encodeURIComponent(it.id) + '/leida', { method: 'POST' }, TIEMPO_LUZ_MS))
      );
      let ok = 0;
      resultados.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          pendientes[idx].leida = true;
          ok += 1;
        }
      });
      N.datos.no_leidas = N.datos.items.filter((i) => !i.leida).length;
      pintarInsigniaNovedades();
      if (ok > 0) avisar(ok === 1 ? 'Marcada como leída.' : 'Todo marcado como leído.');
    } finally {
      N.marcandoTodas = false;
      if (S.vista === 'novedades') pintarNovedades();
    }
  }

  function filaNovedad(it) {
    const abriendoEsta = N.abriendo === it.id;
    const ocupada = N.abriendo !== null;
    const tarjeta = elemento('article', 'novedad-fila' + (it.leida ? '' : ' sin-leer') + (abriendoEsta ? ' abriendo' : ''));
    tarjeta.dataset.id = it.id;

    // Fila superior: repo + punto sin leer + tiempo
    const meta = elemento('div', 'novedad-meta');
    const repoWrap = elemento('span', 'novedad-repo');
    if (!it.leida) repoWrap.append(elemento('i', 'novedad-punto'));
    const { dueno, nombre } = partirRepo(it.repo);
    if (dueno) repoWrap.append(elemento('span', 'novedad-dueno', dueno));
    repoWrap.append(elemento('span', 'novedad-nombre', nombre));
    meta.append(repoWrap, elemento('time', 'novedad-hace', it.hace || ''));

    // Titular: versión en píldora monoespaciada + título real (si es distinto) + pre-release
    const titular = elemento('div', 'novedad-titular');
    if (it.tag) titular.append(elemento('code', 'novedad-tag', it.tag));
    const mostrarTitulo = it.titulo && it.titulo.trim() && it.titulo.trim() !== (it.tag || '').trim();
    if (mostrarTitulo) titular.append(elemento('b', 'novedad-titulo', it.titulo));
    else if (!it.tag && it.titulo) titular.append(elemento('b', 'novedad-titulo', it.titulo));
    if (it.prerelease) titular.append(elemento('em', 'novedad-pre', 'pre-release'));

    tarjeta.append(meta, titular);
    if (it.resumen) tarjeta.append(elemento('p', 'novedad-resumen', it.resumen));

    // Pie de acciones: chat con Doof (primaria) + marcar leída + abrir en GitHub
    const pie = elemento('div', 'novedad-pie');
    const btnChat = elemento('button', 'novedad-chat' + (it.con_chat ? ' con-chat' : ''));
    btnChat.type = 'button';
    btnChat.disabled = ocupada;
    btnChat.append(svgNovedad(ICONO_NOV_CHAT), elemento('span', '', abriendoEsta ? 'Doof está leyendo…' : it.con_chat ? 'Seguir la conversación' : 'Hablar con Doof'));
    btnChat.addEventListener('click', (e) => { e.stopPropagation(); abrirNovedad(it.id); });
    pie.append(btnChat);

    const acciones = elemento('div', 'novedad-acciones');
    if (!it.leida) {
      const btnLeida = elemento('button', 'novedad-icono-btn novedad-marcar');
      btnLeida.type = 'button';
      btnLeida.disabled = N.marcando.has(it.id) || N.marcandoTodas;
      btnLeida.setAttribute('aria-label', 'Marcar como leída');
      btnLeida.title = 'Marcar como leída';
      btnLeida.append(svgNovedad(ICONO_NOV_CHECK));
      btnLeida.addEventListener('click', (e) => { e.stopPropagation(); marcarNovedadLeida(it.id); });
      acciones.append(btnLeida);
    }

    const href = urlGitHubSegura(it.url, it.repo);
    if (href) {
      const enlace = elemento('a', 'novedad-gh');
      enlace.href = href;
      enlace.target = '_blank';
      enlace.rel = 'noopener noreferrer';
      enlace.setAttribute('aria-label', `Abrir ${it.tag || it.repo} en GitHub`);
      enlace.append(elemento('span', '', 'GitHub'), svgNovedad(ICONO_GH_EXTERNO));
      enlace.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ES_REMOTO) { e.preventDefault(); abrirEnlaceGitHub(href); }
      });
      acciones.append(enlace);
    }

    pie.append(acciones);
    tarjeta.append(pie);

    // Tocar el cuerpo de la tarjeta también abre el chat (sin interferir con enlaces o botones)
    tarjeta.addEventListener('click', (e) => {
      if (ocupada || e.target.closest('a, button')) return;
      abrirNovedad(it.id);
    });
    return tarjeta;
  }

  function pintarFiltrosNovedades(d) {
    const barra = $('#novedades-filtros');
    if (!barra) return;
    barra.textContent = '';
    if (!d?.items.length) { barra.hidden = true; return; }

    // Conteo por repo y lista única en orden de aparición
    const porRepo = new Map();
    for (const it of d.items) {
      const actual = porRepo.get(it.repo) || { total: 0, sinLeer: 0 };
      actual.total += 1;
      if (!it.leida) actual.sinLeer += 1;
      porRepo.set(it.repo, actual);
    }

    // Si el filtro seleccionado ya no existe en los repos, volver a 'todas'
    if (N.filtro !== 'todas' && N.filtro !== 'sin-leer' && !porRepo.has(N.filtro)) N.filtro = 'todas';

    const agregarChip = (valor, etiqueta, extra = {}) => {
      const b = elemento('button', 'novedades-chip' + (N.filtro === valor ? ' activo' : ''));
      b.type = 'button';
      b.dataset.filtro = valor;
      b.setAttribute('aria-pressed', N.filtro === valor ? 'true' : 'false');
      if (extra.punto) b.append(elemento('i', 'novedades-chip-punto'));
      b.append(elemento('span', '', etiqueta));
      if (extra.cuenta) b.append(elemento('em', '', String(extra.cuenta)));
      b.addEventListener('click', () => { N.filtro = valor; pintarNovedades(); });
      barra.append(b);
    };

    agregarChip('todas', 'Todas', { cuenta: d.items.length });
    if (d.no_leidas > 0 || N.filtro === 'sin-leer') {
      agregarChip('sin-leer', 'Sin leer', { cuenta: d.no_leidas || 0 });
    }
    if (porRepo.size > 1 || d.fuentes.length > 1) {
      for (const [repo, info] of porRepo.entries()) {
        const { nombre } = partirRepo(repo);
        agregarChip(repo, nombre, { punto: info.sinLeer > 0 });
      }
    }
    barra.hidden = barra.childElementCount <= 1;
  }

  function filaFuente(f, sinLeerPorRepo, totalPorRepo) {
    const fila = elemento('div', 'novedades-fuente' + (f.error ? ' con-error' : ''));
    const icono = elemento('div', 'novedades-fuente-icono ' + (f.error ? 'mal' : 'bien'));
    icono.append(svgNovedad(f.error ? ICONO_NOV_ALERTA : ICONO_NOV_REPO));

    const texto = elemento('button', 'novedades-fuente-info');
    texto.type = 'button';
    const tieneItems = (totalPorRepo.get(f.repo) || 0) > 0;
    texto.disabled = !tieneItems;
    if (tieneItems) texto.title = `Ver novedades de ${f.repo}`;

    const lineaRepo = elemento('span', 'novedades-fuente-repo');
    const nombreCompleto = elemento('span', 'novedades-fuente-nombre');
    const { dueno, nombre } = partirRepo(f.repo);
    if (dueno) nombreCompleto.append(elemento('span', 'novedad-dueno', dueno));
    nombreCompleto.append(elemento('b', '', nombre));
    lineaRepo.append(nombreCompleto);
    const sinLeer = sinLeerPorRepo.get(f.repo) || 0;
    if (sinLeer > 0) lineaRepo.append(elemento('em', 'novedades-fuente-badge', String(sinLeer)));
    texto.append(lineaRepo);

    if (f.error) {
      texto.append(elemento('small', 'mal', 'No pude revisarlo: ' + f.error));
    } else {
      const sub = elemento('small', 'novedades-fuente-sub');
      if (f.tag) sub.append(elemento('code', 'novedades-fuente-tag', f.tag));
      sub.append(elemento('span', '', (f.tag ? ' · ' : '') + 'revisado ' + f.revisada));
      texto.append(sub);
    }

    if (tieneItems) {
      texto.addEventListener('click', () => {
        N.filtro = f.repo;
        cambiarTabNovedades('feed');
        pintarNovedades();
      });
    }

    const acciones = elemento('div', 'novedades-fuente-acciones');
    const href = urlGitHubSegura(null, f.repo);
    if (href) {
      const abrir = elemento('a', 'novedades-fuente-gh');
      abrir.href = href;
      abrir.target = '_blank';
      abrir.rel = 'noopener noreferrer';
      abrir.setAttribute('aria-label', `Abrir ${f.repo} en GitHub`);
      abrir.title = 'Abrir en GitHub';
      abrir.append(svgNovedad(ICONO_GH_EXTERNO));
      abrir.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ES_REMOTO) { e.preventDefault(); abrirEnlaceGitHub(href); }
      });
      acciones.append(abrir);
    }

    const seguro = N.quitando === f.repo;
    const quitar = elemento('button', 'novedades-quitar' + (seguro ? ' seguro' : ''), seguro ? 'Confirmar' : 'Quitar');
    quitar.type = 'button';
    quitar.setAttribute('aria-label', (seguro ? 'Confirmar: dejar de vigilar ' : 'Dejar de vigilar ') + f.repo);
    quitar.addEventListener('click', () => {
      if (N.quitando === f.repo) { clearTimeout(N.temporizadorQuitar); N.quitando = null; cambiarFuente('quitar', f.repo); return; }
      N.quitando = f.repo;                                  // dos toques: quitar borra también sus novedades sin chat
      clearTimeout(N.temporizadorQuitar);
      N.temporizadorQuitar = setTimeout(() => { N.quitando = null; if (S.vista === 'novedades') pintarNovedades(); }, 4000);
      pintarNovedades();
    });
    acciones.append(quitar);

    fila.append(icono, texto, acciones);
    return fila;
  }

  function pintarNovedades() {
    const cab = $('#novedades-cabecera');
    if (cab) {
      cab.textContent = '';
      cab.appendChild(encabezadoNovedades());
      const accionesCab = elemento('div', 'novedades-cab-acciones');
      if (N.datos?.fuentes?.length > 0) {
        const btnRev = elemento('button', 'novedades-revisar' + (N.revisando ? ' girando' : ''));
        btnRev.type = 'button';
        btnRev.disabled = N.revisando;
        btnRev.title = 'Buscar nuevas releases en todos los repos ahora';
        btnRev.append(svgNovedad(ICONO_NOV_REFRESCAR), elemento('span', '', N.revisando ? 'Revisando…' : 'Actualizar'));
        btnRev.addEventListener('click', revisarNoticiasAhora);
        accionesCab.appendChild(btnRev);
      }
      if (N.datos?.no_leidas > 0) {
        const btnTodas = elemento('button', 'novedades-marcar-todas');
        btnTodas.type = 'button';
        btnTodas.disabled = N.marcandoTodas;
        btnTodas.append(svgNovedad(ICONO_NOV_CHECK), elemento('span', '', N.marcandoTodas ? 'Marcando…' : 'Marcar todo leído'));
        btnTodas.addEventListener('click', marcarTodasLeidas);
        accionesCab.appendChild(btnTodas);
      }
      if (accionesCab.childElementCount > 0) cab.appendChild(accionesCab);
    }

    cambiarTabNovedades(N.tab);
    pintarInsigniaNovedades();

    const d = N.datos;
    pintarFiltrosNovedades(d);

    const caja = $('#novedades-contenido');
    caja.textContent = '';
    if (d?.items.length) {
      const filtrados = d.items.filter((it) => {
        if (N.filtro === 'sin-leer') return !it.leida;
        if (N.filtro !== 'todas') return it.repo === N.filtro;
        return true;
      });
      if (filtrados.length) {
        const lista = elemento('div', 'novedades-lista');
        for (const it of filtrados) lista.append(filaNovedad(it));
        caja.append(lista);
      } else {
        const vacio = elemento('div', 'novedades-vacio');
        vacio.append(elemento('p', '', N.filtro === 'sin-leer' ? 'No te quedan novedades sin leer.' : 'No hay novedades para este filtro.'));
        const verTodas = elemento('button', 'novedades-vacio-btn', 'Ver todas');
        verTodas.type = 'button';
        verTodas.addEventListener('click', () => { N.filtro = 'todas'; pintarNovedades(); });
        vacio.append(verTodas);
        caja.append(vacio);
      }
    } else if (d && !d.fuentes.length) {
      const vacio = elemento('div', 'novedades-vacio');
      vacio.append(elemento('p', '', 'Todavía no vigilas ningún repo. Agrega uno para recibir aquí sus nuevas versiones.'));
      const irRepos = elemento('button', 'novedades-vacio-btn', 'Agregar primer repo');
      irRepos.type = 'button';
      irRepos.addEventListener('click', () => { cambiarTabNovedades('repos'); $('#novedades-repo')?.focus(); });
      vacio.append(irRepos);
      caja.append(vacio);
    }

    if (N.datos && N.falla) caja.append(elemento('p', 'casa-nota usdt-error', 'No pude actualizar ahora: ' + textoDeFalla(N.falla)));

    // Panel Repos
    const cupo = $('#novedades-cupo');
    if (cupo) cupo.textContent = d ? `${d.fuentes.length} / ${d.limite_fuentes || 15}` : '';

    const sinLeerPorRepo = new Map();
    const totalPorRepo = new Map();
    if (d?.items) {
      for (const it of d.items) {
        totalPorRepo.set(it.repo, (totalPorRepo.get(it.repo) || 0) + 1);
        if (!it.leida) sinLeerPorRepo.set(it.repo, (sinLeerPorRepo.get(it.repo) || 0) + 1);
      }
    }

    const fuentes = $('#novedades-fuentes');
    fuentes.textContent = '';
    if (d?.fuentes.length) {
      fuentes.classList.remove('vacio');
      for (const f of d.fuentes) fuentes.append(filaFuente(f, sinLeerPorRepo, totalPorRepo));
    } else {
      fuentes.classList.add('vacio');
      fuentes.append(elemento('p', 'casa-nota', 'Todavía ninguno. Pega la URL de un repo de GitHub y toca Vigilar. También puedes pedírselo a Doof por el chat.'));
    }
    $('#novedades-agregar').disabled = N.agregando;
    $('#novedades-agregar').textContent = N.agregando ? 'Mirando…' : 'Vigilar';
  }

  async function cambiarFuente(accion, repo) {
    const error = $('#novedades-error');
    error.hidden = true;
    N.agregando = accion === 'agregar';
    pintarNovedades();
    try {
      const r = await api('/noticias/fuentes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion, repo }) }, TIEMPO_ABRIR_NOVEDAD_MS);
      N.datos = r.panel;
      N.falla = null;
      if (accion === 'agregar') {
        $('#novedades-repo').value = '';
        avisar(r.tag ? `Listo: vigilo ${r.repo}. Su última versión es la ${r.tag}.` : `Listo: vigilo ${r.repo}. Aún no tiene versiones publicadas.`);
      } else {
        avisar(`Ya no vigilo ${r.repo}.`);
      }
    } catch (e) {
      if (e.status === 401) return;
      error.textContent = textoDeFalla(e);
      error.hidden = false;
    } finally {
      N.agregando = false;
    }
    pintarInsigniaNovedades();
    if (S.vista === 'novedades') pintarNovedades();
  }

  async function abrirNovedad(id) {
    if (N.abriendo) return;
    N.abriendo = id;
    if (S.vista === 'novedades') pintarNovedades();
    try {
      const r = await api('/noticias/' + encodeURIComponent(id) + '/chat', { method: 'POST' }, TIEMPO_ABRIR_NOVEDAD_MS);
      const it = N.datos?.items.find((i) => i.id === id);
      if (it) {
        if (!it.leida && N.datos.no_leidas > 0) N.datos.no_leidas -= 1;
        it.leida = true;
        it.con_chat = true;
      }
      pintarInsigniaNovedades();
      await verConversacion(r.conv);
      cargarConversaciones();         // el chat nuevo entra al historial
    } catch (e) {
      if (e.status === 401) return;
      avisar(e.status === 404 ? 'Esa novedad ya no está.' : 'No pude abrir la novedad: ' + textoDeFalla(e));
      cargarNoticias();
    } finally {
      N.abriendo = null;
      if (S.vista === 'novedades') pintarNovedades();
    }
  }

  // ---------------------------------------------------------------- luz y PC
  // Todo llega resuelto de Doof: aquí no se decide si hay luz ni se calcula nada, solo se pinta.
  async function refrescarSeccion() {
    const turno = ++S.turnoSeccion;
    const vista = S.vista;
    if (vista !== 'luz' && vista !== 'pc' && vista !== 'agentes' && vista !== 'usdt' && vista !== 'novedades' && vista !== 'presencia' && vista !== 'investigador') return;
    if (!document.hidden) await (vista === 'luz' ? cargarLuz() : vista === 'presencia' ? cargarPresencia() : vista === 'agentes' ? cargarAgentes() : vista === 'usdt' ? cargarUsdt() : vista === 'novedades' ? cargarNoticias() : vista === 'investigador' ? cargarInvestigador() : cargarPc());
    if (turno !== S.turnoSeccion || S.vista !== vista) return;
    await pausa(vista === 'presencia' ? 5000 : vista === 'luz' ? REFRESCO_LUZ_MS : vista === 'agentes' ? REFRESCO_AGENTES_MS : vista === 'usdt' ? REFRESCO_USDT_MS : vista === 'novedades' ? REFRESCO_NOVEDADES_MS : vista === 'investigador' ? REFRESCO_INVESTIGADOR_MS : REFRESCO_PC_MS);
    if (turno === S.turnoSeccion) refrescarSeccion();
  }

  function elemento(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function encabezadoCasa(clase, titulo, detalle) {
    const caja = elemento('div', 'casa ' + clase);
    const h2 = elemento('h2', '', titulo);
    h2.id = 'casa-titulo-' + S.vista;
    caja.append(elemento('i'), h2);
    if (detalle) caja.append(elemento('p', '', detalle));
    return caja;
  }

  function textoDeFalla(e) {
    // Con el túnel caído, Cloudflare contesta 530 sin JSON: "error 530" no le dice nada a nadie.
    if (e.sinRed || (e.status >= 500 && /^error \d+$/.test(e.message))) return 'No llego a la PC. Puede estar apagada o sin internet: desde aquí no se distingue.';
    if (e.status === 404) return 'Falta reiniciar Doof en la PC para activar esta sección.';
    return e.message;
  }

  const decimal = (n) => String(n).replace('.', ',');

  function lecturas(pares) {
    const lista = elemento('dl', 'lecturas');
    for (const [nombre, valor] of pares) {
      const fila = elemento('div');
      fila.append(elemento('dt', '', nombre), elemento('dd', '', valor));
      lista.appendChild(fila);
    }
    return lista;
  }

  async function cargarLuz() {
    try {
      S.luz = await api('/luz', {}, TIEMPO_LUZ_MS);
      S.luzFalla = null;
      S.luzLeida = new Date();
    } catch (e) {
      if (e.status === 401) return;
      S.luz = null;       // una lectura vieja haría creer que todavía se sabe cómo está la casa
      S.luzFalla = e;
    }
    if (S.vista === 'luz') pintarLuz();
    else if (S.vista === 'inicio') pintarEstadoCasa();
    guardarCache();
  }

  function encabezadoLuz() {
    const d = S.luz;
    if (S.luzFalla) return encabezadoCasa('', 'No sé si hay luz', textoDeFalla(S.luzFalla));
    if (!d) return encabezadoCasa('', 'Mirando las baterías…');
    if (d.estado === 'sin_respuesta' && d.falta_clave) return encabezadoCasa('', 'No sé si hay luz', 'A Doof le falta la contraseña del panel de Baterías para leer lo que publica la Raspberry.');
    if (d.estado === 'sin_respuesta') {
      const u = d.ultimo;
      const ultimo = u ? ` Último dato hace ${u.hace}${u.soc_pct === null ? '' : `: batería al ${u.soc_pct} %`}.` : '';
      return encabezadoCasa('', 'No sé si hay luz', 'No llegan datos recientes de la Raspberry: se reinicia con cada corte, o puede estar sin internet.' + ultimo);
    }
    if (d.estado === 'bms_desconectado') return encabezadoCasa('', 'No sé si hay luz', 'La Raspberry responde, pero no está leyendo el BMS de las baterías.');
    if (d.estado === 'sin_luz') {
      const corte = d.corte_actual;
      return encabezadoCasa('mal', 'Sin luz', corte ? `Desde ${corte.desde} · lleva ${corte.dura}` : 'Las baterías están sosteniendo la casa.');
    }
    const sentido = { cargando: 'Las baterías están cargando.', descargando: 'Las baterías descargan un momento, sin corte confirmado.', reposo: 'Las baterías están en reposo.' };
    return encabezadoCasa('bien', 'Hay luz', sentido[d.bateria?.sentido]);
  }

  function nodoBateria(b) {
    const caja = elemento('div', 'bateria');
    const cab = elemento('div', 'bateria-cab');
    cab.append(elemento('b', '', b.soc_pct === null ? 'Batería sin dato' : `${b.soc_pct} %`));
    if (b.restante) cab.append(elemento('small', '', `${b.restante.etiqueta} ${b.restante.texto}`.trim()));
    caja.append(cab);
    if (b.soc_pct !== null) {
      const medidor = elemento('div', 'medidor' + (b.soc_pct <= 15 ? ' bajo' : b.soc_pct <= 35 ? ' medio' : ''));
      const relleno = elemento('span');
      relleno.style.width = Math.min(100, Math.max(0, b.soc_pct)) + '%';
      medidor.appendChild(relleno);
      caja.append(medidor);
    }
    return caja;
  }

  function pintarLuz() {
    const caja = $('#luz-contenido');
    caja.textContent = '';
    caja.appendChild(encabezadoLuz());
    const d = S.luz;
    if (!d || !d.bateria) return;
    const b = d.bateria;
    caja.append(nodoBateria(b));
    const sinDato = (v, unidad) => (v === null || v === undefined ? '—' : `${decimal(v)} ${unidad}`);
    caja.append(lecturas([['Potencia', sinDato(b.potencia_w, 'W')], ['Voltaje', sinDato(b.voltaje_v, 'V')], ['Temperatura', sinDato(b.temperatura_c, '°C')]]));
    if (d.cortes?.length) {
      caja.append(elemento('h3', 'casa-subtitulo', 'Últimos cortes'));
      for (const c of d.cortes) {
        const fila = elemento('div', 'corte');
        fila.append(elemento('span', '', c.inicio), elemento('small', '', c.potencia_w ? `${c.dura} · ${c.potencia_w} W` : c.dura));
        caja.append(fila);
      }
    }
    const partes = [];
    if (d.totales) partes.push(`${d.totales.cortes} ${d.totales.cortes === 1 ? 'corte' : 'cortes'} y ${decimal(d.totales.horas)} h con las baterías en total.`);
    if (S.luzLeida) partes.push(`Leído a las ${hora(S.luzLeida)}.`);
    if (partes.length) caja.append(elemento('p', 'casa-nota', partes.join(' ')));
  }

  // ---------------------------------------------------------------- presencia (Funciones experimentales)
  // Provisional. Para retirarla: este bloque, su <section> y su fila del menú en index.html, las tres claves de S, y /api/presencia en servidor.py.
  async function cargarPresencia() {
    try {
      S.presencia = await api('/presencia', {}, TIEMPO_LUZ_MS);
      S.presenciaFalla = null;
      S.presenciaLeida = new Date();
    } catch (e) {
      S.presencia = null;       // un dato viejo haría creer que todavía se sabe dónde está
      S.presenciaFalla = e;
    }
    if (S.vista === 'presencia') pintarPresencia();
  }

  function encabezadoPresencia() {
    const d = S.presencia;
    if (S.presenciaFalla) return encabezadoCasa('', 'No sé dónde estás', textoDeFalla(S.presenciaFalla));
    if (!d) return encabezadoCasa('', 'Buscándote…', '');
    if (d.estado === 'sin_respuesta') {
      if (d.falta_clave) return encabezadoCasa('', 'No sé dónde estás', 'A Doof le falta la contraseña del panel de Baterías para leer lo que publica la Raspberry.');
      return encabezadoCasa('', 'No sé dónde estás', 'No llegan datos recientes del Centinela: puede estar apagado, o la Raspberry reiniciándose o sin internet.' + (d.ultimo ? ` Último dato: ${d.ultimo}.` : ''));
    }
    if (d.estado === 'sin_determinar') return encabezadoCasa('', 'Todavía no lo sé', 'El Centinela acaba de arrancar y aún no te ha visto. Tarda hasta 5 minutos en decidir que no estás.');
    const desde = d.desde ? `Desde las ${d.desde.hora} · lleva ${d.desde.lleva}` : '';
    if (d.estado === 'fuera') {
      if (d.fuente === 'esp32') {
        return encabezadoCasa('', 'No te veo en el cuarto', 'Sin señal Bluetooth en la ESP32. Sin la Raspberry no puedo comprobar si sigues en el Wi-Fi de la casa.');
      }
      return encabezadoCasa('mal', 'No estás en casa', desde);
    }
    return encabezadoCasa('bien', d.estado === 'en_cuarto' ? 'Estás en tu cuarto' : 'Estás en casa', desde);
  }

  function pintarPresencia() {
    const caja = $('#presencia-contenido');
    caja.textContent = '';
    caja.appendChild(encabezadoPresencia());
    const d = S.presencia;
    if (!d || d.estado === 'sin_respuesta') return;
    if (d.senal) {
      const medidor = elemento('div', 'medidor' + (d.senal.nivel === 'débil' ? ' bajo' : d.senal.nivel === 'media' ? ' medio' : ''));
      const relleno = elemento('span');
      relleno.style.width = d.senal.pct + '%';
      medidor.appendChild(relleno);
      caja.append(medidor);
    }
    const via = d.via === 'bluetooth' ? 'Bluetooth' : d.via === 'wifi' ? 'Wi-Fi de la casa' : '—';
    const pares = [['Te detecté por', via]];
    pares.push(['Señal Bluetooth', d.senal ? `${d.senal.dbm} dBm · ${d.senal.nivel}` : 'sin señal']);
    if (d.wifi_hace) pares.push(['Visto en el Wi-Fi', d.wifi_hace === 'ahora mismo' ? d.wifi_hace : `hace ${d.wifi_hace}`]);
    if (d.estado !== 'sin_determinar' && d.estado !== 'fuera') caja.append(lecturas(pares));
    if (d.fuente === 'esp32') caja.append(elemento('p', 'casa-nota', 'Leyendo directo de la ESP32 (canal secundario: la Raspberry no responde). Solo Bluetooth, sin Wi-Fi ni historial.'));
    if (!d.sensor) caja.append(elemento('p', 'casa-nota', 'El sensor del cuarto (ESP32) no está respondiendo: sé si estás en casa por el Wi-Fi, pero no si estás en tu cuarto.'));
    if (d.eventos?.length) {
      caja.append(elemento('h3', 'casa-subtitulo', 'Entradas y salidas'));
      for (const e of d.eventos) {
        const fila = elemento('div', 'corte');
        fila.append(elemento('span', '', e.texto), elemento('small', '', e.hora));
        caja.append(fila);
      }
    }
    if (S.presenciaLeida) caja.append(elemento('p', 'casa-nota', `Leído a las ${hora(S.presenciaLeida)}. Función experimental.`));
  }

  function ponerCuentaApagado(segundos) {
    S.apagadoHasta = segundos > 0 ? Date.now() + segundos * 1000 : 0;
  }

  const segundosParaApagar = () => Math.max(0, Math.ceil((S.apagadoHasta - Date.now()) / 1000));

  async function cargarPc() {
    const promWacon = !ES_REMOTO ? cargarWacon() : Promise.resolve();
    try {
      S.pc = await api('/pc');
      S.pcFalla = null;
      S.pcLeida = new Date();
      const faltan = S.pc.apagado_faltan_seg || 0;
      if (faltan > 0) ponerCuentaApagado(faltan);
      // Si faltaba y ya no: lo cancelaron desde otro lado. Si ya pasó la hora, se está apagando, salvo que pase demasiado.
      else if (segundosParaApagar() > 0 || Date.now() - S.apagadoHasta > APAGANDO_COMO_MAXIMO_MS) S.apagadoHasta = 0;
    } catch (e) {
      if (e.status === 401) return;
      S.pc = null;
      S.pcFalla = e;
    }
    await promWacon;
    if (S.vista === 'pc') { pintarPc(); pintarAccesoWacon(); }
    else if (S.vista === 'inicio') pintarEstadoCasa();
    guardarCache();
  }

  function textoCuenta() {
    const faltan = segundosParaApagar();
    return faltan > 0 ? `Se apaga en ${faltan} s` : 'Apagándose…';
  }

  let relojCuenta = null;
  function pintarPc() {
    const caja = $('#pc-datos');
    caja.textContent = '';
    clearInterval(relojCuenta);
    if (S.apagadoHasta && Date.now() - S.apagadoHasta > APAGANDO_COMO_MAXIMO_MS) S.apagadoHasta = 0;
    if (S.apagadoHasta) {
      caja.appendChild(encabezadoCasa('alerta', textoCuenta(), 'Lo que esté abierto se va a cerrar.'));
      relojCuenta = setInterval(() => {
        const titulo = $('#casa-titulo-pc');
        if (titulo) titulo.textContent = textoCuenta();
        if (!segundosParaApagar()) { clearInterval(relojCuenta); pintarAccionesPc(); }
      }, 1000);
    } else if (S.pcFalla) {
      caja.appendChild(encabezadoCasa('mal', 'No responde', textoDeFalla(S.pcFalla)));
    } else if (!S.pc) {
      caja.appendChild(encabezadoCasa('', 'Preguntándole a la PC…'));
    } else {
      caja.appendChild(encabezadoCasa('bien', 'Encendida', `Desde hace ${S.pc.encendida_hace}`));
    }
    if (S.pc && !S.pcFalla) caja.appendChild(lecturas([['CPU', `${S.pc.cpu} %`], ['Memoria', `${S.pc.ram} %`]]));
    pintarAccionesPc();
  }

  function botonCasa(texto, clase, alTocar) {
    const b = elemento('button', 'accion-casa' + (clase ? ' ' + clase : ''), texto);
    b.type = 'button';
    if (alTocar) b.addEventListener('click', () => alTocar(b));
    return b;
  }

  async function pedirApagado(boton) {
    boton.disabled = true;
    try {
      await postJson('/pc/apagar');
      await cargarAprobaciones();
    } catch (e) {
      boton.disabled = false;
      avisar(e.status === 404 ? 'Falta reiniciar Doof en la PC.' : 'No pude pedirlo: ' + e.message);
    }
  }

  async function cancelarApagado(boton) {
    boton.disabled = true;
    try {
      const d = await postJson('/pc/cancelar-apagado');
      S.apagadoHasta = 0;
      avisar(d.ok ? 'Apagado cancelado. La PC sigue prendida.' : 'Windows ya no tenía nada programado.');
    } catch (e) {
      avisar('No pude cancelarlo: ' + e.message);
    }
    await cargarPc();
    pintarPc();
  }

  function pintarAccionesPc() {
    const caja = $('#pc-acciones');
    caja.textContent = '';
    const tarjetaAbierta = S.aprobaciones.some((a) => a.tipo === TIPO_APAGAR);
    if (S.apagadoHasta) {
      if (segundosParaApagar() > 0) caja.append(botonCasa('Cancelar el apagado', '', cancelarApagado));
    } else if (S.pc && !S.pcFalla && !tarjetaAbierta) {
      caja.append(botonCasa('Apagar la PC', 'peligro', pedirApagado));
    }
  }

  // ---------------------------------------------------------------- WhatsApp (Wacon, solo en esta PC)
  const CLAVE_CUENTA_WACON = 'doof_wacon_cuenta';
  const cuentaWaconGuardada = () => (leerGuardado(CLAVE_CUENTA_WACON) === 'doof' ? 'doof' : 'personal');
  const W = { cuenta: cuentaWaconGuardada(), datos: null, falla: null, abriendo: false };

  function actualizarBotonMenuWacon() {
    const b = $('#menu-wacon');
    if (!b || ES_REMOTO) return;
    b.hidden = false;
    b.textContent = W.cuenta === 'doof' ? 'Abrir WhatsApp de Doof (Wacon)' : 'Abrir WhatsApp (Wacon)';
  }

  async function cargarWacon() {
    if (ES_REMOTO) return;
    try {
      W.datos = await api('/pc/wacon', {}, 5000, true);
      W.falla = null;
    } catch (e) {
      if (e.status === 401) return;
      W.datos = null;
      W.falla = e;
    }
  }

  async function abrirWaconEnPc(cuenta, boton, accion = 'abrir') {
    if (ES_REMOTO || W.abriendo) return;
    W.abriendo = true;
    if (boton) boton.disabled = true;
    if (S.vista === 'pc') pintarAccesoWacon();
    try {
      const cuerpo = accion === 'abrir' ? { cuenta } : { cuenta, accion };
      await postJson('/pc/wacon', cuerpo);
      if (accion === 'relogin') {
        avisar('Abriendo terminal para escanear el QR y resincronizar hoy…');
      } else {
        avisar(cuenta === 'doof' ? 'Abriendo WhatsApp de Doof en terminal…' : 'Abriendo tu WhatsApp en terminal…');
      }
    } catch (e) {
      avisar(e.status === 404 ? 'Falta reiniciar el puente de DoofApp en la PC.' : ('No pude abrir Wacon: ' + e.message));
    } finally {
      W.abriendo = false;
      if (boton) boton.disabled = false;
      if (S.vista === 'pc') pintarAccesoWacon();
    }
  }

  function textoEstadoCuentaWacon(info) {
    if (!info) return 'Consultando sesión local…';
    if (info.estado === 'conectado') return `Sesión conectada en esta PC (puerto ${info.puerto}).`;
    if (info.estado === 'reconectando') return `Reconectando con WhatsApp… (puerto ${info.puerto}).`;
    if (info.estado === 'inactivo') return `Sesión vinculada · el demonio arranca solo al abrir (puerto ${info.puerto}).`;
    return 'Sin sesión vinculada · al abrir podrás escanear el QR en la terminal.';
  }

  function clasePuntoWacon(info) {
    if (!info) return '';
    if (info.estado === 'conectado') return 'bien';
    if (info.estado === 'inactivo') return 'bien';
    if (info.estado === 'reconectando') return 'espera';
    return 'mal';
  }

  function pintarAccesoWacon() {
    const caja = $('#pc-wacon');
    if (!caja) return;
    if (ES_REMOTO) {
      caja.hidden = true;
      return;
    }
    caja.hidden = false;
    caja.textContent = '';
    caja.append(elemento('h3', 'mini-titulo', 'WhatsApp (Wacon)'));

    const pestanas = elemento('div', 'wacon-pestanas');
    pestanas.setAttribute('role', 'tablist');
    pestanas.setAttribute('aria-label', 'Cuenta de WhatsApp');
    for (const [id, etiqueta] of [['personal', 'Personal'], ['doof', 'Número de Doof']]) {
      const info = W.datos?.cuentas?.[id] || null;
      const b = elemento('button', 'wacon-pestana');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(W.cuenta === id));
      const punto = elemento('i', ('wacon-punto ' + clasePuntoWacon(info)).trim());
      b.append(punto, elemento('span', '', etiqueta));
      b.addEventListener('click', () => {
        W.cuenta = id;
        guardar(CLAVE_CUENTA_WACON, id === 'doof' ? 'doof' : '');
        actualizarBotonMenuWacon();
        pintarAccesoWacon();
      });
      pestanas.appendChild(b);
    }
    caja.appendChild(pestanas);

    const actual = W.datos?.cuentas?.[W.cuenta] || null;
    if (W.falla) {
      caja.appendChild(elemento('p', 'casa-nota', W.falla.status === 404
        ? 'Falta reiniciar el puente de DoofApp en la PC para activar este botón.'
        : 'No pude leer el estado local de Wacon: ' + textoDeFalla(W.falla)));
    } else if (W.datos && !W.datos.disponible) {
      caja.appendChild(elemento('p', 'casa-nota', 'No encontré Wacon o Node.js instalados en esta PC.'));
    } else {
      caja.appendChild(elemento('p', 'casa-nota', textoEstadoCuentaWacon(actual)));
    }

    const textoBoton = W.abriendo
      ? 'Abriendo terminal…'
      : (W.cuenta === 'doof' ? 'Abrir WhatsApp de Doof en terminal' : 'Abrir mi WhatsApp en terminal');
    const boton = botonCasa(textoBoton, '', (b) => abrirWaconEnPc(W.cuenta, b, 'abrir'));
    boton.disabled = W.abriendo || (W.datos ? !W.datos.disponible : false);
    caja.appendChild(boton);

    if (actual?.vinculada && (!W.datos || W.datos.disponible)) {
      const bRelogin = botonCasa('Resincronizar con el teléfono (QR)', 'discreta', (b) => abrirWaconEnPc(W.cuenta, b, 'relogin'));
      bRelogin.disabled = W.abriendo;
      bRelogin.title = 'Renueva la sesión por QR conservando todo el historial de wacon.db';
      caja.appendChild(bRelogin);
    }
  }

  // ---------------------------------------------------------------- Charlene
  // Vive en la Raspberry y contesta aunque la PC esté apagada: nada de aquí pasa por el puente, salvo instalar la llave. Lo que dice la Pi se pinta con textContent.
  // Los botones los decide ella: aquí solo se ordenan por tema, y un id que no esté en esta lista cae en el último grupo, así que uno nuevo aparece solo.
  const GRUPOS_MINI = [
    ['PC', ['estado_pc', 'encender']],
    ['Casa', ['luz', 'autonomia', 'cortes']],
    ['Agenda', ['horario', 'notas']],
    ['Charlene', ['estado_doof', 'reinicios', 'modo_seguro', 'modo_normal']],
  ];
  const CLAVE_MENU_MINI = 'mini_doof_menu';
  const MINI_NO_RESPONDE = 'No me llega nada de la Raspberry. Se reinicia cada vez que cambia entre baterías y calle: prueba otra vez en un par de minutos.';
  const SALUDO_MINI = 'Soy Charlene. Vivo en la Raspberry, así que contesto aunque la PC esté apagada. Los botones leen datos reales; si me escribes, respondo con lo que sé y puedo equivocarme.';
  const TEXTO_CONEXION_MINI = { buscando: 'Buscando la Raspberry…', lista: 'Raspberry en línea', caida: 'La Raspberry no responde' };

  function menuGuardadoMini() {
    try { return JSON.parse(localStorage.getItem(CLAVE_MENU_MINI)) || null; } catch (e) { return null; }
  }

  // `chat`: el que está en pantalla (null = uno nuevo que nace con el primer mensaje, como los de Doof). `enVuelo`: lo que espera esta página; lo
  // demás que figure esperando quedó de una página que el sistema cerró, y solo puede llegar como respuesta tardía.
  const CLAVE_MODO_MINI = 'mini_doof_modo';
  const CLAVE_MODELO_XBOX = 'mini_doof_modelo_xbox';
  const MODELO_XBOX_DEFECTO = 'auto';
  const MODELOS_XBOX_VALIDOS = new Set(['auto', 'granite42-3b', 'qwen25-coder-1.5b', 'qwen3-1.7b', 'gemma4-e2b']);
  const modeloXboxGuardado = () => {
    const g = leerGuardado(CLAVE_MODELO_XBOX);
    return MODELOS_XBOX_VALIDOS.has(g) ? g : MODELO_XBOX_DEFECTO;
  };
  const mini = { chat: null, chats: [], enVuelo: new Set(), menu: menuGuardadoMini(), menuAlDia: false, grupo: 'PC', confirmando: null, conexion: '', sinPc: false, relojAbrir: null, instalandoLocal: null, modo: leerGuardado(CLAVE_MODO_MINI) === 'xbox' ? 'xbox' : 'pi', modeloXbox: modeloXboxGuardado(), pdf: null, servicioPc: { activo: false, disponible: true, cargando: false, error: '', cargado: false } };
  const MINI_SE_PERDIO = 'Esta respuesta no llegó: la app se cerró mientras la Raspberry contestaba y ya no la guarda. Pregúntamelo otra vez.';
  const miniOcupado = () => !!mini.chat && mini.chat.mensajes.some((m) => m.esperando);
  const idAlAzar = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  const hayEsperasMini = () => mini.chats.some((c) => c.mensajes.some((m) => m.esperando));

  const pcCaida = () => S.conectado === false || !!S.pcFalla;
  const xboxMiniDisponible = () => window.MiniDoof.instalada() || !pcCaida();
  const modoXboxMiniActivo = () => xboxMiniDisponible() && (mini.modo === 'xbox' || !!mini.pdf);
  const actualizarEstadoBotonMini = () => {
    const envio = $('#mini-enviar');
    if (envio) envio.disabled = miniOcupado() || (!$('#mini-entrada').value.trim() && !mini.pdf);
  };
  const textoConexionMini = () => (modoXboxMiniActivo()
    ? (window.MiniDoof.instalada() ? 'Xbox vía Raspberry (xllama)' : 'Xbox directa (PC)')
    : (TEXTO_CONEXION_MINI[mini.conexion] || ''));

  function alCambiarConexionMini() {
    const caida = pcCaida();
    if (caida === mini.sinPc) return;
    mini.sinPc = caida;
    clearTimeout(mini.relojAbrir);
    if (caida) {
      mini.grupo = 'PC';
      // Con margen: un corte de segundos del túnel no debe sacar a nadie de la sección PC.
      mini.relojAbrir = setTimeout(() => {
        if (pcCaida() && S.vista === 'pc' && window.MiniDoof.instalada()) irASeccion('mini');
      }, ESPERA_ABRIR_MINI_MS);
    }
    if (S.vista === 'pc') pintarAccesoMini();
    if (S.vista === 'mini') pintarAccionesMini();
  }

  async function instalarLlaveLocalMini() {
    if (mini.instalandoLocal) return mini.instalandoLocal;
    mini.instalandoLocal = (async () => {
      ponerConexionMini('buscando');
      const d = await postJson('/mini-doof/llave-local');
      await window.MiniDoof.instalar(d.clave);
      mini.menuAlDia = false;
      if (S.aprobaciones.some((a) => a.tipo === TIPO_LLAVE)) {
        await cargarAprobaciones();
      }
      actualizarBarra();
      pintarMini();
    })();
    try {
      await mini.instalandoLocal;
    } catch (e) {
      ponerConexionMini('');
      throw e;
    } finally {
      mini.instalandoLocal = null;
    }
  }

  async function pedirLlaveMini(boton) {
    boton.disabled = true;
    try {
      if (!ES_REMOTO) {
        await instalarLlaveLocalMini();
        avisar('Llave de Charlene instalada en esta PC.');
        if (S.vista !== 'mini') await irASeccion('mini');
        else await abrirMini();
        return;
      }
      await postJson('/mini-doof/pedir-llave');
      await irASeccion('pc');
      await cargarAprobaciones();
      pintarAccesoMini();
    } catch (e) {
      boton.disabled = false;
      avisar(e.status === 404 ? 'Falta reiniciar Doof en la PC.' : 'No pude pedirla: ' + e.message);
    }
  }

  // ---- servicio Charlene/xllama desde la PC (switcher)
  function textoEstadoServicioPc() {
    const s = mini.servicioPc;
    if (s.cargando) return s.activo ? 'Deteniendo servicio en PC…' : 'Levantando servicio en PC…';
    if (!s.disponible && s.error) return s.error;
    if (s.activo) return 'Activo · la PC atiende xllama';
    return s.cargado ? 'Apagado · atiende la Raspberry' : 'Comprobando servicio en PC…';
  }

  function actualizarUiServicioPc() {
    const sw = $('#mini-pc-switch');
    if (sw) {
      const visible = modoXboxMiniActivo() && !pcCaida() && !!S.token;
      sw.hidden = !visible;
      sw.setAttribute('aria-checked', String(!!mini.servicioPc.activo));
      sw.disabled = !!mini.servicioPc.cargando || !mini.servicioPc.disponible;
      sw.title = textoEstadoServicioPc();
    }
    if (S.vista === 'pc') pintarAccesoMini();
  }

  async function cargarServicioPcMini() {
    if (pcCaida() || !S.token) return;
    try {
      const d = await api('/pc/charlene-pc');
      mini.servicioPc = {
        activo: !!d.activo,
        disponible: d.disponible !== false,
        cargando: false,
        error: d.error || '',
        cargado: true,
      };
    } catch (e) {
      mini.servicioPc.cargado = true;
      mini.servicioPc.cargando = false;
      if (e.status === 404) {
        mini.servicioPc.disponible = false;
        mini.servicioPc.error = 'Falta reiniciar DoofApp en la PC.';
      }
    }
    actualizarUiServicioPc();
  }

  async function alternarServicioPcMini() {
    if (mini.servicioPc.cargando || pcCaida()) return;
    const objetivo = !mini.servicioPc.activo;
    mini.servicioPc.cargando = true;
    actualizarUiServicioPc();
    try {
      const d = await postJson('/pc/charlene-pc', { activo: objetivo });
      mini.servicioPc = {
        activo: !!d.activo,
        disponible: d.disponible !== false,
        cargando: false,
        error: d.error || '',
        cargado: true,
      };
      avisar(d.activo ? 'Servicio xllama en PC activado.' : 'Servicio xllama en PC detenido.');
    } catch (e) {
      mini.servicioPc.cargando = false;
      avisar(e.status === 404 ? 'Falta reiniciar DoofApp en la PC.' : ('No pude cambiar el servicio: ' + e.message));
    }
    actualizarUiServicioPc();
  }

  // ---- en la sección PC: solo el acceso
  function pintarAccesoMini() {
    const caja = $('#pc-mini-doof');
    caja.textContent = '';
    caja.append(elemento('h3', 'mini-titulo', 'Charlene'));
    const pedida = S.aprobaciones.some((a) => a.tipo === TIPO_LLAVE);
    if (window.MiniDoof.instalada()) {
      caja.append(elemento('p', 'casa-nota', 'Contesta y puede encender la PC aunque esté apagada.'));
      caja.append(botonCasa('Abrir Charlene', '', () => irASeccion('mini')));
      if (!pcCaida() && !pedida) caja.append(botonCasa('Instalar la llave de nuevo', 'discreta', pedirLlaveMini));
    } else if (!ES_REMOTO && !pcCaida()) {
      caja.append(elemento('p', 'casa-nota', 'Vive en la Raspberry. En esta PC se abre directo sin huella.'));
      caja.append(botonCasa('Abrir Charlene', '', () => irASeccion('mini')));
    } else if (pcCaida()) {
      caja.append(elemento('p', 'casa-nota', 'Este teléfono no tiene su llave, y solo se instala con la PC encendida.'));
    } else {
      caja.append(elemento('p', 'casa-nota', 'Contesta y puede encender la PC aunque esté apagada. Instala su llave ahora: con la PC apagada ya no se puede.'));
      if (!pedida) caja.append(botonCasa('Instalar la llave', '', pedirLlaveMini));
    }
    if (!pcCaida() && S.token) {
      const fila = elemento('div', 'charlene-pc-switch');
      const info = elemento('span', 'mini-pc-texto');
      info.append(elemento('strong', '', 'Servicio xllama en PC'), elemento('small', '', textoEstadoServicioPc()));
      const sw = elemento('button', 'interruptor');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(!!mini.servicioPc.activo));
      sw.setAttribute('aria-label', 'Activar servicio xllama desde la PC');
      sw.disabled = !!mini.servicioPc.cargando || !mini.servicioPc.disponible;
      sw.addEventListener('click', alternarServicioPcMini);
      fila.append(info, sw);
      caja.append(fila);
    }
  }

  // ---- su pantalla
  async function abrirMini() {
    pintarMini();
    if (!window.MiniDoof.instalada()) {
      if (!ES_REMOTO && S.token && !pcCaida()) {
        try {
          await instalarLlaveLocalMini();
        } catch (e) {
          avisar('No pude activar Charlene en esta PC: ' + e.message);
          pintarMini();
          return;
        }
      } else {
        return;
      }
    }
    try {
      if (!window.MiniDoof.abierta()) await window.MiniDoof.abrir();
    } catch (e) {
      avisar(e.message);
      pintarMini();
      return;
    }
    if (!mini.menuAlDia) cargarMenuMini();
    cargarServicioPcMini();
  }

  function ponerConexionMini(estado) {
    mini.conexion = estado;
    actualizarEstado();
  }

  async function cargarMenuMini() {
    ponerConexionMini('buscando');
    pintarAccionesMini();
    try {
      mini.menu = (await window.MiniDoof.pedir('menu')).botones || [];
      mini.menuAlDia = true;
      try { localStorage.setItem(CLAVE_MENU_MINI, JSON.stringify(mini.menu)); } catch (e) { /* solo adelanta los botones */ }
      ponerConexionMini('lista');
    } catch (e) {
      ponerConexionMini('caida');
    }
    pintarAccionesMini();
  }

  // ---- chats guardados (en el teléfono: ver MiniDoof.chats)
  function guardarChatMini(chat) {
    chat.actualizado = new Date().toISOString();
    window.MiniDoof.chats.guardar(chat).catch(() => { /* sin almacenamiento, el chat vive mientras la app siga abierta */ });
    mini.chats = [chat, ...mini.chats.filter((c) => c.id !== chat.id)];
  }

  function usarChatMini(chat) {
    mini.chat = chat;
    guardar(CLAVE_CHAT_MINI, chat ? chat.id : '');
    if (chat) revisarEsperasMini(chat);
    if (S.vista === 'mini') actualizarBarra();
  }

  // Lo que figura esperando sin que esta página lo espere quedó de una que el sistema cerró: puede llegar todavía (EMQX lo guardó) hasta que se vence.
  function revisarEsperasMini(chat) {
    let cambio = false;
    for (const m of chat.mensajes) {
      if (!m.esperando || mini.enVuelo.has(m.n)) continue;
      const falta = (m.enviado || 0) + ESPERA_TARDIA_MINI_MS - Date.now();
      if (falta > 0) {
        setTimeout(() => { revisarEsperasMini(chat); if (mini.chat === chat) pintarMini(); }, falta + 1000);
      } else {
        Object.assign(m, { esperando: false, fallo: true, texto: MINI_SE_PERDIO });
        cambio = true;
      }
    }
    if (cambio) guardarChatMini(chat);
  }

  async function cargarChatsMini() {
    try { mini.chats = await window.MiniDoof.chats.listar(); } catch (e) { mini.chats = []; }
    if (!mini.chat) {
      const guardado = mini.chats.find((c) => c.id === leerGuardado(CLAVE_CHAT_MINI));
      if (guardado) usarChatMini(guardado);
    }
    mini.chats.forEach(revisarEsperasMini);
    if (S.vista === 'mini') pintarMini();
    escucharSiHayEsperasMini();
  }

  // Si quedó algo esperando (la app se cerró del todo), hay que conectarse para que EMQX entregue lo que guardó, aunque no se abra Charlene.
  async function escucharSiHayEsperasMini() {
    if (!hayEsperasMini() || !window.MiniDoof.instalada()) return;
    try {
      if (!window.MiniDoof.abierta()) await window.MiniDoof.abrir();
      await window.MiniDoof.escuchar();
    } catch (e) { /* sin llave o sin red: se reintenta al volver a la app */ }
  }

  function formatoMetaXbox(d) {
    if (!d || (!d.modelo && typeof d.segundos !== 'number')) return '';
    const seg = typeof d.segundos === 'number' ? d.segundos.toFixed(1) + ' s · ' : '';
    const tok = (d.entrada || d.salida) ? `${d.entrada || 0}+${d.salida || 0} tok · ` : '';
    const pas = (d.pasadas && d.pasadas > 1) ? `${d.pasadas} partes · ` : '';
    const tps = (typeof d.segundos === 'number' && d.segundos > 0 && d.salida)
      ? `${(d.salida / d.segundos).toFixed(1)} tok/s · `
      : '';
    return `${d.modelo || 'xllama'} · ${seg}${tok}${pas}${tps}$0.0000`;
  }

  function completarRespuestaMini(respuesta, final) {
    // La Pi le agrega a cada respuesta "💭 Charla libre: puedo inventar cosas...". Javier no la quiere en cada mensaje (6 nov 2026): el saludo ya lo dice una vez.
    const textoLimpio = (final.texto || '').replace(/^\s*💭.*$/gmu, '').trim();
    respuesta.texto = textoLimpio || (final.fallo ? 'La Xbox no respondió.' : '(respuesta vacía)');
    if (final.imagen) respuesta.imagen = final.imagen;   // un dibujo de la Xbox (data URL ya armada en mini_doof.js)
    if (final.imagenIncompleta) respuesta.texto += '\n(El dibujo no llegó completo. Pídemelo otra vez.)';
    const meta = formatoMetaXbox(final);
    if (meta) respuesta.meta = meta;
    respuesta.esperando = false;
    if (final.fallo) respuesta.fallo = true;
    else delete respuesta.fallo;
  }

  // La respuesta a algo pedido antes de que el sistema cerrara la app (o que se dio por perdido): va a su chat aunque no sea el que está en pantalla.
  async function alResponderTardeMini(final) {
    const esSuya = (c) => c.mensajes.find((m) => m.n === final.n && (m.esperando || m.fallo));
    let chat = mini.chat && esSuya(mini.chat) ? mini.chat : null;
    if (!chat) {
      const todos = await window.MiniDoof.chats.listar().catch(() => []);
      chat = todos.find(esSuya);
      if (!chat) return;      // pedido desde otra pantalla, o un botón sin chat
    }
    completarRespuestaMini(esSuya(chat), final);
    guardarChatMini(chat);
    ponerConexionMini('lista');
    if (mini.chat === chat && S.vista === 'mini') pintarMini();
    else avisar('Charlene te respondió', 'Ver', () => abrirChatMini(chat.id));
  }

  function nuevoChatMini() {
    usarChatMini(null);
    mini.confirmando = null;
    cerrarHojas();
    pintarMini();
    $('#mini-entrada').focus();
  }

  async function abrirChatMini(id) {
    const chat = mini.chats.find((c) => c.id === id) || await window.MiniDoof.chats.leer(id).catch(() => null);
    if (!chat) { avisar('Ese chat ya no existe.'); return; }
    cerrarHojas();
    usarChatMini(chat);
    if (S.vista !== 'mini') await irASeccion('mini');
    else pintarMini();
  }

  async function borrarChatMini(id) {
    await window.MiniDoof.chats.borrar(id);
    mini.chats = mini.chats.filter((c) => c.id !== id);
    if (mini.chat && mini.chat.id === id) usarChatMini(null);
    pintarMini();
    pintarChatsMini();
    actualizarBarra();
  }

  function filaChatMini(c) {
    const caja = elemento('div', 'fila-con-borrar');
    const boton = elemento('button', 'fila' + (mini.chat && mini.chat.id === c.id ? ' actual' : ''));
    boton.type = 'button';
    const icono = elemento('span', 'fila-icono');
    icono.innerHTML = ICONOS.chat;
    const texto = elemento('span', 'fila-texto');
    const cantidad = c.mensajes.length;
    texto.append(elemento('b', '', c.titulo || '(sin título)'), elemento('small', '', `${fechaCorta(c.actualizado)} · ${cantidad} ${cantidad === 1 ? 'mensaje' : 'mensajes'}`));
    boton.append(icono, texto);
    boton.addEventListener('click', () => abrirChatMini(c.id));
    const borrar = elemento('button', 'fila-borrar', '✕');
    borrar.type = 'button';
    borrar.setAttribute('aria-label', 'Borrar este chat');
    borrar.addEventListener('click', async () => {
      if (!borrar.classList.contains('confirmar')) {     // dos toques, como en los chats de Doof: no tiene vuelta atrás
        borrar.classList.add('confirmar');
        borrar.textContent = 'Borrar';
        setTimeout(() => { borrar.classList.remove('confirmar'); borrar.textContent = '✕'; }, 3500);
        return;
      }
      try { await borrarChatMini(c.id); } catch (e) { avisar('No pude borrarlo: ' + e.message); }
    });
    caja.append(boton, borrar);
    return caja;
  }

  function pintarChatsMini() {
    const caja = $('#lista-chats-mini');
    caja.textContent = '';
    const lista = mini.chats.filter((c) => c.mensajes.length);
    if (!lista.length) {
      caja.append(elemento('div', 'vacio', 'Todavía no hay chats con Charlene.'));
      return;
    }
    const grupos = new Map();
    for (const c of lista) {
      const g = grupoFecha(c.actualizado);
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(c);
    }
    for (const [nombre, items] of grupos) {
      caja.append(elemento('div', 'grupo', nombre));
      items.forEach((c) => caja.append(filaChatMini(c)));
    }
  }

  async function preguntarAMini(accion, titulo, texto) {
    if (!mini.chat) usarChatMini({ id: idAlAzar(), titulo: titulo.slice(0, 60), creado: new Date().toISOString(), mensajes: [] });
    const chat = mini.chat;
    const respuesta = { rol: 'bot', texto: '', esperando: true, enviado: Date.now() };
    chat.mensajes.push({ rol: 'usuario', texto: titulo }, respuesta);
    if (chat.mensajes.length > MAX_MENSAJES_MINI) chat.mensajes.splice(0, chat.mensajes.length - MAX_MENSAJES_MINI);
    mini.confirmando = null;
    guardarChatMini(chat);
    actualizarBarra();
    pintarMini();
    try {
      // Cada chat con su id: la Pi recuerda la charla por id, así que uno nuevo empieza de cero también allá.
      const final = await window.MiniDoof.pedir(accion, {
        texto,
        chat: chat.id,
        alEnviar: (n) => { respuesta.n = n; mini.enVuelo.add(n); guardarChatMini(chat); },
        alParcial: (m) => { respuesta.texto = m.texto || ''; if (mini.chat === chat) pintarMensajesMini(); },
      });
      completarRespuestaMini(respuesta, final);
      ponerConexionMini('lista');
    } catch (e) {
      Object.assign(respuesta, { texto: MINI_NO_RESPONDE, fallo: true, esperando: false });
      ponerConexionMini('caida');
    }
    mini.enVuelo.delete(respuesta.n);
    guardarChatMini(chat);
    if (mini.chat === chat) pintarMini();
  }

  function nodoMensajeMini(m) {
    if (m.rol === 'usuario') return elemento('div', 'msg usuario', m.texto);
    const d = elemento('div', m.esperando ? 'msg pensando' : 'msg bot');
    const o = ojo('chico');
    if (m.esperando) {
      o.classList.add('pensando');
      const t = elemento('div', 'pensando-texto');
      t.append(elemento('span', '', m.texto || 'Preguntándole a la Raspberry'));
      const puntos = elemento('span', 'puntos');
      puntos.innerHTML = '<i></i><i></i><i></i>';
      t.append(puntos);
      d.append(o, t);
      return d;
    }
    const cuerpo = elemento('div', 'msg-cuerpo' + (m.fallo ? ' fallo' : ''));
    if (m.imagen) {
      const img = elemento('img', 'msg-imagen');
      img.src = m.imagen;
      img.alt = m.texto || 'Dibujo de Charlene';
      const guardar = elemento('a', 'msg-guardar', 'Guardar imagen');
      guardar.href = m.imagen;
      guardar.download = 'charlene.png';
      cuerpo.append(img, guardar);
    }
    if (m.texto) cuerpo.append(renderMarkdown(m.texto));
    if (m.meta) {
      const meta = elemento('div', 'msg-meta-xbox', m.meta);
      cuerpo.append(meta);
    }
    d.append(o, cuerpo);
    return d;
  }

  function pintarMensajesMini() {
    const caja = $('#mini-mensajes');
    caja.textContent = '';
    if (window.MiniDoof.instalada()) caja.append(nodoMensajeMini({ rol: 'bot', texto: SALUDO_MINI }));
    else if (!pcCaida()) caja.append(nodoMensajeMini({ rol: 'bot', texto: 'Soy Charlene. La PC está en línea: puedes probar Xbox (xllama) directo con algoritmos o PDFs, o instalar la llave de la Raspberry para cuando la PC esté apagada.' }));
    else caja.append(nodoMensajeMini({ rol: 'bot', texto: 'Soy Charlene y vivo en la Raspberry, pero este teléfono todavía no tiene mi llave. Se instala con la PC encendida.' }));
    const mensajes = mini.chat ? mini.chat.mensajes : [];
    mensajes.forEach((m) => caja.append(nodoMensajeMini(m)));
    const ultimo = mensajes[mensajes.length - 1];
    const nodo = caja.lastElementChild;
    if (ultimo && ultimo.rol === 'bot' && !ultimo.esperando && nodo) {
      // Quedar al inicio de la última respuesta (si es corta, el tope la deja abajo junto a la pregunta).
      caja.scrollTop = Math.max(0, nodo.getBoundingClientRect().top - caja.getBoundingClientRect().top + caja.scrollTop - 14);
    } else {
      caja.scrollTop = caja.scrollHeight;
    }
  }

  function idsDelGrupoMini(nombre) {
    const conocidos = GRUPOS_MINI.flatMap(([, ids]) => ids);
    const [ultimo] = GRUPOS_MINI[GRUPOS_MINI.length - 1];
    return (mini.menu || []).filter(({ id }) => {
      const grupo = GRUPOS_MINI.find(([, ids]) => ids.includes(id));
      return grupo ? grupo[0] === nombre : nombre === ultimo && !conocidos.includes(id);
    });
  }

  function botonAccionMini(boton) {
    const destacado = boton.id === 'encender' && pcCaida();
    const b = elemento('button', 'mini-accion' + (destacado ? ' destacada' : ''), boton.titulo);
    b.type = 'button';
    b.disabled = miniOcupado();
    b.addEventListener('click', () => {
      if (!MINI_CON_CONFIRMACION.has(boton.id)) { preguntarAMini(boton.id, boton.titulo); return; }
      mini.confirmando = boton;
      pintarAccionesMini();
    });
    return b;
  }

  function pintarAccionesMini() {
    const caja = $('#mini-acciones');
    const formulario = $('#mini-form');
    const xboxDisponible = xboxMiniDisponible();
    const xboxActivo = modoXboxMiniActivo();
    caja.textContent = '';
    if ($('#mini-modo-barra')) $('#mini-modo-barra').hidden = true;
    if ($('#mini-modelo-barra')) {
      $('#mini-modelo-barra').hidden = !xboxActivo;
      if ($('#mini-modelo')) $('#mini-modelo').value = mini.modeloXbox;
    }
    actualizarUiServicioPc();
    if ($('#mini-adjuntar')) $('#mini-adjuntar').hidden = !xboxDisponible;
    if ($('#mini-pendiente')) {
      $('#mini-pendiente').hidden = !mini.pdf;
      if (mini.pdf) {
        const icono = esImagenMini(mini.pdf) ? '🖼️ ' : '📄 ';
        $('#mini-pendiente-nombre').textContent = icono + mini.pdf.name;
      }
    }
    formulario.hidden = !window.MiniDoof.instalada() && !xboxDisponible;
    $('#mini-entrada').maxLength = xboxActivo ? 8000 : MAX_TEXTO_MINI;
    $('#mini-entrada').placeholder = xboxActivo
      ? (mini.pdf ? (esImagenMini(mini.pdf) ? 'Instrucción para la foto (opcional)…' : 'Instrucción para el PDF (opcional)…') : 'Pide un algoritmo o adjunta PDF/foto…')
      : 'Escríbele a Charlene…';
    actualizarEstadoBotonMini();
    if (xboxActivo) {
      caja.hidden = true;
      return;
    }
    caja.hidden = false;
    if (!window.MiniDoof.instalada()) {
      if (xboxDisponible) caja.append(botonCasa('Instalar la llave de la Raspberry', '', pedirLlaveMini));
      return;
    }
    if (mini.confirmando) {
      const { id, titulo } = mini.confirmando;
      const tarjeta = elemento('div', 'mini-confirmar');
      tarjeta.append(elemento('p', '', `¿${titulo}?`));
      if (id === 'encender') tarjeta.append(elemento('small', '', 'La Raspberry manda la señal, pero no confirma que haya arrancado.'));
      const si = botonCasa(`Sí, ${titulo.charAt(0).toLowerCase()}${titulo.slice(1)}`, 'principal', () => preguntarAMini(id, titulo));
      const no = botonCasa('No', '', () => { mini.confirmando = null; pintarAccionesMini(); });
      tarjeta.append(si, no);
      caja.append(tarjeta);
      return;
    }
    if (!mini.menu) {
      if (mini.conexion === 'caida') caja.append(botonCasa('Reintentar', '', cargarMenuMini));
      return;
    }
    const grupos = GRUPOS_MINI.map(([nombre]) => nombre).filter((nombre) => idsDelGrupoMini(nombre).length);
    if (!grupos.includes(mini.grupo)) mini.grupo = grupos[0];
    const pestanas = elemento('div', 'mini-pestanas');
    pestanas.setAttribute('role', 'tablist');
    for (const nombre of grupos) {
      const p = elemento('button', 'mini-pestana', nombre);
      p.type = 'button';
      p.setAttribute('role', 'tab');
      p.setAttribute('aria-selected', String(nombre === mini.grupo));
      p.addEventListener('click', () => { mini.grupo = nombre; pintarAccionesMini(); });
      pestanas.append(p);
    }
    const acciones = elemento('div', 'mini-grupo');
    acciones.setAttribute('role', 'tabpanel');
    const delGrupo = idsDelGrupoMini(mini.grupo);
    // Con la PC caída, encender es a lo que se viene: va primero.
    delGrupo.sort((a, b) => (pcCaida() ? (b.id === 'encender') - (a.id === 'encender') : 0));
    delGrupo.forEach((boton) => acciones.append(botonAccionMini(boton)));
    caja.append(pestanas, acciones);
  }

  function pintarMini() {
    pintarAccionesMini();
    pintarMensajesMini();
  }

  async function extraerTextoPdfMini(archivo, maxChars = 11000) {
    const lib = await cargarPdfJs();
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const doc = await lib.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true }).promise;
    const partes = [];
    let total = 0;
    try {
      for (let i = 1; i <= doc.numPages && total < maxChars; i++) {
        const pag = await doc.getPage(i);
        const contenido = await pag.getTextContent();
        const linea = contenido.items.map((x) => x.str || '').join(' ').replace(/\s+/g, ' ').trim();
        if (linea) {
          partes.push(linea);
          total += linea.length + 2;
        }
      }
    } finally {
      await doc.destroy().catch(() => {});
    }
    let texto = partes.join('\n\n').replace(/  +/g, ' ').trim();   // normaliza doble espacio de PDFs de Word
    if (!texto) throw new Error('No pude extraer texto legible de ese PDF. Si es un scan o imagen, no puedo leerlo.');
    if (texto.length > maxChars) {
      texto = texto.slice(0, maxChars) + `\n[Nota: documento recortado a los primeros ${maxChars} caracteres]`;
    }
    return texto;
  }

  function esImagenMini(archivo) {
    if (!archivo) return false;
    return (archivo.type || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(archivo.name || '');
  }

  async function transcribirImagenMini(archivo) {
    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name || 'foto.jpg');
    let d;
    try {
      d = await api('/charlene/leer-imagen', { method: 'POST', body: datos }, 90000);
    } catch (e) {
      throw new Error(e?.message || 'Para leer fotos necesito la PC encendida (texto y PDF siguen funcionando sin PC).');
    }
    const texto = (d?.transcripcion || '').trim();
    if (!texto) throw new Error('No pude transcribir contenido legible de esa foto.');
    return texto;
  }

  async function preguntarAXboxMini(texto, archivo) {
    const esFoto = esImagenMini(archivo);
    const icono = esFoto ? '🖼️' : '📄';
    const titulo = archivo ? (texto ? `${icono} ${archivo.name}\n${texto}` : `${icono} ${archivo.name}`) : texto;
    if (!mini.chat) usarChatMini({ id: idAlAzar(), titulo: titulo.slice(0, 60), creado: new Date().toISOString(), mensajes: [] });
    const chat = mini.chat;
    const porPi = window.MiniDoof.instalada();
    const respuesta = { rol: 'bot', texto: porPi ? 'Conectando con la Raspberry' : 'Preguntándole a la Xbox (xllama)', esperando: true, enviado: Date.now() };
    chat.mensajes.push({ rol: 'usuario', texto: titulo }, respuesta);
    if (chat.mensajes.length > MAX_MENSAJES_MINI) chat.mensajes.splice(0, chat.mensajes.length - MAX_MENSAJES_MINI);
    mini.confirmando = null;
    guardarChatMini(chat);
    actualizarBarra();
    pintarMini();
    let esperandoPi = false;
    try {
      if (porPi) {
        let promptFinal = texto;
        if (archivo) {
          if (esFoto) {
            respuesta.texto = 'Leyendo la foto con Doof (PC)…';
            if (mini.chat === chat) pintarMensajesMini();
            const textoFoto = await transcribirImagenMini(archivo);
            const pedido = (texto || 'Resuelve directamente el ejercicio transcrito de la imagen de forma clara, completa y funcional:').trim();
            promptFinal = `${pedido}\n\n--- TRANSCRIPCIÓN DE IMAGEN (${archivo.name}) ---\n${textoFoto}`;
          } else {
            respuesta.texto = 'Leyendo el PDF en el teléfono';
            if (mini.chat === chat) pintarMensajesMini();
            const textoPdf = await extraerTextoPdfMini(archivo);
            const pedido = (texto || 'Resuelve directamente este documento con la solución completa en código funcional (sin repetir el enunciado ni dar rodeos):').trim();
            promptFinal = `${pedido}\n\n--- CONTENIDO DEL PDF (${archivo.name}) ---\n${textoPdf}`;
          }
          respuesta.texto = 'Enviando a Charlene (Xbox)…';
          if (mini.chat === chat) pintarMensajesMini();
        }
        esperandoPi = true;
        if (!window.MiniDoof.abierta()) await window.MiniDoof.abrir();
        const final = await window.MiniDoof.pedir('xllama', {
          texto: promptFinal,
          chat: chat.id,
          modelo: mini.modeloXbox,
          alEnviar: (n) => { respuesta.n = n; mini.enVuelo.add(n); guardarChatMini(chat); },
          alParcial: (m) => { respuesta.texto = m.texto || ''; if (mini.chat === chat) pintarMensajesMini(); },
        });
        completarRespuestaMini(respuesta, final);
        ponerConexionMini('lista');
      } else {
        let d;
        if (archivo) {
          const datos = new FormData();
          datos.append('archivo', archivo, archivo.name);
          if (texto) datos.append('prompt', texto);
          if (mini.modeloXbox) datos.append('modelo', mini.modeloXbox);
          d = await api('/xllama', { method: 'POST', body: datos }, 900000);
        } else {
          d = await api('/xllama', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: texto, modelo: mini.modeloXbox }) }, 900000);
        }
        completarRespuestaMini(respuesta, d);
      }
    } catch (e) {
      Object.assign(respuesta, { texto: e.message || 'xllama no respondió.', fallo: true, esperando: false });
      if (esperandoPi) ponerConexionMini('caida');
    }
    mini.enVuelo.delete(respuesta.n);
    guardarChatMini(chat);
    if (mini.chat === chat) pintarMini();
  }

  function enviarAMini(e) {
    e.preventDefault();
    const campo = $('#mini-entrada');
    const texto = campo.value.trim();
    const archivo = mini.pdf;
    if ((!texto && !archivo) || miniOcupado()) return;
    campo.value = '';
    if (modoXboxMiniActivo()) {
      mini.pdf = null;
      preguntarAXboxMini(texto, archivo);
      return;
    }
    preguntarAMini('charla', texto, texto);
  }

  
  // ---------------------------------------------------------------- agente P
  const P = {
    convId: null,
    conversaciones: [],
    mensajes: [],
    objetivo: '',
    plataforma: 'tiktok',
    cargando: false,
  };

  function nodoMensajeP(m) {
    const esYo = (m.emisor === 'yo' || m.emisor === 'usuario' || m.rol === 'usuario' || m.rol === 'yo');
    const d = elemento('div', 'mensaje ' + (esYo ? 'yo' : 'doof'));
    const o = elemento('div', 'msg-origen');
    if (esYo) {
      o.textContent = 'Tú';
    } else {
      const img = elemento('img', 'p-msg-avatar');
      img.src = 'static/iconos/agente_p.png';
      img.alt = '';
      o.append(img, document.createTextNode('Agente P'));
    }

    const cuerpo = elemento('div', 'msg-cuerpo' + (m.fallo ? ' fallo' : ''));
    const lineas = (m.texto || '').split('\n');
    lineas.forEach((lin, idx) => {
      if (idx > 0) cuerpo.append(document.createElement('br'));
      cuerpo.append(document.createTextNode(lin));
    });

    if (m.esperando) {
      const sp = elemento('span', 'p-esperando', ' ⏳');
      cuerpo.append(sp);
    }

    d.append(o, cuerpo);

    if (m.adjunto) {
      const tarjeta = elemento('div', 'tarjeta-pdf-p');
      const cab = elemento('div', 'tarjeta-pdf-cab');
      cab.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';

      const meta = elemento('div', 'tarjeta-pdf-meta');
      meta.append(
        elemento('div', 'tarjeta-pdf-tit', m.adjunto.nombre || 'Expediente OSINT'),
        elemento('div', 'tarjeta-pdf-sub', 'Objetivo: ' + (m.adjunto.objetivo || 'Perfil'))
      );
      cab.append(meta);
      tarjeta.append(cab);

      const acciones = elemento('div', 'tarjeta-pdf-acciones');
      const enlacePdf = m.adjunto.pdf_url || m.adjunto.url;
      if (enlacePdf) {
        const verAqui = elemento('button', 'btn-pdf-ver-aqui', '📄 Ver aquí');
        verAqui.type = 'button';
        verAqui.addEventListener('click', () => verPdf({ url: (S.base || '') + enlacePdf, titulo: m.adjunto.nombre || 'Expediente OSINT', nombre: m.adjunto.nombre || 'expediente.pdf' }));
        acciones.append(verAqui);
        const aPdf = elemento('a', 'btn-pdf-descarga', '⬇️ Descargar PDF');
        aPdf.href = (S.base || '') + enlacePdf;
        aPdf.target = '_blank';
        aPdf.download = m.adjunto.nombre || 'expediente.pdf';
        acciones.append(aPdf);
      }
      if (m.adjunto.expediente_url) {
        const aWeb = elemento('a', 'btn-pdf-ver', '🌐 Ver en navegador');
        aWeb.href = (S.base || '') + m.adjunto.expediente_url;
        aWeb.target = '_blank';
        acciones.append(aWeb);
      }
      tarjeta.append(acciones);
      d.append(tarjeta);
    }

    return d;
  }

  function pintarMensajesP() {
    const caja = $('#p-mensajes');
    if (!caja) return;
    caja.textContent = '';

    if (!P.mensajes.length) {
      const saludo = {
        emisor: 'agente_p',
        texto: 'Agente P listo. ¿A quién investigo?',
      };
      caja.append(nodoMensajeP(saludo));
    } else {
      P.mensajes.forEach(m => caja.append(nodoMensajeP(m)));
    }

    const objElem = $('#p-objetivo-actual');
    const estElem = $('#p-estado-objetivo');
    if (objElem) objElem.textContent = P.objetivo ? ('@' + P.objetivo) : 'Agente P';
    if (estElem) estElem.textContent = P.objetivo ? `Objetivo activo (${P.plataforma})` : 'Sin objetivo fijado';

    caja.scrollTop = caja.scrollHeight;
  }

  function pintarHistorialP() {
    const lista = $('#p-lista-historial');
    if (!lista) return;
    lista.textContent = '';

    if (!P.conversaciones.length) {
      lista.append(elemento('p', 'vacio', 'No hay investigaciones previas.'));
      return;
    }

    P.conversaciones.forEach(c => {
      const item = elemento('div', 'item-historial-p' + (c.id === P.convId ? ' activo' : ''));
      const tit = elemento('strong', '', c.objetivo ? `@${c.objetivo}` : (c.titulo || 'Investigación'));
      const sub = elemento('small', '', `${(c.mensajes || []).length} mensajes · ${c.plataforma || 'tiktok'}`);
      item.append(tit, elemento('br'), sub);
      item.addEventListener('click', () => cargarDetalleP(c.id));
      lista.append(item);
    });
  }

  async function cargarConversacionesP() {
    try {
      const res = await api('/agente-p/conversaciones');
      P.conversaciones = res.conversaciones || [];
      pintarHistorialP();

      if (!P.convId && P.conversaciones.length > 0) {
        await cargarDetalleP(P.conversaciones[0].id);
      } else if (!P.convId) {
        await crearNuevaConversacionP();
      }
    } catch (e) {
      avisar('Error al cargar Agente P: ' + e.message);
    }
  }

  async function cargarDetalleP(convId) {
    try {
      const res = await api('/agente-p/conversaciones/' + convId);
      const conv = res.conversacion;
      P.convId = conv.id;
      P.mensajes = conv.mensajes || [];
      P.objetivo = conv.objetivo || '';
      P.plataforma = conv.plataforma || 'tiktok';
      pintarMensajesP();
      pintarHistorialP();
      cerrarHojas();
    } catch (e) {
      avisar('Error al abrir investigación: ' + e.message);
    }
  }

  async function crearNuevaConversacionP() {
    try {
      const res = await api('/agente-p/conversaciones/nueva', { method: 'POST' });
      const conv = res.conversacion;
      P.convId = conv.id;
      P.mensajes = [];
      P.objetivo = '';
      P.plataforma = 'tiktok';
      P.conversaciones.unshift(conv);
      pintarMensajesP();
      pintarHistorialP();
      cerrarHojas();
    } catch (e) {
      avisar('Error al crear investigación: ' + e.message);
    }
  }

  async function enviarMensajeP(e) {
    if (e) e.preventDefault();
    const campo = $('#p-entrada');
    const texto = campo.value.trim();
    if (!texto || P.cargando) return;

    campo.value = '';
    const btnEnviar = $('#p-enviar');
    if (btnEnviar) btnEnviar.disabled = true;

    // Agregar mensaje del usuario a la vista
    P.mensajes.push({ emisor: 'yo', texto });
    const msgEsperando = { emisor: 'agente_p', texto: 'Investigando perfil...', esperando: true };
    P.mensajes.push(msgEsperando);
    P.cargando = true;
    pintarMensajesP();

    try {
      const res = await api('/agente-p/mensaje', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conv_id: P.convId, texto }),
      }, 180000);

      // Quitar placeholder de espera
      const idxEsp = P.mensajes.indexOf(msgEsperando);
      if (idxEsp !== -1) P.mensajes.splice(idxEsp, 1);

      if (res.objetivo) P.objetivo = res.objetivo;
      if (res.plataforma) P.plataforma = res.plataforma;

      if (res.objetivo !== undefined) P.objetivo = res.objetivo;
      if (res.plataforma !== undefined) P.plataforma = res.plataforma;

      if (res.mensaje) {
        P.mensajes.push(res.mensaje);
      } else if (res.texto) {
        P.mensajes.push({ emisor: 'agente_p', texto: res.texto, adjunto: res.adjunto });
      }

      try {
        const histRes = await api('/agente-p/conversaciones');
        P.conversaciones = histRes.conversaciones || [];
        pintarHistorialP();
      } catch (eH) {}
    } catch (err) {
      const idxEsp = P.mensajes.indexOf(msgEsperando);
      if (idxEsp !== -1) P.mensajes.splice(idxEsp, 1);
      const esSinRed = err.sinRed || err.message?.includes('sin conexión');
      P.mensajes.push({
        emisor: 'agente_p',
        texto: esSinRed
          ? 'No hay conexión con la PC ahora mismo. Asegúrate de estar en la misma red WiFi y de que el bot esté corriendo.'
          : ('Error: ' + (err.message || 'operación fallida')),
        fallo: true,
      });
    } finally {
      P.cargando = false;
      if (btnEnviar) btnEnviar.disabled = !$('#p-entrada').value.trim();
      pintarMensajesP();
    }
  }

  async function abrirAgenteP() {
    pintarMensajesP();
    await cargarConversacionesP();
  }

  function iniciarAgenteP() {
    const form = $('#p-form');
    if (form) form.addEventListener('submit', enviarMensajeP);

    const entrada = $('#p-entrada');
    if (entrada) {
      entrada.addEventListener('input', () => {
        const btn = $('#p-enviar');
        if (btn) btn.disabled = P.cargando || !entrada.value.trim();
      });
    }

    const btnNuevaCab = $('#p-btn-nueva-cab');
    if (btnNuevaCab) btnNuevaCab.addEventListener('click', crearNuevaConversacionP);

    const btnNuevaHoja = $('#p-btn-nueva-hoja');
    if (btnNuevaHoja) btnNuevaHoja.addEventListener('click', crearNuevaConversacionP);

    const btnHistorialCab = $('#p-btn-historial-cab');
    if (btnHistorialCab) btnHistorialCab.addEventListener('click', () => abrirHoja('hoja-historial-p'));
  }


  function iniciarMini() {
    $('#mini-form').addEventListener('submit', enviarAMini);
    $('#mini-entrada').addEventListener('input', actualizarEstadoBotonMini);
    $('#mini-entrada').maxLength = modoXboxMiniActivo() ? 8000 : MAX_TEXTO_MINI;
    const fijarModoMini = (modo) => {
      mini.modo = modo;
      if (modo === 'pi') mini.pdf = null;
      guardar(CLAVE_MODO_MINI, modo);
      pintarAccionesMini();
      actualizarEstado();
    };
    $('#btn-modo-mini')?.addEventListener('click', () => fijarModoMini(modoXboxMiniActivo() ? 'pi' : 'xbox'));
    $('#mini-modo-pi')?.addEventListener('click', () => fijarModoMini('pi'));
    $('#mini-modo-xbox')?.addEventListener('click', () => fijarModoMini('xbox'));
    $('#mini-adjuntar')?.addEventListener('click', () => $('#mini-archivo')?.click());
    $('#mini-archivo')?.addEventListener('change', (e) => {
      const archivo = e.target.files?.[0];
      e.target.value = '';
      if (!archivo) return;
      if (!/\.pdf$/i.test(archivo.name) && !esImagenMini(archivo)) {
        avisar('Solo se aceptan archivos PDF o fotos aquí.');
        return;
      }
      if (archivo.size > MAX_BYTES) { avisar('Ese archivo pasa de 25 MB.'); return; }
      mini.pdf = archivo;
      mini.modo = 'xbox';
      guardar(CLAVE_MODO_MINI, 'xbox');
      pintarAccionesMini();
      actualizarEstado();
    });
    $('#mini-pendiente-quitar')?.addEventListener('click', () => {
      mini.pdf = null;
      pintarAccionesMini();
    });
    $('#mini-modelo')?.addEventListener('change', (e) => {
      const elegido = e.target.value;
      mini.modeloXbox = MODELOS_XBOX_VALIDOS.has(elegido) ? elegido : MODELO_XBOX_DEFECTO;
      guardar(CLAVE_MODELO_XBOX, mini.modeloXbox);
    });
    $('#mini-pc-switch')?.addEventListener('click', alternarServicioPcMini);
    $('#banda-mini').addEventListener('click', () => irASeccion('mini'));
    $('#btn-chats-mini').addEventListener('click', () => abrirHoja('hoja-historial-mini'));
    $('#btn-nuevo-mini').addEventListener('click', nuevoChatMini);
    window.MiniDoof.alResponderTarde(alResponderTardeMini);
    cargarChatsMini();
  }

  // Al salir de la app se desconecta limpio y lo pedido sigue pendiente: Android congela la página a los segundos, y antes la respuesta que llegaba
  // en ese rato se perdía (14 nov 2026). EMQX guarda lo que la Pi mande y lo entrega al volver. De paso, ningún WebSocket gasta batería en segundo plano.
  function alCambiarVisibilidadMini() {
    if (document.hidden) {
      window.MiniDoof.dormir();
      if (mini.conexion === 'lista') mini.conexion = '';
      return;
    }
    if (window.MiniDoof.abierta()) {
      window.MiniDoof.despertar().then(escucharSiHayEsperasMini);
      if (S.vista === 'mini' && mini.conexion === '') ponerConexionMini(miniOcupado() ? 'buscando' : 'lista');
    } else if (S.vista === 'mini') {
      mini.menuAlDia = false;
      abrirMini();
    } else {
      escucharSiHayEsperasMini();
    }
  }

  // ---------------------------------------------------------------- inicio
  function pintarFecha() {
    $('#fecha').textContent = capitalizar(fechaLarga());
    $('#saludo').textContent = `${saludo()}, ${NOMBRE}`;
  }

  // ---- lo último que se vio, guardado para pintar el inicio al instante (siempre rotulado con su antigüedad)
  function leerCache() {
    try { return JSON.parse(localStorage.getItem(CLAVE_CACHE)) || null; } catch (e) { return null; }
  }

  let relojCache = null;
  function guardarCache() {
    clearTimeout(relojCache);
    relojCache = setTimeout(() => {
      const ahora = Date.now();
      if (!S.token) return;
      const luz = resumenLuz(S.luz);
      try {
        const foto = {
          t: ahora,
          conversaciones: (S.conversaciones || []).filter((c) => c.cantidad > 0).slice(0, 20),
          continuar: adelantoContinuar(),
          pc: S.pc ? { encendida_hace: S.pc.encendida_hace, t: (S.pcLeida || new Date()).getTime() } : S.cache?.pc || null,
          luz: luz ? { titulo: luz.titulo, soc: luz.soc, t: (S.luzLeida || new Date()).getTime() } : S.cache?.luz || null,
          agentes: A.lista ? { trabajando: A.lista.trabajando, total: A.lista.sesiones.length, t: (A.leida || new Date()).getTime() } : S.cache?.agentes || null,
        };
        S.cache = foto;
        localStorage.setItem(CLAVE_CACHE, JSON.stringify(foto));
      } catch (e) { /* sin caché: el inicio sale como antes */ }
    }, 1000);
  }

  function adelantoContinuar() {
    if (!S.mensajes.length || S.soloLectura) return '';
    const ultimo = [...S.mensajes].reverse().find((m) => m.texto || m.adjunto);
    return ultimo ? (ultimo.texto || ('📎 ' + (ultimo.adjunto?.nombre || 'archivo'))).slice(0, 140) : '';
  }

  function haceTexto(t) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'hace un momento';
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
    return `hace ${Math.floor(s / 86400)} d`;
  }

  // Lo mismo que decide encabezadoLuz, en resumen para la tarjeta. Python ya resolvió el estado: aquí solo se nombra.
  function resumenLuz(d) {
    if (!d) return null;
    const soc = d.bateria?.soc_pct ?? null;
    if (d.estado === 'sin_respuesta' || d.estado === 'bms_desconectado' || d.falta_clave) return { clase: '', titulo: 'No sé si hay luz', soc, detalle: d.ultimo ? `Último dato ${d.ultimo.hace}` : 'La Raspberry no responde' };
    if (d.estado === 'sin_luz') return { clase: 'mal', titulo: 'Sin luz', soc, detalle: d.corte_actual ? `Lleva ${d.corte_actual.dura}` : 'Las baterías sostienen la casa' };
    const sentido = { cargando: 'cargando', descargando: 'descargando', reposo: 'en reposo' }[d.bateria?.sentido];
    return { clase: 'bien', titulo: 'Hay luz', soc, detalle: soc === null ? 'Batería sin dato' : `Batería ${soc} %${sentido ? ' · ' + sentido : ''}` };
  }

  function ponerMosaico(id, { clase = '', valor, detalle = '', medidor = null }) {
    const m = $('#' + id);
    m.className = 'mosaico' + (clase ? ' ' + clase : '');
    m.querySelector('.mosaico-valor').textContent = valor;
    m.querySelector('.mosaico-detalle').textContent = detalle;
    const barra = m.querySelector('.mosaico-medidor');
    if (barra) {
      barra.hidden = medidor === null;
      if (medidor !== null) {
        barra.className = 'mosaico-medidor' + (medidor <= 15 ? ' bajo' : medidor <= 35 ? ' medio' : '');
        barra.firstElementChild.style.width = Math.min(100, Math.max(0, medidor)) + '%';
      }
    }
  }

  function pintarEstadoCasa() {
    if (!$('#mosaico-pc')) return;
    const c = S.cache || {};
    const ahora = Date.now();
    const conectando = S.conectado !== true && S.conectado !== false;

    // PC
    const pcFresca = S.pc && S.pcLeida && ahora - S.pcLeida < PC_FRESCA_MS && S.conectado === true;
    if (S.conectado === false) ponerMosaico('mosaico-pc', { clase: 'mal', valor: 'Sin conexión', detalle: c.pc ? `Última lectura ${haceTexto(c.pc.t)}` : 'Reintentando…' });
    else if (pcFresca) ponerMosaico('mosaico-pc', { clase: 'bien', valor: 'Encendida', detalle: `CPU ${S.pc.cpu} % · RAM ${S.pc.ram} %` });
    else if (S.pcFalla && S.conectado === true) ponerMosaico('mosaico-pc', { clase: 'mal', valor: 'No responde', detalle: 'Toca para ver' });
    else if (conectando && c.pc) ponerMosaico('mosaico-pc', { clase: 'espera viejo', valor: 'Conectando…', detalle: `Última lectura ${haceTexto(c.pc.t)}` });
    else ponerMosaico('mosaico-pc', { clase: 'espera', valor: 'Conectando…', detalle: '' });

    // Luz: una lectura vieja nunca se presenta como "hay luz" (la Raspberry se reinicia con cada corte).
    const luzViva = S.luz && S.luzLeida && ahora - S.luzLeida < LUZ_FRESCA_MS ? resumenLuz(S.luz) : null;
    if (luzViva) ponerMosaico('mosaico-luz', { clase: luzViva.clase, valor: luzViva.titulo, detalle: luzViva.detalle, medidor: luzViva.clase === 'bien' || luzViva.clase === 'mal' ? luzViva.soc : null });
    else if (S.luzFalla) ponerMosaico('mosaico-luz', { valor: 'No sé si hay luz', detalle: 'No llegó la lectura' });
    else {
      const vieja = S.luz && S.luzLeida ? { titulo: resumenLuz(S.luz).titulo, soc: resumenLuz(S.luz).soc, t: S.luzLeida.getTime() } : c.luz;
      if (vieja) ponerMosaico('mosaico-luz', { clase: 'viejo', valor: 'Última lectura', detalle: `${vieja.soc === null || vieja.soc === undefined ? vieja.titulo : vieja.soc + ' %'} · ${haceTexto(vieja.t)}` });
      else ponerMosaico('mosaico-luz', { clase: S.conectado === true ? 'espera' : '', valor: S.conectado === true ? 'Mirando…' : 'Sin dato', detalle: '' });
    }

    // Agentes
    const fila = $('#mosaico-agentes');
    const texto = fila.querySelector('small');
    const lista = A.lista || null;
    let clase = '';
    if (lista) {
      const n = lista.trabajando;
      clase = n ? 'trabajando' : lista.sesiones.length ? 'bien' : '';
      texto.textContent = !lista.sesiones.length ? 'Ningún agente abierto' : n ? `${n} trabajando · ${lista.sesiones.length - n} libres` : 'Todos libres';
    } else if (A.falla) texto.textContent = 'No llego a los agentes';
    else if (c.agentes) { clase = ''; texto.textContent = `${c.agentes.trabajando ? c.agentes.trabajando + ' trabajando' : 'Todos libres'} · ${haceTexto(c.agentes.t)}`; }
    else texto.textContent = S.conectado === true ? 'Preguntándole a la PC…' : 'Sin dato';
    fila.className = 'fila-agentes' + (clase ? ' ' + clase : '');
  }

  function pintarMenuConexion() {
    const el = $('#menu-conexion');
    if (!el) return;
    // El tiempo que tardó en conectar queda a la vista a propósito: es lo que hay que comparar al medir, no adivinar.
    const tiempo = T.enlinea > T.inicio && T.inicio ? ` · conectó en ${((T.enlinea - T.inicio) / 1000).toFixed(1).replace('.', ',')} s` : '';
    el.textContent = S.conectado === true ? `PC en línea${tiempo}` : S.conectado === false ? 'PC sin conexión' : 'Conectando con la PC…';
    const lateral = $('#lateral-conexion');
    if (lateral) {
      lateral.className = 'lateral-conexion ' + (S.conectado === true ? 'conectado' : S.conectado === false ? 'sin-conexion' : 'conectando');
      lateral.querySelector('span').textContent = S.conectado === true ? 'PC en línea' : S.conectado === false ? 'PC sin conexión' : 'Conectando…';
    }
  }

  // Las tarjetas del inicio se renuevan solas mientras se mira. Luz no se pide cada vez: consulta a la Raspberry y puede tardar hasta 30 s.
  let turnoInicio = 0;
  async function cargarEstadoInicio() {
    const turno = ++turnoInicio;
    if ((S.vista !== 'inicio' && !panelCasaVisible()) || document.hidden || S.conectado !== true) return;
    const tareas = [cargarPc(), cargarAgentes(), cargarNoticias()];     // las Novedades solo para la insignia del menú
    if (!S.luzLeida || Date.now() - S.luzLeida > LUZ_FRESCA_MS) tareas.push(cargarLuz());
    await Promise.allSettled(tareas);
    if (turno !== turnoInicio || (S.vista !== 'inicio' && !panelCasaVisible())) return;
    await pausa(REFRESCO_INICIO_MS);
    if (turno === turnoInicio) cargarEstadoInicio();
  }

  function pintarInicio() {
    pintarFecha();
    pintarEstadoCasa();

    // "Sigue donde ibas": la sesión activa, si tiene algo; mientras la PC no contesta, lo último que se vio.
    const continuar = $('#continuar');
    const adelanto = adelantoContinuar() || (!S.cargado && S.cache?.continuar) || '';
    continuar.hidden = !adelanto;
    $('#continuar-adelanto').textContent = adelanto;

    const recientes = S.conversaciones.filter(c => c.cantidad > 0).slice(0, 5);
    const caja = $('#recientes');
    caja.textContent = '';
    if (!recientes.length) {
      const vacio = document.createElement('div');
      vacio.className = 'vacio';
      vacio.textContent = 'Todavía no hay conversaciones. Pregúntale algo y aparece aquí.';
      caja.appendChild(vacio);
      return;
    }
    for (const c of recientes) {
      const fila = filaConversacion(c, false);
      if (c.id === S.sesion && !S.soloLectura) {
        fila.classList.add('actual');         // la que sigue abierta: en el teléfono reemplaza al botón «Sigue donde ibas»
        const seguir = document.createElement('em');
        seguir.className = 'fila-seguir';
        seguir.textContent = 'Seguir';
        fila.insertBefore(seguir, fila.lastChild);
      }
      caja.appendChild(fila);
    }
  }

  // El HUD le pone a cada chat un título corto con la IA después de la primera respuesta. Mientras no lo tiene (o si falló), se muestra
  // el primer mensaje, con mayúscula y cortado en una palabra entera en vez de a mitad de palabra.
  function tituloConversacion(c) {
    if (c.titulo) return c.titulo;
    let t = (c.adelanto || '').replace(/\s+/g, ' ').trim();
    if (!t) return '(sin mensajes)';
    if (t.length > 60) t = t.slice(0, 60).replace(/\s+\S*$/, '').replace(/[\s,.;:]+$/, '') + '…';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function filaConversacion(c, enHistorial) {
    const boton = document.createElement('button');
    boton.className = 'fila' + (enHistorial && c.id === S.sesion && !S.soloLectura ? ' actual' : '');
    boton.dataset.origen = c.origen || '';
    const icono = document.createElement('span');
    icono.className = 'fila-icono';
    icono.innerHTML = c.origen === 'app' ? ICONOS.chat : ICONOS.campana;     // los de Telegram y avisos se distinguen sin leer la línea de abajo
    const texto = document.createElement('span');
    texto.className = 'fila-texto';
    const titulo = document.createElement('b');
    titulo.textContent = tituloConversacion(c);
    const meta = document.createElement('small');
    meta.textContent = fechaCorta(c.inicio) + ' · ' + c.cantidad + (c.cantidad === 1 ? ' mensaje' : ' mensajes') + (c.origen === 'app' ? '' : ' · Telegram y avisos');
    texto.append(titulo, meta);
    const flecha = document.createElement('span');
    flecha.className = 'flecha';
    flecha.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>';
    boton.append(icono, texto, flecha);
    boton.addEventListener('click', () => {
      cerrarHojas();
      if (c.id === S.sesion && !S.soloLectura) irAChat();
      else verConversacion(c.id);
    });
    return boton;
  }

  async function cargarConversaciones(pintar = true) {
    try {
      S.conversaciones = await api('/conversaciones');
    } catch (e) {
      if (e.status === 401) return;
      S.conversaciones = [];
    }
    if (pintar) {
      pintarInicio();
      if ($('#hoja-historial').classList.contains('abierta')) pintarHistorial();
      acomodarEscritorio();        // lista de la lateral y título del chat (el HUD le pone nombre después de la primera respuesta)
    }
  }

  // ---------------------------------------------------------------- mensajes
  function normalizarMensaje(m) {
    return {
      rol: m.rol === 'usuario' ? 'usuario' : 'bot',
      texto: limpiarHtml(m.texto || ''),
      adjunto: m.adjunto || null,
      botones: Array.isArray(m.botones) ? m.botones : [],
      ts: m.ts ? (m.ts > 1e12 ? m.ts : m.ts * 1000) : Date.now(),
      pendiente: !!m.pendiente,
      error: !!m.error,
    };
  }

  // Vuelve al chat propio de la app (cada uno tiene su historial para el modelo). Sin chat recordado, o si ya no existe, queda uno nuevo vacío.
  async function cargarSesion() {
    const id = S.sesion || leerGuardado('doof_conv');
    S.sesion = null;
    S.mensajes = [];
    try {
      if (id) {
        const d = await api('/conversaciones/' + encodeURIComponent(id));
        S.sesion = id;
        S.mensajes = (d.mensajes || []).map(normalizarMensaje).slice(-MAX_MENSAJES);
      }
      S.cargado = true;
    } catch (e) {
      if (e.status === 401) throw e;
      if (e.status === 404) guardar('doof_conv', '');
      S.cargado = true;   // HUD caído: la app igual abre, en modo sin conexión
    }
  }

  function adoptarConversacion(id) {
    if (!id || id === S.sesion) return;
    S.sesion = id;
    guardar('doof_conv', id);
    actualizarBarra();           // aparece el bote de borrar en cuanto el chat existe
  }

  function recibir(datos) {
    const m = normalizarMensaje(datos);
    // Cada chat de la app tiene su historial: lo etiquetado con otro chat no se pinta aquí, y lo que no trae etiqueta (Telegram, los avisos de los
    // vigías) vive en el historial como "Telegram y avisos", no dentro de este chat. Un chat nuevo adopta el id del primer mensaje que mande.
    if (datos.conv && !S.sesion && S.adoptando) adoptarConversacion(datos.conv);
    if (datos.conv ? datos.conv !== S.sesion : true) {
      if (m.rol === 'bot' && !S.soloLectura) avisar('Doof: ' + (m.texto || 'te mandó un archivo').slice(0, 90), 'Ver', () => abrirHoja('hoja-historial'));
      programarRefrescoConversaciones();
      return;
    }
    if (S.evitarRepetidos && S.mensajes.slice(-5).some((x) => x.rol === m.rol && normalizar(x.texto) === normalizar(m.texto))) return;
    if (S.soloLectura) {
      // Estás leyendo un archivo: lo que llega en vivo es de la conversación activa, no de esta.
      if (m.rol === 'bot') avisar('Hay algo nuevo en tu conversación activa', 'Ver', () => volverActiva(true));
      programarRefrescoConversaciones();
      return;
    }
    if (m.rol === 'usuario') {
      const idx = S.mensajes.findIndex(x => x.pendiente && (
        (m.adjunto && x.adjunto && x.adjunto.nombre === m.adjunto.nombre) ||
        (!m.adjunto && !!m.texto && normalizar(x.texto) === normalizar(m.texto))
      ));
      if (idx >= 0) {
        S.mensajes[idx] = { ...m, pendiente: false, ts: S.mensajes[idx].ts };
      } else {
        S.mensajes.push(m);
      }
    } else {
      S.esperando = false;
      S.herramienta = '';
      S.mensajes.push(m);
      if (S.vista !== 'chat' || document.hidden) {
        avisar('Doof: ' + (m.texto || 'te mandó un archivo').slice(0, 90), 'Ver', () => { irAChat(); });
      }
    }
    if (S.mensajes.length > MAX_MENSAJES) S.mensajes = S.mensajes.slice(-MAX_MENSAJES);
    pintarMensajes();
    programarRefrescoConversaciones();
  }

  let temporizadorConversaciones = null;
  function programarRefrescoConversaciones() {
    clearTimeout(temporizadorConversaciones);
    temporizadorConversaciones = setTimeout(() => cargarConversaciones(), 1600);
  }

  function nodoAdjunto(a) {
    const caja = document.createElement('div');
    caja.className = 'adjunto';
    const url = urlAdjunto(a.url);
    const urlDescarga = urlAdjunto(a.descarga_url);
    const tipo = a.tipo || 'otro';
    const iconoDe = () => {
      const fila = document.createElement('div');
      fila.className = 'adjunto-archivo';
      const ic = document.createElement('span');
      ic.className = 'caja-icono';
      ic.innerHTML = tipo === 'pdf' ? ICONOS.pdf : tipo === 'imagen' ? ICONOS.imagen : ICONOS.archivo;
      const datos = document.createElement('span');
      datos.className = 'datos';
      const nombre = document.createElement('b');
      nombre.textContent = a.nombre || 'archivo';
      const peso = document.createElement('small');
      peso.textContent = pesoLegible(a.peso) + (urlDescarga ? ' · toca para descargar' : '');
      datos.append(nombre, peso);
      fila.append(ic, datos);
      if (urlDescarga) {
        fila.style.cursor = 'pointer';
        fila.addEventListener('click', () => descargarArchivoAdjunto(urlDescarga, a.nombre || 'archivo'));
      }
      return fila;
    };
    if (url) {
      const img = document.createElement('img');
      img.alt = a.nombre || 'adjunto';
      img.addEventListener('error', () => {
        caja.textContent = '';
        caja.appendChild(iconoDe());
      });
      ponerImagen(img, url);
      const nombreEnPc = (a.url || '').startsWith('/mente/adjunto/') ? decodeURIComponent((a.url || '').split('/').pop()) : '';
      if (tipo === 'pdf' && nombreEnPc) {
        // La miniatura es solo la 1ª página: tocarla abre el documento entero en el visor, sin salir de la app.
        caja.classList.add('es-pdf');
        img.addEventListener('click', () => verPdf({ url: S.base + '/api/pdf/' + encodeURIComponent(nombreEnPc), titulo: a.nombre || nombreEnPc, nombre: nombreEnPc }));
      } else {
        img.addEventListener('click', () => verImagen(url));
      }
      caja.appendChild(img);
      const pie = document.createElement('div');
      pie.className = 'pie';
      pie.textContent = (a.nombre || 'archivo') + (a.peso ? ' · ' + pesoLegible(a.peso) : '');
      caja.appendChild(pie);
    } else {
      caja.appendChild(iconoDe());
    }
    return caja;
  }

  function nodoMensaje(m, conBotones) {
    if (m.rol === 'usuario') {
      const d = document.createElement('div');
      d.className = 'msg usuario' + (m.pendiente ? ' pendiente' : '') + (m.error ? ' error' : '');
      if (m.adjunto) d.appendChild(nodoAdjunto(m.adjunto));
      if (m.texto) {
        const t = document.createElement('div');
        t.textContent = m.texto;
        d.appendChild(t);
      }
      return d;
    }

    const d = document.createElement('div');
    d.className = 'msg bot';
    d.appendChild(ojo('chico'));
    const cuerpo = document.createElement('div');
    cuerpo.className = 'msg-cuerpo';
    if (m.adjunto) cuerpo.appendChild(nodoAdjunto(m.adjunto));
    if (m.texto) {
      cuerpo.appendChild(renderMarkdown(m.texto));
    }
    if (conBotones && m.botones.length) {
      const fila = document.createElement('div');
      fila.className = 'botones-msg';
      for (const bt of m.botones) {
        const b = document.createElement('button');
        b.textContent = limpiarHtml(bt.texto);
        b.addEventListener('click', () => {
          const texto = TEXTO_DE_BOTON[bt.datos] || limpiarHtml(bt.texto).replace(/^[^\wáéíóúüñ¿¡]+/i, '').trim();
          enviarTexto(texto);
        });
        fila.appendChild(b);
      }
      cuerpo.appendChild(fila);
    }

    if (conBotones) {
      const acciones = document.createElement('div');
      acciones.className = 'acciones-msg';
      const copiar = document.createElement('button');
      copiar.setAttribute('aria-label', 'Copiar');
      copiar.title = 'Copiar este mensaje';
      copiar.innerHTML = ICONOS.copiar;
      copiar.addEventListener('click', async () => {
        const ok = await copiarTexto(textoDe(m));
        avisar(ok ? 'Copiado' : 'No pude copiar');
      });
      acciones.appendChild(copiar);
      cuerpo.appendChild(acciones);
    }

    d.appendChild(cuerpo);
    return d;
  }

  function textoDe(m) {
    if (m.adjunto && !m.texto) return '📎 ' + (m.adjunto.nombre || 'archivo');
    return m.texto || '';
  }

  function nodoPensando() {
    const d = document.createElement('div');
    d.className = 'msg pensando';
    const o = ojo('chico');
    o.classList.add('pensando');
    d.appendChild(o);
    const t = document.createElement('div');
    t.className = 'pensando-texto';
    t.innerHTML = '<span>Doof piensa</span><span class="puntos"><i></i><i></i><i></i></span><small id="pensando-seg"></small>';
    d.appendChild(t);
    return d;
  }

  let intervaloPensando = null;
  function actualizarPensando() {
    const seg = $('#pensando-seg');
    if (!seg) return;
    const s = Math.max(0, Math.round((Date.now() - S.desde) / 1000));
    let texto = s >= 3 ? s + ' s' : '';
    const tool = TOOL_ES[S.herramienta];
    if (tool) texto = (texto ? texto + ' · ' : '') + tool;
    else if (s >= 45) texto = (texto ? texto + ' · ' : '') + 'sigue en eso';
    seg.textContent = texto ? ' · ' + texto : '';
  }

  // Un chat nuevo no es una pantalla en blanco: el ojo, una pregunta y las mismas sugerencias del Inicio (se copian de #chips, una sola lista).
  function chatVacio() {
    const caja = document.createElement('div');
    caja.className = 'chat-vacio';
    caja.appendChild(ojo('grande'));
    const titulo = document.createElement('h2');
    titulo.textContent = '¿En qué te ayudo?';
    const nota = document.createElement('p');
    nota.textContent = 'Pregunta lo que sea o mándame un archivo.';
    const sugerencias = document.createElement('div');
    sugerencias.className = 'sugerencias';
    for (const b of $$('#chips button[data-texto]')) {
      const copia = document.createElement('button');
      copia.type = 'button';
      copia.dataset.texto = b.dataset.texto;
      copia.textContent = b.textContent;
      sugerencias.appendChild(copia);
    }
    caja.append(titulo, nota, sugerencias);
    return caja;
  }

  function pintarMensajes() {
    const caja = $('#mensajes');
    const abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 90;
    caja.textContent = '';

    if (!S.mensajes.length && !S.esperando && !S.soloLectura) {
      caja.appendChild(chatVacio());
    } else if (!S.mensajes.length && !S.esperando) {
      const d = document.createElement('div');
      d.className = 'msg bot';
      d.appendChild(ojo('chico'));
      const c = document.createElement('div');
      c.className = 'msg-cuerpo';
      c.textContent = 'Esta conversación quedó guardada. Puedes leerla, pero para seguir hablando abre una nueva.';
      d.appendChild(c);
      caja.appendChild(d);
    }

    let ultimoBot = -1;
    S.mensajes.forEach((m, i) => { if (m.rol === 'bot') ultimoBot = i; });
    S.mensajes.forEach((m, i) => {
      caja.appendChild(nodoMensaje(m, i === ultimoBot && !S.soloLectura));
    });

    if (S.esperando && !S.soloLectura) {
      caja.appendChild(nodoPensando());
      actualizarPensando();
      clearInterval(intervaloPensando);
      intervaloPensando = setInterval(actualizarPensando, 1000);
    } else {
      clearInterval(intervaloPensando);
    }

    if (abajo) alFinal(false);
    actualizarBotonAbajo();
  }

  function alFinal(suave) {
    const caja = $('#mensajes');
    caja.scrollTo({ top: caja.scrollHeight, behavior: suave ? 'smooth' : 'auto' });
  }

  function actualizarBotonAbajo() {
    const caja = $('#mensajes');
    const lejos = caja.scrollHeight - caja.scrollTop - caja.clientHeight > 160;
    $('#btn-abajo').hidden = !lejos;
  }

  // ---------------------------------------------------------------- enviar
  async function enviarTexto(texto) {
    texto = (texto || '').trim();
    if (!texto && !S.adjunto) return;

    if (S.soloLectura) await nuevaConversacion(false);

    if (S.adjunto) {
      const archivo = S.adjunto;
      const caption = texto;
      limpiarEntrada();
      quitarAdjunto();          // si no, la barra queda pegada y el próximo envío manda el archivo otra vez
      await subirArchivo(archivo, caption);
      return;
    }

    limpiarEntrada();
    const optimista = normalizarMensaje({ rol: 'usuario', texto, pendiente: true });
    S.mensajes.push(optimista);
    S.esperando = true;
    S.desde = Date.now();
    S.herramienta = '';
    irAChat();
    pintarMensajes();
    alFinal(false);

    S.adoptando = !S.sesion;
    try {
      const r = await api('/mensaje', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(S.sesion ? { texto, conversacion: S.sesion } : { texto }),
      });
      adoptarConversacion(r.conversacion);
      programarRefrescoConversaciones();
    } catch (e) {
      optimista.pendiente = false;
      optimista.error = true;
      S.esperando = false;
      if (e.status === 404) { S.sesion = null; guardar('doof_conv', ''); }      // ese chat ya no existe: el próximo mensaje abre uno nuevo
      pintarMensajes();
      avisar(e.status === 404 ? 'Ese chat ya no existe. Escríbelo de nuevo y abro uno nuevo.' : 'No pude mandarlo: ' + e.message);
    } finally {
      S.adoptando = false;
    }
  }

  async function subirArchivo(archivo, caption) {
    const local = {
      nombre: archivo.name,
      tipo: archivo.type.startsWith('image/') ? 'imagen' : /\.pdf$/i.test(archivo.name) ? 'pdf' : 'otro',
      peso: archivo.size,
      url: archivo.type.startsWith('image/') ? URL.createObjectURL(archivo) : null,
    };
    const optimista = normalizarMensaje({ rol: 'usuario', texto: caption, adjunto: local, pendiente: true });
    S.mensajes.push(optimista);
    S.esperando = true;
    S.desde = Date.now();
    S.herramienta = 'analizar_archivo';
    irAChat();
    pintarMensajes();
    alFinal(false);

    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name);
    datos.append('caption', caption || '');
    if (S.sesion) datos.append('conversacion', S.sesion);
    S.adoptando = !S.sesion;

    try {
      const r = await api('/archivo', { method: 'POST', body: datos }, 180000);
      adoptarConversacion(r.conversacion);
    } catch (e) {
      optimista.pendiente = false;
      optimista.error = true;
      S.esperando = false;
      if (e.status === 404) { S.sesion = null; guardar('doof_conv', ''); }
      pintarMensajes();
      avisar('No pude subir el archivo: ' + e.message);
    } finally {
      S.adoptando = false;
      setTimeout(() => { if (local.url) URL.revokeObjectURL(local.url); }, 60000);
    }
  }

  function limpiarEntrada() {
    const entrada = $('#entrada');
    entrada.value = '';
    ajustarEntrada();
  }

  function ajustarEntrada() {
    const entrada = $('#entrada');
    entrada.style.height = 'auto';
    entrada.style.height = Math.min(entrada.scrollHeight, 132) + 'px';
    $('#btn-enviar').disabled = !entrada.value.trim() && !S.adjunto;
  }

  // ---------------------------------------------------------------- adjuntos
  function prepararAdjunto(archivo) {
    if (!archivo) return;
    if (archivo.size > MAX_BYTES) {
      avisar('Ese archivo pasa de 25 MB');
      return;
    }
    quitarAdjunto();
    S.adjunto = archivo;
    const mini = $('#pendiente-mini');
    mini.textContent = '';
    if (archivo.type.startsWith('image/')) {
      S.adjuntoUrl = URL.createObjectURL(archivo);
      const img = document.createElement('img');
      img.src = S.adjuntoUrl;
      img.alt = archivo.name;
      mini.appendChild(img);
    } else {
      mini.innerHTML = /\.pdf$/i.test(archivo.name) ? ICONOS.pdf : ICONOS.archivo;
    }
    $('#pendiente-nombre').textContent = archivo.name;
    $('#pendiente-peso').textContent = pesoLegible(archivo.size) + ' · escribe algo si quieres';
    $('#pendiente').hidden = false;
    ajustarEntrada();
    cerrarHojas();
    $('#entrada').focus();
  }

  function quitarAdjunto() {
    if (S.adjuntoUrl) URL.revokeObjectURL(S.adjuntoUrl);
    S.adjuntoUrl = null;
    S.adjunto = null;
    $('#pendiente').hidden = true;
    $('#pendiente-mini').textContent = '';
    ajustarEntrada();
  }

  // ---------------------------------------------------------------- visor de PDF
  // pdf.js (Mozilla, Apache 2.0, en static/vendor/pdfjs) se baja la primera vez que se abre un documento y queda en la caché del service worker.
  // El PDF se baja entero por el puente (con el token) y se dibuja página por página en canvas, solo las cercanas a la pantalla: un PDF de 25 MB y
  // 200 páginas no cabe en memoria si se dibuja todo. isEvalSupported:false porque la CSP de la app prohíbe eval.
  const VERSION_PDFJS = '4.10.38';
  const V = { lib: null, doc: null, bytes: null, titulo: '', zoom: 1, paginas: [], observador: null, aspecto: 1.414, entrega: 0, nombre: 'documento.pdf' };
  const ZOOMS = [1, 1.5, 2, 3];

  async function cargarPdfJs() {
    if (V.lib) return V.lib;
    const base = new URL('static/vendor/pdfjs/', document.baseURI);
    const lib = await import(new URL('pdf.min.js?v=' + VERSION_PDFJS, base).href);
    lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js?v=' + VERSION_PDFJS, base).href;
    V.lib = lib;
    return lib;
  }

  function estadoPdf(contenido, error = false) {
    const caja = $('#pdf-estado');
    caja.className = 'visor-pdf-estado' + (error ? ' error' : '');
    caja.textContent = '';
    if (contenido) caja.append(contenido);
  }

  async function bajarPdf(url, alProgreso) {
    const respuesta = await fetch(url, { headers: S.token ? { 'X-Doof-Token': S.token } : {}, referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!respuesta.ok) {
      let motivo = '';
      try { motivo = (await respuesta.json()).error || ''; } catch (e) { /* sin JSON */ }
      throw new Error(motivo || ('error ' + respuesta.status));
    }
    const total = Number(respuesta.headers.get('Content-Length')) || 0;
    if (!respuesta.body || !respuesta.body.getReader) return new Uint8Array(await respuesta.arrayBuffer());
    const lector = respuesta.body.getReader();
    const trozos = [];
    let leido = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      trozos.push(value);
      leido += value.length;
      alProgreso(leido, total);
    }
    const todo = new Uint8Array(leido);
    let pos = 0;
    for (const t of trozos) { todo.set(t, pos); pos += t.length; }
    return todo;
  }

  // `url` es la dirección completa del PDF en el puente; `titulo` y `nombre`, para la barra y para guardar una copia.
  async function verPdf({ url, titulo, nombre }) {
    const entrega = ++V.entrega;            // si se cierra y se abre otro mientras baja, lo viejo se descarta
    limpiarPdf();
    V.titulo = titulo || 'Documento';
    V.nombre = nombre || 'documento.pdf';
    V.zoom = 1;
    $('#pdf-titulo').textContent = V.titulo;
    $('#pdf-pagina').textContent = '';
    $('#visor-pdf').hidden = false;
    if (!H.capas.includes('pdf')) empujarCapa('pdf');
    const barra = document.createElement('i');
    const caja = document.createElement('div');
    caja.className = 'barra';
    caja.append(barra);
    const texto = document.createElement('div');
    texto.textContent = 'Abriendo el documento…';
    estadoPdf(document.createDocumentFragment());
    $('#pdf-estado').append(texto, caja);
    try {
      const [lib, bytes] = await Promise.all([cargarPdfJs(), bajarPdf(url, (leido, total) => {
        if (total) barra.style.width = Math.round(100 * leido / total) + '%';
        texto.textContent = total ? `Bajando el documento… ${pesoLegible(leido)} de ${pesoLegible(total)}` : `Bajando el documento… ${pesoLegible(leido)}`;
      })]);
      if (entrega !== V.entrega) return;
      V.bytes = bytes;
      texto.textContent = 'Preparando las páginas…';
      V.doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true }).promise;
      if (entrega !== V.entrega) { V.doc.destroy(); V.doc = null; return; }
      const primera = await V.doc.getPage(1);
      const vp = primera.getViewport({ scale: 1 });
      V.aspecto = vp.height / vp.width;
      estadoPdf(null);
      armarPaginasPdf();
    } catch (e) {
      if (entrega !== V.entrega) return;
      const clave = e && e.name === 'PasswordException';
      estadoPdf(clave ? 'Este PDF tiene contraseña y no lo puedo abrir aquí.' : 'No pude abrir el documento: ' + (e && e.message ? e.message : 'error'), true);
    }
  }

  function anchoPaginaPdf() {
    const caja = $('#pdf-paginas');
    return Math.max(200, (caja.clientWidth - (V.zoom > 1 ? 20 : 0)) * V.zoom);
  }

  function armarPaginasPdf() {
    const caja = $('#pdf-paginas');
    caja.textContent = '';
    caja.classList.toggle('ancho', V.zoom > 1);
    V.paginas = [];
    if (V.observador) V.observador.disconnect();
    // Dibuja lo que está cerca de la pantalla (hasta dos pantallas arriba y abajo) y libera el resto.
    V.observador = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        const pagina = V.paginas[Number(e.target.dataset.indice)];
        if (e.isIntersecting) dibujarPaginaPdf(pagina);
        else liberarPaginaPdf(pagina);
      }
    }, { root: caja, rootMargin: '200% 0px' });
    const ancho = anchoPaginaPdf();
    for (let n = 1; n <= V.doc.numPages; n++) {
      const div = document.createElement('div');
      div.className = 'pdf-pagina';
      div.dataset.numero = String(n);
      div.dataset.indice = String(n - 1);
      div.style.width = ancho + 'px';
      div.style.height = Math.round(ancho * V.aspecto) + 'px';
      caja.append(div);
      V.paginas.push({ n, div, canvas: null, tarea: null, escala: 0 });
      V.observador.observe(div);
    }
    marcarPaginaPdf();
  }

  async function dibujarPaginaPdf(p) {
    if (p.canvas || p.pendiente || !V.doc) return;
    const doc = V.doc;
    p.pendiente = true;
    try {
      const pagina = await doc.getPage(p.n);
      if (doc !== V.doc) return;
      const ancho = anchoPaginaPdf();
      const base = pagina.getViewport({ scale: 1 });
      let escala = (ancho / base.width) * Math.min(window.devicePixelRatio || 1, 2.5);
      const maximo = 12e6;                                    // píxeles por canvas: más que eso y el teléfono se queda sin memoria
      if (base.width * base.height * escala * escala > maximo) escala = Math.sqrt(maximo / (base.width * base.height));
      const vp = pagina.getViewport({ scale: escala });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      p.tarea = pagina.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
      await p.tarea.promise;
      if (doc !== V.doc || !p.div.isConnected) return;
      p.canvas = canvas;
      p.div.style.height = Math.round(ancho * (base.height / base.width)) + 'px';     // la altura real de ESTA página (pueden ser distintas)
      p.div.classList.add('lista');
      p.div.append(canvas);
      pagina.cleanup();
    } catch (e) {
      if (!(e && e.name === 'RenderingCancelledException')) console.warn('pdf: página', p.n, e);
    } finally {
      p.pendiente = false;
      p.tarea = null;
    }
  }

  function liberarPaginaPdf(p) {
    if (!p) return;
    if (p.tarea) { try { p.tarea.cancel(); } catch (e) { /* ya terminó */ } }
    if (p.canvas) {
      p.canvas.width = 0;            // suelta la memoria del canvas ya
      p.canvas.height = 0;
      p.canvas.remove();
      p.canvas = null;
      p.div.classList.remove('lista');
    }
  }

  let relojPaginaPdf = 0;
  function marcarPaginaPdf() {
    if (!V.doc) return;
    const caja = $('#pdf-paginas');
    const medio = caja.scrollTop + caja.clientHeight / 2;
    let actual = 1;
    for (const p of V.paginas) {
      if (p.div.offsetTop + p.div.offsetHeight >= medio) { actual = p.n; break; }
      actual = p.n;
    }
    $('#pdf-pagina').textContent = `Página ${actual} de ${V.doc.numPages}`;
  }

  function cambiarZoomPdf(paso) {
    if (!V.doc) return;
    const indice = Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(V.zoom) + paso));
    if (ZOOMS[indice] === V.zoom) return;
    const caja = $('#pdf-paginas');
    const proporcion = caja.scrollHeight ? caja.scrollTop / caja.scrollHeight : 0;
    V.zoom = ZOOMS[indice];
    for (const p of V.paginas) liberarPaginaPdf(p);
    armarPaginasPdf();
    caja.scrollTop = proporcion * caja.scrollHeight;
  }

  function guardarCopiaPdf() {
    if (!V.bytes) return;
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([V.bytes], { type: 'application/pdf' }));
    enlace.download = V.nombre;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 30000);
  }

  function limpiarPdf() {
    for (const p of V.paginas) liberarPaginaPdf(p);
    V.paginas = [];
    if (V.observador) { V.observador.disconnect(); V.observador = null; }
    if (V.doc) { V.doc.destroy().catch(() => {}); V.doc = null; }
    V.bytes = null;
    $('#pdf-paginas').textContent = '';
    estadoPdf(null);
  }

  function cerrarPdfUI() {
    V.entrega += 1;                  // lo que todavía esté bajando se descarta
    $('#visor-pdf').hidden = true;
    limpiarPdf();
  }

  function cerrarPdf() {
    cerrarPdfUI();
    if (H.capas[H.capas.length - 1] === 'pdf') quitarCapas(1);
  }

  function cablearVisorPdf() {
    $('#pdf-cerrar').addEventListener('click', cerrarPdf);
    $('#pdf-mas').addEventListener('click', () => cambiarZoomPdf(1));
    $('#pdf-menos').addEventListener('click', () => cambiarZoomPdf(-1));
    $('#pdf-guardar').addEventListener('click', guardarCopiaPdf);
    $('#pdf-paginas').addEventListener('scroll', () => {
      cancelAnimationFrame(relojPaginaPdf);
      relojPaginaPdf = requestAnimationFrame(marcarPaginaPdf);
    }, { passive: true });
  }

  function verImagen(url) {
    const velo = $('#velo');
    velo.textContent = '';
    velo.className = 'velo visor';
    const img = document.createElement('img');
    ponerImagen(img, url);
    img.alt = 'Vista previa';
    velo.appendChild(img);
    velo.hidden = false;
    velo.onclick = cerrarVisor;
    empujarCapa('visor');
  }

  // ---------------------------------------------------------------- historial
  function abrirHoja(id) {
    if (hojaAbierta()) cerrarHojasUI();       // una hoja sustituye a la otra: la entrada del historial es la misma
    else empujarCapa('hoja');
    const hoja = $('#' + id);
    hoja.classList.add('abierta');
    hoja.setAttribute('aria-hidden', 'false');
    document.body.classList.add('con-hoja');
    if (id === 'hoja-menu') cargarNoticias();        // la insignia de Novedades puede estar vieja
    if (id === 'hoja-historial-mini') pintarChatsMini();
    if (id === 'hoja-historial') {
      pintarHistorial();
      cargarConversaciones();         // la lista pudo quedar vieja: el refresco tras cada mensaje espera 1,6 s y se abre más rápido que eso
      setTimeout(() => $('#buscar').focus(), 250);
    }
    if (id === 'hoja-menu') {
      const actual = S.vista === 'chat' ? 'inicio' : S.vista;
      $$('#hoja-menu .fila').forEach((f) => f.classList.toggle('actual', f.dataset.destino === actual));
    }
  }

  const lateralAbierta = () => document.body.classList.contains('lateral-abierta');
  const hojaAbierta = () => !!$('.hoja.abierta') || lateralAbierta();

  // El panel lateral del teléfono cuenta como una hoja más: misma entrada del historial (el gesto atrás lo cierra) y una reemplaza a la otra.
  function abrirLateral() {
    const lateral = $('#lateral');
    if (!lateral || !esTelefono()) { abrirHoja('hoja-menu'); return; }
    if (lateralAbierta()) return;
    if (hojaAbierta()) cerrarHojasUI();
    else empujarCapa('hoja');
    document.body.classList.add('lateral-abierta', 'con-hoja');
    lateral.inert = false;
    pintarLateral();
    cargarConversaciones();
    cargarNoticias();          // la insignia de Novedades puede estar vieja
    setTimeout(() => $('#lateral-nueva')?.focus({ preventScroll: true }), 60);
  }

  function cerrarHojasUI() {
    for (const hoja of $$('.hoja')) {
      hoja.classList.remove('abierta');
      hoja.setAttribute('aria-hidden', 'true');
    }
    if (lateralAbierta()) {
      document.body.classList.remove('lateral-abierta');
      const lateral = $('#lateral');
      if (lateral && esTelefono()) lateral.inert = true;
      if (lateral?.contains(document.activeElement)) document.activeElement.blur();
    }
    document.body.classList.remove('con-hoja');
  }

  // En el teléfono el panel se cierra también arrastrándolo hacia la izquierda, como cualquier cajón de Android.
  function cablearDeslizarLateral() {
    const lateral = $('#lateral');
    if (!lateral) return;
    let x0 = null, y0 = 0, dx = 0;
    lateral.addEventListener('touchstart', (e) => {
      if (!lateralAbierta() || e.touches.length !== 1) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0;
    }, { passive: true });
    lateral.addEventListener('touchmove', (e) => {
      if (x0 === null) return;
      dx = e.touches[0].clientX - x0;
      const dy = Math.abs(e.touches[0].clientY - y0);
      if (dy > 10 && dy > Math.abs(dx)) { x0 = null; lateral.style.transition = ''; lateral.style.transform = ''; return; }   // está desplazando la lista
      if (dx < 0) { lateral.style.transition = 'none'; lateral.style.transform = `translateX(${dx}px)`; }
    }, { passive: true });
    const soltar = () => {
      if (x0 === null) return;
      x0 = null;
      lateral.style.transition = '';
      lateral.style.transform = '';
      if (dx < -70) cerrarHojas();
    };
    lateral.addEventListener('touchend', soltar);
    lateral.addEventListener('touchcancel', soltar);
  }

  function cerrarHojas() {
    const abierta = hojaAbierta();
    cerrarHojasUI();
    if (abierta && H.capas[H.capas.length - 1] === 'hoja') quitarCapas(1);
  }

  function cerrarVisorUI() {
    const velo = $('#velo');
    velo.hidden = true;
    velo.textContent = '';
  }

  function cerrarVisor() {
    cerrarVisorUI();
    if (H.capas[H.capas.length - 1] === 'visor') quitarCapas(1);
  }

  function pintarHistorial() {
    const caja = $('#lista-historial');
    caja.textContent = '';
    const filtro = normalizar(S.filtroHistorial);
    const lista = S.conversaciones
      .filter(c => c.cantidad > 0)
      .filter(c => !filtro || normalizar((c.titulo || '') + ' ' + c.adelanto).includes(filtro));

    if (!lista.length) {
      const vacio = document.createElement('div');
      vacio.className = 'vacio';
      vacio.textContent = filtro ? 'No hay nada que diga eso.' : 'Todavía no hay conversaciones guardadas.';
      caja.appendChild(vacio);
      return;
    }

    const grupos = new Map();
    for (const c of lista) {
      const g = grupoFecha(c.actualizada || c.inicio);
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(c);
    }
    for (const [nombre, items] of grupos) {
      const etiqueta = document.createElement('div');
      etiqueta.className = 'grupo';
      etiqueta.textContent = nombre;
      caja.appendChild(etiqueta);
      for (const c of items) caja.appendChild(c.origen === 'app' ? filaConBorrar(c) : filaConversacion(c, true));
    }
  }

  // Dos toques para borrar un chat de la app y su historial para el modelo: no se debe poder hacer sin querer. Las memorias de Doof no se tocan.
  // Borra un chat de la app y su historial para el modelo (las memorias de Doof no se tocan). Si era el que estaba abierto, queda uno nuevo y vacío.
  async function borrarConversacion(id) {
    await api('/conversaciones/' + encodeURIComponent(id) + '/borrar', { method: 'POST' });
    if (id === S.sesion) {
      S.sesion = null;
      guardar('doof_conv', '');
      S.mensajes = [];
      S.esperando = false;
      pintarMensajes();
      pintarInicio();
      actualizarBarra();
    }
    await cargarConversaciones();
  }

  // El botón de la barra del chat: dos toques (el primero lo pone en rojo y avisa), porque borrar no tiene vuelta atrás.
  async function borrarChatActual() {
    const boton = $('#btn-borrar-chat');
    const deCharlene = S.vista === 'mini';
    if (deCharlene ? !mini.chat : !S.sesion) return;
    if (!boton.classList.contains('confirmar')) {
      boton.classList.add('confirmar');
      avisar('Toca otra vez el bote para borrar este chat');
      setTimeout(() => boton.classList.remove('confirmar'), 3500);
      return;
    }
    boton.classList.remove('confirmar');
    try {
      if (deCharlene) await borrarChatMini(mini.chat.id);
      else await borrarConversacion(S.sesion);
      avisar('Chat borrado');
    } catch (e) {
      avisar('No pude borrarlo: ' + e.message);
    }
  }

  function filaConBorrar(c) {
    const caja = document.createElement('div');
    caja.className = 'fila-con-borrar';
    const borrar = document.createElement('button');
    borrar.type = 'button';
    borrar.className = 'fila-borrar';
    borrar.setAttribute('aria-label', 'Borrar este chat');
    borrar.textContent = '✕';
    borrar.addEventListener('click', async () => {
      if (!borrar.classList.contains('confirmar')) {
        borrar.classList.add('confirmar');
        borrar.textContent = 'Borrar';
        setTimeout(() => { borrar.classList.remove('confirmar'); borrar.textContent = '✕'; }, 3500);
        return;
      }
      try {
        await borrarConversacion(c.id);
      } catch (e) {
        avisar('No pude borrarlo: ' + e.message);
      }
    });
    caja.append(filaConversacion(c, true), borrar);
    return caja;
  }

  async function verConversacion(id) {
    try {
      const d = await api('/conversaciones/' + encodeURIComponent(id));
      const esDeLaApp = d.origen === 'app';      // las del HUD y de Telegram comparten historial: solo se leen
      S.soloLectura = !esDeLaApp;
      S.esperando = false;
      S.inicioVista = esDeLaApp ? null : d.inicio;
      S.sesionVista = esDeLaApp ? null : id;
      if (esDeLaApp) adoptarConversacion(id);
      S.mensajes = (d.mensajes || []).map(normalizarMensaje).slice(-MAX_MENSAJES);
      cerrarHojas();
      irAChat();
      pintarMensajes();
      actualizarBarra();
    } catch (e) {
      avisar('No pude abrir esa conversación: ' + e.message);
    }
  }

  async function nuevaConversacion(irInicio = true) {
    S.sesion = null;           // el chat nace en el servidor con el primer mensaje: no quedan chats vacíos
    guardar('doof_conv', '');
    S.mensajes = [];
    S.soloLectura = false;
    S.esperando = false;
    S.inicioVista = null;
    S.sesionVista = null;
    cerrarHojas();
    if (irInicio) irAInicio();
    pintarMensajes();
    pintarInicio();
    actualizarBarra();
    if (!irInicio) irAChat();          // el chat vacío ya lo dice: el aviso solo hace falta si se vuelve al Inicio
    else avisar('Conversación nueva');
  }

  // ---------------------------------------------------------------- eventos
  function manejarEvento(tipo, datos) {
    if (tipo === 'mensaje') {
      recibir(datos);
    } else if (tipo === 'aprobacion') {
      // La tarjeta del WhatsApp vive sobre el compositor, que en Luz y PC no se ve: sin esto vencería sin que Javier la vea.
      cargarAprobaciones().then(() => {
        if ((S.vista === 'luz' || S.vista === 'pc') && S.aprobaciones.some((a) => !esDeOtraSeccion(a))) {
          avisar('Doof espera tu huella', 'Ver', () => irAChat());
        }
      });
    } else if (tipo === 'radio') {
      window.DoofRadio?.evento(datos);
    } else if (tipo === 'pensamiento') {
      if (datos.tool) S.herramienta = datos.tool;
      actualizarPensando();
    } else if (tipo === 'estado') {
      const e = datos.estado;
      if (e === 'STANDBY' && S.esperando && Date.now() - S.desde > 2000) {
        // El router volvió a reposo sin mensaje (atajo que contesta y sale): no dejamos el
        // "piensa" pegado para siempre. Si el mensaje llega después, entra igual.
        setTimeout(() => {
          if (Date.now() - S.desde > 2500) { S.esperando = false; pintarMensajes(); }
        }, 1200);
      }
    }
  }

  // ---------------------------------------------------------------- login
  function mostrarLogin(mensaje = '') {
    S.vuelta += 1;            // sin esto, los bucles seguirían probando un token malo y acabarían bloqueados
    S.conectando = false;
    $('#login').hidden = false;
    $('#login-error').textContent = mensaje;
    setTimeout(() => $('#token').focus(), 100);
    actualizarEstadoLogin();
  }

  function actualizarEstadoLogin() {
    const pill = $('#login-estado');
    if (!pill) return;
    pill.className = 'pastilla-estado conectando';
    pill.querySelector('span').textContent = 'Esperando el token';
  }

  async function entrar() {
    const token = $('#token').value.trim();
    const boton = $('#entrar');
    if (!token) return;
    boton.disabled = true;
    $('#login-error').textContent = '';
    S.token = token;
    if (ES_REMOTO) ponerBase('');
    try {
      const resultado = await intentarConexion();
      if (resultado === 'token') {
        S.token = '';
        $('#login-error').textContent = 'Ese token no abre a Doof.';
        $('#token').select();
        return;
      }
      guardar('doof_token', token);
      $('#login').hidden = true;
      $('#token').value = '';
      conectar();
    } finally {
      boton.disabled = false;
    }
  }

  // ---------------------------------------------------------------- arranque
  // La bandeja de la PC abre la ventana con #t=<token> para no pegarlo a mano. Solo vale en la copia local: en la de Pages
  // un enlace ajeno podría meterle a la app un token que no es el de Javier. El fragmento no viaja al servidor y se borra enseguida.
  function tokenDelEnlace() {
    const m = location.hash.match(/^#t=([A-Za-z0-9_-]{16,128})$/);
    if (!m) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!ES_REMOTO) guardar('doof_token', m[1]);
  }

  function arrancar() {
    tokenDelEnlace();
    S.token = leerGuardado('doof_token');
    if (ES_REMOTO) S.base = leerGuardado('doof_base');
    S.sobreEnlace = sobreDelEnlace();
    // Lo último que se vio, rotulado como tal, para que el inicio no salga vacío mientras la PC contesta.
    S.cache = S.token ? leerCache() : null;
    if (S.cache?.conversaciones) S.conversaciones = S.cache.conversaciones;
    pintarInicio();
    T.cache = Math.round(performance.now());
    actualizarBarra();
    actualizarEstado();
    if (!S.token) {
      mostrarLogin();
      return;
    }
    conectar();
  }

  function cablear() {
    $('#btn-enviar').addEventListener('click', () => enviarTexto($('#entrada').value));
    $('#btn-atras').addEventListener('click', atras);
    $('#btn-historial').addEventListener('click', () => (esTelefono() ? abrirLateral() : abrirHoja('hoja-menu')));
    $('#lateral-velo')?.addEventListener('click', cerrarHojas);
    $('#menu-tema')?.addEventListener('click', cambiarTema);
    aplicarTema(leerGuardado('doof_tema'));        // el interruptor ya existe: que muestre el tema guardado
    cablearDeslizarLateral();
    $$('#hoja-menu .fila').forEach((f) => f.addEventListener('click', () => alElegirDelMenu(f.dataset.destino)));
    $('#btn-nueva-barra').addEventListener('click', () => {
      if (S.vista === 'mini') { nuevoChatMini(); return; }
      nuevaConversacion(false);                    // un chat vacío, listo para escribir (antes mandaba al Inicio)
      setTimeout(() => $('#entrada').focus(), 60);
    });
    $('#btn-borrar-chat').addEventListener('click', borrarChatActual);
    $('#ver-todo').addEventListener('click', () => alElegirDelMenu('conversaciones'));
    $('#continuar').addEventListener('click', () => irAChat());
    $('#btn-nueva').addEventListener('click', () => nuevaConversacion());
    $('#btn-nueva-lectura').addEventListener('click', () => nuevaConversacion());
    $('#btn-adjuntar').addEventListener('click', () => abrirHoja('hoja-adjuntar'));
    $('#pendiente-quitar').addEventListener('click', quitarAdjunto);
    $('#entrar').addEventListener('click', entrar);
    $('#token').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });

    $('#entrada').addEventListener('input', ajustarEntrada);
    $('#entrada').addEventListener('keydown', (e) => {
      const esMovil = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !esMovil) {
        e.preventDefault();
        enviarTexto($('#entrada').value);
      }
    });

    $('#buscar').addEventListener('input', (e) => { S.filtroHistorial = e.target.value; pintarHistorial(); });

    $$('.hoja .cerrar').forEach(b => b.addEventListener('click', cerrarHojas));
    $$('.hoja').forEach(hoja => hoja.addEventListener('click', (e) => { if (e.target === hoja) cerrarHojas(); }));

    $$('.opciones-adjunto button').forEach(b => b.addEventListener('click', () => {
      const tipo = b.dataset.tipo;
      if (tipo === 'camara') $('#archivo-camara').click();
      else if (tipo === 'galeria') $('#archivo-galeria').click();
      else $('#archivo-general').click();
    }));
    for (const id of ['#archivo-camara', '#archivo-galeria', '#archivo-general']) {
      $(id).addEventListener('change', (e) => {
        const archivo = e.target.files?.[0];
        e.target.value = '';
        prepararAdjunto(archivo);
      });
    }

    $('#chips').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-texto]');
      if (b) enviarTexto(b.dataset.texto);
    });
    $('#mensajes').addEventListener('click', (e) => {
      const b = e.target.closest('.chat-vacio button[data-texto]');
      if (b) enviarTexto(b.dataset.texto);
    });

    $('#mensajes').addEventListener('scroll', actualizarBotonAbajo);
    $('#btn-abajo').addEventListener('click', () => alFinal(true));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') atras();
      else atajoEscritorio(e);
    });
    cablearEscritorio();

    window.addEventListener('popstate', alGestoAtras);

    $('#estado-pc')?.addEventListener('click', () => {
      if (S.conectado === true && S.salud !== false) return;
      ultimaLecturaForzada = 0;
      permitirLecturaYa();
      despertar();
      avisar('Reconectando con la PC…');
      if (!S.conectando) conectar();
    });
    $('#estado-casa').addEventListener('click', (e) => {
      const destino = e.target.closest('[data-destino]')?.dataset.destino;
      if (destino) irASeccion(destino);
    });
    $('#novedades-tabs')?.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]')?.dataset.tab;
      if (tab) cambiarTabNovedades(tab);
    });
    $('#novedades-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const repo = $('#novedades-repo').value.trim();
      if (repo && !N.agregando) cambiarFuente('agregar', repo);
    });
    $('#menu-salir').addEventListener('click', cerrarSesion);
    $('#menu-avisos').addEventListener('click', alternarAvisos);
    if (!ES_REMOTO && $('#menu-wacon')) {
      actualizarBotonMenuWacon();
      $('#menu-wacon').addEventListener('click', () => {
        cerrarHojas();
        abrirWaconEnPc(W.cuenta, $('#menu-wacon'));
      });
    }
    cablearVisorPdf();
    pintarAvisos();

    document.addEventListener('paste', (e) => {
      const item = Array.from(e.clipboardData?.items || []).find(i => i.kind === 'file');
      if (item) {
        const archivo = item.getAsFile();
        if (archivo) { e.preventDefault(); prepararAdjunto(archivo); }
      }
    });

    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      const archivo = e.dataTransfer?.files?.[0];
      if (archivo) { e.preventDefault(); prepararAdjunto(archivo); }
    });

    iniciarMini();
    iniciarAgenteP();
    document.addEventListener('visibilitychange', () => {
      alCambiarVisibilidadMini();
      if (document.hidden) { avisarQueSeOculta(); return; }
      revisarAlVolver();
      refrescarSeccion();
      cargarEstadoInicio();
    });
    window.addEventListener('online', revisarAlVolver);     // volvió la señal del teléfono: no hay por qué esperar al siguiente reintento
    window.addEventListener('pageshow', (e) => { if (e.persisted) revisarAlVolver(); });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      S.instalable = e;
      mostrarBotonInstalar();
    });
  }

  function mostrarBotonInstalar() {
    const boton = $('#menu-instalar');
    if (!boton || window.matchMedia('(display-mode: standalone)').matches) return;
    boton.hidden = false;
    boton.onclick = async () => {
      if (!S.instalable) return;
      S.instalable.prompt();
      await S.instalable.userChoice;
      S.instalable = null;
      boton.hidden = true;
    };
  }

  // ---------------------------------------------------------------- avisos con la app cerrada (Web Push)
  // El navegador pide la llave pública de Doof, crea la suscripción y la app se la entrega al bot, que desde entonces empuja los avisos
  // de los vigías (examen nuevo, luz, USDT, agentes). Si la entrega falla, la suscripción se deshace: una a medias nunca recibiría nada.
  const bytesDeBase64Url = (texto) => b64(texto.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - texto.length % 4) % 4));

  async function pintarAvisos() {
    const boton = $('#menu-avisos');
    if (!boton) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { boton.hidden = true; return; }
    boton.hidden = false;
    if (Notification.permission === 'denied') {
      boton.textContent = 'Avisos bloqueados: permítelos en los ajustes del navegador';
      boton.disabled = true;
      return;
    }
    let activa = null;
    try { activa = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch (e) { /* sin service worker todavía */ }
    boton.disabled = false;
    boton.hidden = !!activa;        // con los avisos ya activos el botón no tiene qué ofrecer, igual que "Instalar" una vez instalada
    boton.textContent = 'Activar avisos en este teléfono';
  }

  async function alternarAvisos() {
    const boton = $('#menu-avisos');
    boton.disabled = true;
    let nueva = null;
    try {
      const registro = await navigator.serviceWorker.ready;
      const actual = await registro.pushManager.getSubscription();
      if (actual) {
        await api('/push/desuscribir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: actual.endpoint }) }).catch(() => {});
        await actual.unsubscribe();
        avisar('Avisos desactivados.');
      } else {
        if (await Notification.requestPermission() !== 'granted') { avisar('Sin permiso no te puedo avisar.'); return; }
        const { clave } = await api('/push/clave');
        nueva = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesDeBase64Url(clave) });
        await api('/push/suscribir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ suscripcion: nueva.toJSON() }) });
        nueva = null;
        avisar('Listo: te aviso aunque la app esté cerrada.');
      }
    } catch (e) {
      if (nueva) await nueva.unsubscribe().catch(() => {});
      avisar(e.sinRed ? 'No alcancé a la PC. Intenta de nuevo.' : 'No pude activar los avisos: ' + e.message);
    } finally {
      pintarAvisos();
    }
  }

  // Dos toques: cerrar sesión borra el token y la dirección guardados, y no se debe poder hacer sin querer.
  function cerrarSesion() {
    const boton = $('#menu-salir');
    if (!boton.classList.contains('confirmar')) {
      boton.classList.add('confirmar');
      boton.textContent = 'Toca otra vez para cerrar sesión';
      setTimeout(() => { boton.classList.remove('confirmar'); boton.textContent = 'Cerrar sesión'; }, 4000);
      return;
    }
    S.vuelta += 1;
    for (const clave of ['doof_token', 'doof_base', CLAVE_CACHE]) guardar(clave, '');
    location.reload();
  }

  // Una versión nueva se baja sola, pero la página abierta sigue con el código viejo hasta recargar: el menú ofrece actualizar con un toque, y la
  // app busca versiones nuevas cada vez que vuelve a primer plano (antes había que cerrarla y abrirla dos veces).
  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    let registro = null;
    const habiaControlador = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habiaControlador) return;          // la primera instalación no es una actualización
      const boton = $('#menu-actualizar');
      if (boton) boton.hidden = false;
      avisar('Hay una versión nueva de la app', 'Actualizar', () => location.reload());
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { registro = r; }).catch(() => {});
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && registro) registro.update().catch(() => {});
    });
    const actualizar = $('#menu-actualizar');
    if (actualizar) actualizar.addEventListener('click', () => location.reload());
  }

  // ---------------------------------------------------------------- copiar / avisar
  async function copiarTexto(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch (e) {
      const t = document.createElement('textarea');
      t.value = texto;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { /* nada */ }
      t.remove();
      return ok;
    }
  }

  let temporizadorAviso = null;
  function avisar(texto, accionTexto, accion) {
    const caja = $('#aviso');
    caja.textContent = '';
    caja.appendChild(document.createTextNode(texto));
    if (accionTexto && accion) {
      const b = document.createElement('button');
      b.textContent = accionTexto;
      b.addEventListener('click', () => { caja.hidden = true; accion(); });
      caja.appendChild(b);
    }
    caja.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => { caja.hidden = true; }, 4500);
  }

  // Lo mínimo que necesitan las secciones que viven en su propio archivo (radio.js): la misma conexión, el mismo aviso, el mismo menú.
  window.DoofApp = {
    api: (...a) => api(...a),
    avisar: (...a) => avisar(...a),
    base: () => S.base,
    ir: (destino) => alElegirDelMenu(destino),
  };

  // ---------------------------------------------------------------- init
  function iniciar() {
    cablear();
    pintarFecha();
    document.body.dataset.vista = 'inicio';
    $('#menu-version').textContent = `DoofApp ${VERSION}`;
    registrarSW();
    iniciarHistorial();
    arrancar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
