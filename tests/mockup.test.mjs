// Pruebas del mockup: estructura, accesibilidad y recorrido de reserva simulado.
// Sin dependencias: node:test, node:assert, fs y http. No instala nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, createReadStream, statSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const html = read('index.html');
const css = read('styles.css');
const script = read('script.js');

const WA_URL = 'https://wa.me/526461718348';
const MAP_URL = 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3388.676688077773!2d-116.62699152352307!3d31.861012074059076!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x80d8938e4f56db17%3A0x79ac1f1523dc3047!2sPila\'s%20Sportfishing!5e0!3m2!1ses-419!2smx!4v1796474560157!5m2!1ses-419!2smx';
const SOCIAL_URLS = [
  ['Facebook', 'https://www.facebook.com/PilasSportFishing/'],
  ['Instagram', 'https://www.instagram.com/pilassportfishing/'],
  ['YouTube', 'https://www.youtube.com/watch?v=Cqds8PgKJ40'],
];

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const hrefs = [...html.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);

function sectionFrom(source, id) {
  const marker = source.indexOf(`id="${id}"`);
  assert.notEqual(marker, -1, `Falta la sección #${id}`);
  const start = source.lastIndexOf('<section', marker);
  const end = source.indexOf('</section>', marker);
  return source.slice(start, end);
}

function section(id) {
  return sectionFrom(html, id);
}

function footerBlock() {
  const start = html.indexOf('<footer');
  assert.notEqual(start, -1, 'Falta el pie con el área de contacto');
  return html.slice(start, html.indexOf('</footer>', start));
}

function anchorsIn(source) {
  return [...source.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((match) => match[0]);
}

function anchorFor(source, url) {
  return anchorsIn(source).find((anchor) => anchor.match(/\shref="([^"]+)"/)?.[1] === url);
}

function formBlock() {
  const start = html.indexOf('<form id="form-reserva"');
  assert.notEqual(start, -1, 'Falta el formulario de reserva');
  return html.slice(start, html.indexOf('</form>', start));
}

function pngSize(file) {
  const buffer = readFileSync(path.join(ROOT, file));
  assert.equal(buffer.subarray(1, 4).toString('latin1'), 'PNG', `${file} no es un PNG`);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  if (body === undefined) return null;
  return new Map(
    body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .map((declaration) => declaration.split(':'))
      .filter(([property, value]) => property && value !== undefined)
      .map(([property, ...value]) => [property.trim(), value.join(':').trim()]),
  );
}

// ---------------------------------------------------------------------------
// Estructura y contenido
// ---------------------------------------------------------------------------
test('documento en español con metadatos y un solo h1', () => {
  assert.match(html, /<html lang="es">/);
  assert.match(html, /<title>[^<]*Pila's[^<]*Ensenada[^<]*<\/title>/i);
  assert.match(html, /<meta name="description" content="[^"]{40,}"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test('todos los enlaces internos apuntan a una sección existente', () => {
  for (const target of hrefs) {
    assert.notEqual(target, '', 'Hay un enlace muerto href="#"');
    assert.ok(ids.has(target), `El enlace #${target} no tiene destino`);
  }
  assert.equal((html.match(/href="#"/g) || []).length, 0);
});

test('conserva las secciones y destinos de navegación existentes', () => {
  for (const id of ['inicio', 'experiencias', 'flota', 'galeria', 'nosotros', 'contacto']) {
    assert.ok(ids.has(id), `Se perdió la sección #${id}`);
  }
  const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
  for (const target of ['inicio', 'experiencias', 'flota', 'galeria', 'nosotros']) {
    assert.match(nav, new RegExp(`href="#${target}"`), `La navegación perdió #${target}`);
  }
});

test('navegación móvil accesible y usable sin JavaScript', () => {
  assert.match(html, /<nav[^>]*id="menu-principal"[^>]*aria-label="[^"]+"/);
  const toggle = html.match(/<button[^>]*id="menu-toggle"[^>]*>/);
  assert.ok(toggle, 'Falta el botón del menú');
  assert.match(toggle[0], /type="button"/);
  assert.match(toggle[0], /aria-expanded="false"/);
  assert.match(toggle[0], /aria-controls="menu-principal"/);
  assert.match(toggle[0], /aria-label="[^"]+"/);
  assert.ok(
    html.indexOf('id="menu-toggle"') < html.indexOf('id="menu-principal"'),
    'El botón debe ir antes del panel para que Tab entre al menú',
  );

  // La única regla que oculta el menú debe depender de .js; sin JS queda visible.
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    body,
  }));
  const hiddenNavRules = rules.filter(
    (rule) => rule.selector.includes('.site-nav') && /display\s*:\s*none/.test(rule.body),
  );
  assert.ok(hiddenNavRules.length > 0, 'Falta el estado cerrado del menú móvil');
  for (const rule of hiddenNavRules) {
    assert.match(rule.selector, /\.js\s/, 'El menú no debe ocultarse sin JavaScript');
  }
  assert.match(css, /\.js\s+\.site-nav\[data-open="true"\]/);
});

test('la cabecera usa el logotipo nuevo sin perder el enlace de inicio', () => {
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const link = header.match(/<a[^>]*class="logo"[^>]*>/)?.[0];
  assert.ok(link, 'Falta el enlace del logotipo en la cabecera');
  assert.match(link, /href="#inicio"/, 'El logotipo debe seguir llevando al inicio');
  assert.match(link, /aria-label="[^"]+"/, 'El enlace debe conservar un nombre accesible');
  assert.match(link, /aria-label="[^"]*Pila's Sportfishing[^"]*"/i);
  assert.match(link, /aria-label="[^"]*inicio[^"]*"/i, 'El nombre accesible debe indicar el destino');
  assert.doesNotMatch(link, /aria-hidden/, 'El enlace no debe ocultarse a lectores de pantalla');

  const linkStart = header.indexOf(link);
  const logoBlock = header.slice(linkStart, header.indexOf('</a>', linkStart));
  assert.doesNotMatch(logoBlock, /<strong>|<span>|<small>/, 'No deben quedar los textos del logotipo provisional');

  const img = logoBlock.match(/<img\b[^>]*>/)?.[0];
  assert.ok(img, 'Falta la imagen del logotipo en la cabecera');
  assert.match(img, /src="assets\/nuevas\/logo\.png"/, 'La cabecera debe usar assets/nuevas/logo.png');
  const size = pngSize('assets/nuevas/logo.png');
  assert.deepEqual(size, { width: 2014, height: 780 }, 'La imagen real debe medir 2014×780');
  assert.match(img, new RegExp(`width="${size.width}"`), 'Debe declarar el ancho real');
  assert.match(img, new RegExp(`height="${size.height}"`), 'Debe declarar el alto real');
  assert.match(img, /alt="[^"]+"/, 'La imagen debe conservar un texto alternativo no vacío');
  assert.ok(existsSync(path.join(ROOT, 'assets/nuevas/logo.png')), 'Falta assets/nuevas/logo.png');
});

test('el pie usa el logotipo nuevo con alt propio y sin nombre duplicado', () => {
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  const logoImages = [...footer.matchAll(/<img\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes('assets/nuevas/logo.png'));
  assert.equal(logoImages.length, 1, 'El pie debe mostrar el logotipo una sola vez');

  const img = logoImages[0];
  assert.match(img, /class="logo"/, 'La imagen del pie debe conservar la clase logo');
  const size = pngSize('assets/nuevas/logo.png');
  assert.match(img, new RegExp(`width="${size.width}"`), 'Debe declarar el ancho real');
  assert.match(img, new RegExp(`height="${size.height}"`), 'Debe declarar el alto real');
  const alt = img.match(/alt="([^"]+)"/)?.[1];
  assert.ok(alt, 'La imagen del pie necesita un alt propio');
  assert.match(alt, /Pila's Sportfishing/i, 'El alt debe nombrar la marca');
  assert.doesNotMatch(img, /aria-hidden/, 'El logotipo del pie no debe ocultarse con un alt válido');
  assert.doesNotMatch(img, /aria-label|role="presentation"/, 'El alt no debe duplicarse con otro nombre accesible');
  assert.doesNotMatch(footer, /<div class="logo"[^>]*aria-hidden/, 'No debe quedar el logotipo tipográfico oculto');
  assert.doesNotMatch(footer, /<strong>PILA'S<\/strong>/, 'No debe quedar el texto provisional del pie');
});

test('el logotipo se escala proporcionalmente sin recortes ni romper el móvil', () => {
  const logo = cssRule('.logo');
  assert.ok(logo, 'Falta la regla .logo');
  assert.equal(logo.get('display'), 'block', 'El logotipo debe ser un bloque de imagen');
  assert.equal(logo.get('width'), '170px', 'El logotipo conserva el ancho de marca existente');
  assert.equal(logo.get('max-width'), '100%', 'El logotipo debe encogerse dentro de su columna');
  assert.equal(logo.get('min-width'), '0', 'El logotipo debe poder encogerse en flex');
  assert.equal(logo.get('height'), undefined, 'No se debe fijar un alto que deforme la imagen');

  for (const selector of ['.logo strong', '.logo span', '.logo small']) {
    assert.equal(cssRule(selector), null, `Debe retirarse el estilo provisional ${selector}`);
  }

  const footerLogo = cssRule('.footer-brand .logo');
  assert.ok(footerLogo, 'Falta el ajuste del logotipo del pie');
  assert.equal(footerLogo.get('margin-bottom'), '18px', 'El pie conserva su separación bajo la marca');
  assert.equal(footerLogo.get('color'), undefined, 'La imagen no necesita color de texto');

  for (const rule of [logo, footerLogo]) {
    for (const property of ['filter', 'background', 'background-color', 'mix-blend-mode']) {
      assert.equal(rule.get(property), undefined, `.logo no debe aplicar ${property} al PNG transparente`);
    }
  }
  assert.equal(cssRule('img').get('max-width'), '100%', 'La imagen global sigue siendo flexible');
  assert.equal(cssRule('img').get('height'), 'auto', 'La imagen global conserva la proporción');

  // En 320px: padding mínimo 20px por lado, logo 170px, separación 12px y botón 48px.
  const mobileTop = css.match(/@media \(max-width: 920px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(mobileTop, /\.top\s*\{[^}]*gap:\s*12px/, 'El encabezado móvil debe conservar su separación');
  const logoWidth = Number(logo.get('width').replace('px', ''));
  const hambWidth = Number(cssRule('.hamb').get('width').replace('px', ''));
  assert.ok(
    logoWidth + 12 + hambWidth <= 320 - 40,
    `El logo (${logoWidth}px) y el menú (${hambWidth}px) deben caber en 320px`,
  );
});

test('el botón de WhatsApp del pie es único, accesible y sin mensaje precargado', () => {
  const footer = footerBlock();
  const links = anchorsIn(footer).filter((anchor) => anchor.includes(`href="${WA_URL}"`));
  assert.equal(links.length, 1, 'Debe haber un solo botón de WhatsApp en el pie');

  const link = links[0];
  assert.match(link, /class="[^"]*wa-button[^"]*"/, 'El enlace debe ser el botón de WhatsApp');
  assert.match(link, /href="https:\/\/wa\.me\/526461718348"/, 'El destino debe ser el número indicado');
  assert.doesNotMatch(link, /\?[^"]*=/, 'El enlace no debe precargar mensaje ni parámetros');

  const label = link
    .replace(/<svg\b[\s\S]*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  assert.match(label, /WhatsApp/i, 'El nombre visible debe indicar WhatsApp');

  const icon = link.match(/<svg\b[^>]*>/)?.[0];
  assert.ok(icon, 'El botón debe incluir un icono SVG en línea');
  assert.match(icon, /aria-hidden="true"/, 'El icono debe ocultarse a lectores de pantalla');
  assert.match(icon, /focusable="false"/, 'El SVG no debe ser un destino de foco independiente');

  const rule = cssRule('.wa-button');
  assert.ok(rule, 'Falta la regla .wa-button');
  assert.equal(rule.get('display'), 'inline-flex', 'El botón debe alinear icono y texto');
  assert.equal(rule.get('min-height'), '48px', 'El botón debe ofrecer un área táctil suficiente');
  assert.equal(rule.get('text-decoration'), 'none', 'El botón no debe parecer un enlace suelto');

  assert.doesNotMatch(
    section('reserva'),
    /wa\.me|526461718348/,
    'El contacto real no debe mezclarse con el simulador de reserva',
  );
});

test('la ubicación del pie incrusta el mapa exacto con tamaño y carga diferida', () => {
  const footer = footerBlock();
  const frames = [...footer.matchAll(/<iframe\b[^>]*>/g)].map((match) => match[0]);
  assert.equal(frames.length, 1, 'El pie debe incluir un solo mapa de ubicación');

  const frame = frames[0];
  assert.equal(frame.match(/\ssrc="([^"]*)"/)?.[1], MAP_URL, 'El src del mapa debe ser el embed indicado');
  assert.match(frame, /\swidth="600"/, 'El mapa debe declarar 600 px de ancho');
  assert.match(frame, /\sheight="450"/, 'El mapa debe declarar 450 px de alto');
  assert.match(frame, /\sloading="lazy"/, 'El mapa debe cargarse de forma diferida');
  assert.match(frame, /\sallowfullscreen\b/, 'El mapa debe permitir pantalla completa');
  assert.match(
    frame,
    /\sreferrerpolicy="strict-origin-when-cross-origin"/,
    'El mapa debe limitar el referente a su origen',
  );

  const title = frame.match(/\stitle="([^"]+)"/)?.[1] || '';
  assert.match(title, /ubicaci[oó]n/i, 'El título del mapa debe nombrar la ubicación');
  assert.match(title, /Pila's Sportfishing/i, 'El título del mapa debe nombrar el negocio');
  assert.match(title, /Ensenada/i, 'El título del mapa debe indicar la ciudad');

  const rule = cssRule('.map iframe');
  assert.ok(rule, 'Falta la regla responsiva del mapa');
  assert.equal(rule.get('width'), '100%', 'El mapa debe adaptarse al ancho de su columna');
  assert.equal(rule.get('max-width'), '600px', 'El mapa no debe superar su ancho nativo');
  assert.equal(rule.get('height'), 'auto', 'El alto debe seguir la proporción, no deformarse');
  assert.equal(rule.get('aspect-ratio'), '4 / 3', 'El mapa debe conservar la proporción 600×450');
  assert.equal(rule.get('border'), '0', 'El iframe no debe añadir un borde ajeno al diseño');

  const mobile = css.match(/@media \(max-width: 560px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(
    mobile,
    /body > footer\s*\{[^}]*grid-template-columns:\s*1fr/,
    'El pie debe apilarse en una sola columna en móvil',
  );

  assert.doesNotMatch(section('reserva'), /<iframe|google\.com\/maps/i, 'El mapa no debe invadir el simulador');
});

test('el pie enlaza Facebook, Instagram y YouTube con rel seguro y etiquetas legibles', () => {
  const footer = footerBlock();

  for (const [label, url] of SOCIAL_URLS) {
    const link = anchorFor(footer, url);
    assert.ok(link, `Falta el enlace social a ${label}`);
    assert.match(link, /\starget="_blank"/, `${label} debe abrir en una pestaña nueva`);

    const rel = (link.match(/\srel="([^"]+)"/)?.[1] || '').split(/\s+/).filter(Boolean);
    assert.ok(rel.includes('noopener'), `${label} necesita rel="noopener"`);
    assert.ok(rel.includes('noreferrer'), `${label} necesita rel="noreferrer"`);

    const text = link.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    assert.equal(text, label, `La etiqueta visible debe ser exactamente ${label}`);
    assert.doesNotMatch(link, /tabindex="-1"|aria-hidden="true"/, `${label} debe seguir siendo enfocable`);
  }

  const newTabLinks = anchorsIn(footer).filter((anchor) => anchor.includes('target="_blank"'));
  assert.equal(newTabLinks.length, 3, 'El pie debe enlazar exactamente las tres redes indicadas');

  const rule = cssRule('.footer-social a');
  assert.ok(rule, 'Falta la regla legible de las redes sociales');
  assert.equal(rule.get('min-height'), '32px', 'Los enlaces sociales deben ofrecer un área enfocable legible');
  assert.equal(rule.get('text-decoration'), 'underline', 'Los enlaces sociales deben distinguirse del texto');
});

test('el pie retira el contacto provisional sin inventar dirección ni horarios', () => {
  const footer = footerBlock();
  assert.doesNotMatch(footer, /Datos de contacto pendientes/i, 'El aviso provisional de contacto debe desaparecer');
  assert.doesNotMatch(footer, /por confirmar con el negocio/i, 'El pie no debe contradecir los datos ya publicados');
  assert.match(footer, /Ensenada, Baja California/, 'El pie debe conservar la referencia general de la ciudad');
  assert.doesNotMatch(footer, /\b\d{1,2}:\d{2}\b/, 'El pie no debe inventar horarios de atención');
  assert.match(footer, /id="contacto"/, 'El área de contacto sigue siendo el pie existente');
  assert.doesNotMatch(html, /<section[^>]*id="contacto"/, 'El contacto no debe crear una sección superior nueva');
});

test('las referencias ARIA apuntan a IDs existentes', () => {
  const refs = [...html.matchAll(/\s(aria-describedby|aria-labelledby|aria-controls|aria-errormessage)="([^"]+)"/g)];
  assert.ok(refs.length > 0);
  for (const [, attribute, value] of refs) {
    for (const target of value.trim().split(/\s+/)) {
      assert.ok(ids.has(target), `${attribute}="${value}" referencia #${target} inexistente`);
    }
  }
});

test('cada campo enlaza su propio mensaje de error', () => {
  const form = formBlock();
  const fields = [
    ['experiencia', form.match(/<select[^>]*id="experiencia"[^>]*>/)?.[0]],
    ['fecha', form.match(/<input[^>]*id="fecha"[^>]*>/)?.[0]],
    ['personas', form.match(/<input[^>]*id="personas"[^>]*>/)?.[0]],
  ];
  for (const [name, tag] of fields) {
    assert.ok(tag, `Falta el campo ${name}`);
    const described = (tag.match(/aria-describedby="([^"]*)"/)?.[1] || '').split(/\s+/).filter(Boolean);
    assert.ok(described.includes(`error-${name}`), `${name} debe enlazar error-${name}`);
  }
});

test('los servicios y la ubicación son reconocibles', () => {
  const services = section('inicio');
  assert.match(html, /Ensenada/i);
  assert.match(html, /Bahía de Todos Santos/);
  for (const label of ['Pesca deportiva', 'Avistamiento de ballenas', 'Paseo por la bahía']) {
    assert.match(html, new RegExp(label, 'i'), `Falta el servicio ${label}`);
  }
  assert.ok(services.length > 0);
});

test('las tres experiencias comparan duración, cupo e inclusiones', () => {
  const experiences = section('experiencias');
  const cards = experiences.match(/<article[^>]*class="exp-card"[^>]*>/g) || [];
  assert.equal(cards.length, 3, 'Se esperan tres experiencias comparables');
  for (const label of ['Duración', 'Capacidad', 'Incluye']) {
    assert.equal(
      (experiences.match(new RegExp(`<dt>${label}</dt>`, 'g')) || []).length,
      3,
      `Cada experiencia debe etiquetar ${label}`,
    );
  }
  assert.match(experiences, /ejemplo/i, 'Los datos de viaje deben identificarse como ejemplo');
  const values = [...experiences.matchAll(/data-experiencia="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(values.length, 3, 'Cada tarjeta debe preseleccionar su experiencia');
  assert.equal(
    (experiences.match(/class="card-cta" href="#reserva-formulario"/g) || []).length,
    3,
    'Cada tarjeta debe llevar al contenedor visible de reserva',
  );
  const form = formBlock();
  const options = new Set([...form.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]));
  for (const value of values) {
    assert.ok(options.has(value), `La opción ${value} no existe en el formulario`);
  }
});

test('el formulario es una simulación sin envío ni datos personales', () => {
  const form = formBlock();
  assert.match(form, /novalidate/);
  assert.doesNotMatch(form, /\baction=/, 'El formulario no debe enviar a un servidor');
  assert.doesNotMatch(form, /\bmethod=/, 'El formulario no debe declarar método de envío');
  assert.doesNotMatch(form, /type="(?:email|tel)"/, 'No se piden datos personales');
  for (const id of ['experiencia', 'fecha', 'personas']) {
    assert.match(form, new RegExp(`<(?:select|input)[^>]*id="${id}"`), `Falta el campo ${id}`);
    assert.match(form, new RegExp(`for="${id}"`), `Falta la etiqueta de ${id}`);
  }
  assert.match(form, /<button[^>]*type="submit"/);

  const result = html.match(/<div[^>]*id="resultado"[^>]*>/);
  assert.ok(result, 'Falta el resumen de la simulación');
  assert.match(result[0], /role="status"/);
  assert.match(result[0], /aria-live="polite"/);
  assert.match(result[0], /hidden/);
  const resultBlock = html.slice(html.indexOf('id="resultado"'));

  assert.match(resultBlock, /nada enviado/i);
  assert.match(resultBlock, /nada reservado/i);
  assert.match(resultBlock, /no se guardaron/i);
  assert.match(resultBlock, /simulación/i);
});

test('el formulario queda cerrado y sin nombres hasta que JS lo habilita', () => {
  const form = formBlock();
  const formTag = html.match(/<form id="form-reserva"[^>]*>/)?.[0];
  assert.ok(formTag, 'Falta el tag del formulario');
  assert.match(formTag, /\bhidden\b/, 'El formulario debe iniciar oculto');
  assert.doesNotMatch(formTag, /\baction=|\bmethod=/, 'Sin destino ni método nativo');

  for (const id of ['experiencia', 'fecha', 'personas']) {
    const tag = form.match(new RegExp(`<(?:select|input)[^>]*id="${id}"[^>]*>`))?.[0];
    assert.ok(tag, `Falta ${id}`);
    assert.match(tag, /\bdisabled\b/, `${id} debe iniciar deshabilitado`);
  }
  const submit = form.match(/<button[^>]*type="submit"[^>]*>/)?.[0];
  assert.ok(submit, 'Falta el botón de envío');
  assert.match(submit, /\bdisabled\b/, 'El envío debe iniciar deshabilitado');
  assert.doesNotMatch(form, /\sname=/, 'Sin name no hay datos que un GET nativo pueda transmitir');

  const simulatorStart = html.indexOf('id="reserva-formulario"');
  assert.ok(simulatorStart > -1, 'Falta el destino del ancla del simulador');
  const simulatorTag = html.slice(
    html.lastIndexOf('<details', simulatorStart),
    html.indexOf('>', simulatorStart) + 1,
  );
  assert.match(simulatorTag, /class="simulator"/);
  assert.doesNotMatch(simulatorTag, /\bhidden\b/, 'El destino del ancla debe seguir disponible sin JS');
  assert.doesNotMatch(simulatorTag, /\bopen\b/, 'El simulador debe iniciar cerrado');

  const fallbackIndex = html.indexOf('id="reserva-aviso"');
  assert.ok(
    fallbackIndex > simulatorStart && fallbackIndex < html.indexOf('</details>', simulatorStart),
    'El aviso del simulador debe estar dentro del panel plegable',
  );
  const fallback = html.match(/<p[^>]*id="reserva-aviso"[^>]*>[\s\S]*?<\/p>/)?.[0];
  assert.ok(fallback, 'Falta el aviso del simulador');
  assert.doesNotMatch(fallback, /\bhidden\b/, 'El aviso debe estar disponible al abrir el simulador sin JS');
  assert.match(fallback, /(JavaScript|sin él)/i);

  assert.match(
    html,
    /<noscript>[\s\S]*?(JavaScript|desactivado)[\s\S]*?<\/noscript>/i,
    'Falta un noscript legible',
  );
  const experiences = section('experiencias');
  assert.equal(
    (experiences.match(/class="card-cta" href="#reserva-formulario"/g) || []).length,
    3,
    'Las tarjetas deben conservar el scroll al contenedor visible sin JS',
  );
});

test('hay información práctica de salida y clima sin inventar datos en vivo', () => {
  const reserve = section('reserva');
  assert.match(reserve, /Punto de salida/i);
  assert.match(reserve, /Bahía de Todos Santos/);
  assert.match(reserve, /clima/i);
  assert.match(reserve, /capitán/i);
  assert.match(reserve, /por confirmar/i);
  assert.match(reserve, /no consulta clima/i);
});

test('la reserva es una sola sección compacta con el simulador plegado', () => {
  const reserve = section('reserva');

  // El bloque lateral y su muro de texto técnico ya no forman parte de la sección.
  assert.doesNotMatch(reserve, /Datos de la salida/i, 'El bloque Datos de la salida debe desaparecer');
  assert.doesNotMatch(
    reserve,
    /El formulario de demostración se activa cuando JavaScript termina de cargar/i,
    'El aviso técnico de carga de JavaScript debe desaparecer',
  );
  assert.doesNotMatch(reserve, /no termina de cargar/i, 'No debe quedar el texto técnico de respaldo');
  assert.doesNotMatch(reserve, /class="booking"/, 'No debe quedar la tarjeta lateral de reserva');
  assert.match(reserve, /<h3>Antes de salir<\/h3>/, 'Antes de salir debe conservarse');

  // El simulador es una divulgación nativa, pequeña y cerrada al cargar.
  const detailsTag = reserve.match(/<details[^>]*id="reserva-formulario"[^>]*>/)?.[0];
  assert.ok(detailsTag, 'Falta el simulador plegable con destino #reserva-formulario');
  assert.match(detailsTag, /class="simulator"/);
  assert.doesNotMatch(detailsTag, /\bopen\b/, 'El simulador debe iniciar cerrado');
  assert.match(
    reserve,
    /<details[^>]*id="reserva-formulario"[^>]*>\s*<summary>Simular una salida<\/summary>/,
    'La divulgación debe exponer el nombre Simular una salida',
  );

  const detailsBody = reserve.slice(
    reserve.indexOf(detailsTag) + detailsTag.length,
    reserve.indexOf('</details>'),
  );
  assert.match(detailsBody, /<form id="form-reserva"/, 'El formulario debe vivir dentro del simulador');
  const fallback = detailsBody.match(/<p[^>]*id="reserva-aviso"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(fallback, 'Falta el aviso breve dentro del simulador');
  const fallbackText = fallback[1].replace(/<[^>]+>/g, '').trim();
  assert.ok(fallbackText.length <= 160, `El aviso debe ser breve (${fallbackText.length} caracteres)`);
  assert.match(fallbackText, /JavaScript/i);
  assert.match(fallbackText, /no se envía nada|no se reserva/i);
});

test('las tarjetas de experiencias y flota siguen apuntando al simulador', () => {
  for (const id of ['experiencias', 'flota']) {
    const block = section(id);
    const ctas = [...block.matchAll(/class="card-cta" href="#reserva-formulario"/g)];
    assert.equal(ctas.length, id === 'flota' ? 2 : 3, `#${id} perdió el destino del simulador`);
  }
  assert.ok(ids.has('reserva-formulario'), 'El destino #reserva-formulario debe existir');
});

test('jerarquía de CTA clara, sin controles muertos ni video falso', () => {
  const hero = section('inicio');
  assert.match(hero, /<a class="orange" href="#reserva">[^<]*Planear/i);
  assert.match(hero, /<a class="outline" href="#experiencias">/);
  assert.doesNotMatch(html, /Ver video/i);
  assert.doesNotMatch(html, /<a[^>]*href="#"[^>]*>/, 'No debe haber enlaces vacíos');

  for (const tag of html.match(/<button\b[^>]*>/g) || []) {
    assert.match(tag, /type="(?:button|submit)"/, `Botón sin tipo explícito: ${tag}`);
  }
  assert.doesNotMatch(html, /\son\w+=/i, 'No usar manejadores inline');
});

test('las imágenes son ilustrativas, tienen alt y provienen de assets locales', () => {
  const images = html.match(/<img\b[^>]*>/g) || [];
  assert.ok(images.length >= 9);
  for (const img of images) {
    assert.match(img, /alt="[^"]+"/, `Imagen sin texto alternativo: ${img}`);
    const src = img.match(/src="([^"]+)"/)?.[1];
    assert.ok(src?.startsWith('assets/'), `Imagen fuera de assets: ${img}`);
    assert.ok(existsSync(path.join(ROOT, src)), `No existe ${src}`);
  }
  assert.match(html, /fotografías? (?:de referencia|ilustrativ)/i);
});

test('el hero principal usa la fotografía nueva de la lancha al atardecer', () => {
  const hero = section('inicio');
  const heroImg = hero.match(/<img[^>]*class="hero-bg"[^>]*>/)?.[0];
  assert.ok(heroImg, 'Falta la imagen de fondo del hero');
  assert.match(heroImg, /src="assets\/nuevas\/hero\.png"/, 'El hero debe usar assets/nuevas/hero.png');
  assert.match(heroImg, /width="1821"/, 'El ancho debe coincidir con la imagen real');
  assert.match(heroImg, /height="864"/, 'El alto debe coincidir con la imagen real');
  assert.match(heroImg, /fetchpriority="high"/, 'El hero debe seguir siendo prioritario');
  assert.doesNotMatch(heroImg, /loading="lazy"/, 'El hero no debe diferirse');
  const alt = heroImg.match(/alt="([^"]+)"/)?.[1] || '';
  assert.match(alt, /lancha|embarcaci[oó]n/i, 'El alt debe describir la lancha visible');
  assert.match(alt, /atardecer/i, 'El alt debe describir el atardecer');
  assert.ok(existsSync(path.join(ROOT, 'assets/nuevas/hero.png')), 'Falta assets/nuevas/hero.png');
});

test('la flota enlaza cada embarcación con su nueva fotografía', () => {
  const fleet = section('flota');
  const cards = [...fleet.matchAll(/<article class="boat">[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.equal(cards.length, 2, 'La flota conserva dos embarcaciones');

  const fleetImages = [
    { name: 'Azteca III', src: 'assets/nuevas/azteca3.png' },
    { name: 'Azteca', src: 'assets/nuevas/azteca.png' },
  ];
  for (const { name, src } of fleetImages) {
    const card = cards.find((block) => block.includes(`<h3>${name}</h3>`));
    assert.ok(card, `Falta la tarjeta de ${name}`);
    const img = card.match(/<img\b[^>]*>/)?.[0];
    assert.ok(img, `Falta la fotografía de ${name}`);
    assert.match(img, new RegExp(`src="${src.replace(/\./g, '\\.')}"`), `${name} debe usar ${src}`);
    const size = pngSize(src);
    assert.match(img, new RegExp(`width="${size.width}"`), `${name} debe declarar el ancho real`);
    assert.match(img, new RegExp(`height="${size.height}"`), `${name} debe declarar el alto real`);
    assert.match(img, /loading="lazy"/, `La fotografía de ${name} debe seguir diferida`);
    assert.match(img, /decoding="async"/, `La fotografía de ${name} debe decodificarse en segundo plano`);
    const alt = img.match(/alt="([^"]+)"/)?.[1] || '';
    assert.match(alt, /embarcaci[oó]n/i, `El alt de ${name} debe describir la embarcación`);
    assert.ok(alt.includes(name), `El alt de ${name} debe nombrar la embarcación`);
    assert.ok(existsSync(path.join(ROOT, src)), `Falta ${src}`);
  }
});

test('la flota muestra las fotografías completas sin recortar ni agrandar la tarjeta', () => {
  const rule = cssRule('.boat img');
  assert.ok(rule, 'Falta la regla .boat img de la flota');

  // La fotografía se encaja completa: `contain` no recorta los 1254×1254 px.
  assert.equal(rule.get('object-fit'), 'contain', 'La flota debe mostrar la foto completa con object-fit: contain');
  assert.equal(rule.get('width'), '100%', 'La fotografía debe seguir ocupando el ancho de la tarjeta');

  // El marco conserva la proporción 16/9: la tarjeta no crece de alto.
  const aspect = rule.get('aspect-ratio');
  assert.match(aspect || '', /^16\s*\/\s*9$/, 'El marco de la flota debe conservar 16/9');
  for (const property of ['height', 'min-height', 'max-height']) {
    assert.equal(rule.get(property), undefined, `.boat img no debe fijar ${property} y agrandar la tarjeta`);
  }

  // Geometría pública: en un marco 16/9 una foto cuadrada entra completa y centrada.
  const [ratioWidth, ratioHeight] = aspect.split('/').map((part) => Number(part.trim()));
  const frameWidth = 1000;
  const frameHeight = (frameWidth * ratioHeight) / ratioWidth;
  for (const card of [...section('flota').matchAll(/<img\b[^>]*>/g)].map((m) => m[0])) {
    const src = card.match(/src="([^"]+)"/)[1];
    const { width: naturalWidth, height: naturalHeight } = pngSize(src);
    const scale = Math.min(frameWidth / naturalWidth, frameHeight / naturalHeight);
    const renderedWidth = naturalWidth * scale;
    const renderedHeight = naturalHeight * scale;
    assert.ok(renderedWidth <= frameWidth && renderedHeight <= frameHeight, `${src} se recortaría en el marco`);
    assert.ok(renderedHeight >= frameHeight * 0.9, `${src} no debe quedar diminuta dentro del marco`);
  }

  // El espacio sobrante usa el fondo oscuro del tema, no blanco.
  const backdrop = rule.get('background') || rule.get('background-color') || '';
  const tokens = new Map([...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
  const color = backdrop.replace(/var\(--([\w-]+)\)/g, (_, name) => tokens.get(name) || '');
  const channels = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  assert.ok(channels, `El marco debe declarar un color de fondo del tema oscuro: ${backdrop}`);
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(channels.slice(offset, offset + 2), 16));
  assert.ok((r + g + b) / 3 < 80, `El fondo del marco debe ser oscuro: ${color}`);

  // Cambio acotado a la flota: experiencias y galería conservan su encuadre previo.
  assert.equal(cssRule('.exp-card img').get('object-fit'), 'cover', 'Las experiencias no deben cambiar de encuadre');
  const containing = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => /object-fit\s*:\s*contain/.test(body))
    .map(([, selector]) => selector.trim());
  assert.deepEqual(containing, ['.boat img'], 'Solo la flota debe usar object-fit: contain');
});

test('cada experiencia usa su nueva fotografía con el tamaño real declarado', () => {
  const experiences = section('experiencias');
  const cards = [...experiences.matchAll(/<article class="exp-card">[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.equal(cards.length, 3, 'Se esperan tres tarjetas de experiencia');

  const expected = [
    {
      name: 'Paseo por la bahía',
      src: 'assets/nuevas/bahia.png',
      describes: /acantilad|bah[ií]a|costa/i,
    },
    {
      name: 'Pesca deportiva',
      src: 'assets/nuevas/pescadeportiva.png',
      describes: /pescador|pesca|at[uú]n/i,
    },
    {
      name: 'Avistamiento de ballenas',
      src: 'assets/ballena.png',
      describes: /ballena/i,
    },
  ];
  for (const { name, src, describes } of expected) {
    const card = cards.find((block) => block.includes(`<h3>${name}</h3>`));
    assert.ok(card, `Falta la tarjeta de ${name}`);
    const img = card.match(/<img\b[^>]*>/)?.[0];
    assert.ok(img, `Falta la fotografía de ${name}`);
    assert.match(img, new RegExp(`src="${src.replace(/\./g, '\\.')}"`), `${name} debe usar ${src}`);
    const size = pngSize(src);
    assert.match(img, new RegExp(`width="${size.width}"`), `${name} debe declarar el ancho real`);
    assert.match(img, new RegExp(`height="${size.height}"`), `${name} debe declarar el alto real`);
    assert.match(img, /loading="lazy"/, `La fotografía de ${name} debe seguir diferida`);
    assert.match(img, /decoding="async"/, `La fotografía de ${name} debe decodificarse en segundo plano`);
    const alt = img.match(/alt="([^"]+)"/)?.[1] || '';
    assert.match(alt, describes, `El alt de ${name} debe describir lo visible: ${alt}`);
    assert.ok(existsSync(path.join(ROOT, src)), `Falta ${src}`);
  }
});

// ---------------------------------------------------------------------------
// Respuestas HTTP reales de los archivos servidos
// ---------------------------------------------------------------------------
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' };

async function startStaticServer() {
  const server = createServer((req, res) => {
    const requested = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, requested === '/' ? 'index.html' : requested);
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('todas las fotografías de assets se usan como material ilustrativo', () => {
  const photos = readdirSync(path.join(ROOT, 'assets')).filter((file) => /\.jpe?g$/i.test(file));
  assert.ok(photos.length >= 9);
  // La flota y las experiencias usan ahora las fotografías nuevas. hero-boat.jpg
  // y ensenada-coast.jpg quedan retiradas como marcadores de posición: se
  // conservan en disco y no deben reutilizarse.
  const retired = new Set(['hero-boat.jpg', 'ensenada-coast.jpg']);
  for (const photo of retired) {
    assert.ok(photos.includes(photo), `La fotografía retirada ${photo} debe conservarse en disco`);
  }
  const references = html + css;
  for (const photo of photos) {
    if (retired.has(photo)) {
      assert.doesNotMatch(
        references,
        new RegExp(`assets/${photo.replace(/\./g, '\\.')}`),
        `La fotografía retirada assets/${photo} no debe reutilizarse`,
      );
      continue;
    }
    assert.ok(references.includes(`assets/${photo}`), `La fotografía assets/${photo} no se usa`);
  }
});

test('el sitio y sus assets responden 200 desde un servidor estático local', async () => {
  const assets = new Set([
    ...[...html.matchAll(/src="(assets\/[^"]+)"/g)].map((m) => m[1]),
    ...[...css.matchAll(/url\('(assets\/[^']+)'\)/g)].map((m) => m[1]),
  ]);
  assert.ok(assets.size >= 8, 'Deben referenciarse las fotografías del mockup');

  const { server, base } = await startStaticServer();
  try {
    for (const file of ['/', 'styles.css', 'script.js', ...assets]) {
      const response = await fetch(file === '/' ? base + '/' : base + '/' + file);
      assert.equal(response.status, 200, `${file} no respondió 200`);
      assert.ok(
        response.headers.get('content-type')?.startsWith(/\.(?:jpe?g|png)$/i.test(file) ? 'image/' : 'text/'),
        file,
      );
      if (file === '/' || file === 'styles.css' || file === 'script.js') {
        const served = await response.text();
        const expected = file === '/' ? html : file === 'styles.css' ? css : script;
        assert.equal(served, expected, `${file} servido no coincide con disco`);
      } else {
        await response.arrayBuffer();
      }
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('el HTML servido ya no muestra Datos de la salida ni el aviso técnico', async () => {
  const { server, base } = await startStaticServer();
  try {
    const response = await fetch(base + '/');
    assert.equal(response.status, 200, 'El HTML no respondió 200');
    const served = await response.text();
    assert.equal(served, html, 'El HTML servido debe coincidir con index.html en disco');

    const reserve = sectionFrom(served, 'reserva');
    assert.doesNotMatch(reserve, /Datos de la salida/i, 'El bloque Datos de la salida sigue servido');
    assert.doesNotMatch(
      reserve,
      /El formulario de demostración se activa cuando JavaScript termina de cargar/i,
      'El aviso técnico de carga de JavaScript sigue servido',
    );
    assert.doesNotMatch(reserve, /no termina de cargar/i, 'El texto técnico de respaldo sigue servido');
    assert.doesNotMatch(reserve, /class="booking"/, 'La tarjeta lateral de datos sigue servida');

    const detailsTag = reserve.match(/<details[^>]*id="reserva-formulario"[^>]*>/)?.[0];
    assert.ok(detailsTag, 'El simulador plegable no está servido');
    assert.doesNotMatch(detailsTag, /\bopen\b/, 'El simulador servido debe iniciar cerrado');
    assert.match(reserve, /<summary>Simular una salida<\/summary>/, 'Falta el nombre Simular una salida');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('el logotipo nuevo se sirve íntegro y con transparencia desde el servidor local', async () => {
  const src = 'assets/nuevas/logo.png';
  assert.equal(
    (html.match(/src="assets\/nuevas\/logo\.png"/g) || []).length,
    2,
    'La cabecera y el pie deben referenciar el mismo logotipo',
  );
  const file = readFileSync(path.join(ROOT, src));
  assert.equal(file[25], 6, 'El PNG debe conservar canal alfa (RGBA) en su cabecera');

  const { server, base } = await startStaticServer();
  try {
    const page = await fetch(base + '/');
    assert.equal(page.status, 200, 'El HTML no respondió 200');
    const served = await page.text();
    assert.equal(
      (served.match(/src="assets\/nuevas\/logo\.png"/g) || []).length,
      2,
      'El HTML servido debe referenciar el logotipo en cabecera y pie',
    );

    const response = await fetch(base + '/' + src);
    assert.equal(response.status, 200, 'El logotipo no respondió 200');
    assert.equal(response.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, file, 'El PNG servido debe ser idéntico al archivo local');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ---------------------------------------------------------------------------
// Comportamiento del script en un DOM mínimo (sin navegador disponible)
// ---------------------------------------------------------------------------
function makeHarness({ boot = true, failFormListener = false } = {}) {
  const network = [];
  const docListeners = new Map();

  const makeEl = (init = {}) => {
    const attrs = { ...(init.attrs || {}) };
    const classes = new Set(init.classes || []);
    const listeners = new Map();
    const el = {
      attrs,
      value: init.value ?? '',
      textContent: init.textContent ?? '',
      options: init.options || [],
      open: Boolean(init.open),
      focused: false,
      classList: {
        add: (...names) => names.forEach((name) => classes.add(name)),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
        contains: (name) => classes.has(name),
        toggle: (name, force) => {
          const on = force === undefined ? !classes.has(name) : Boolean(force);
          if (on) classes.add(name);
          else classes.delete(name);
          return on;
        },
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
      },
      setAttribute(name, value) {
        attrs[name] = String(value);
      },
      removeAttribute(name) {
        delete attrs[name];
      },
      hasAttribute(name) {
        return Object.prototype.hasOwnProperty.call(attrs, name);
      },
      addEventListener(type, handler) {
        if (init.failAddEventListener === type) {
          throw new Error('fallo simulado al registrar ' + type);
        }
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(handler);
      },
      dispatch(type, init = {}) {
        const event = {
          type,
          target: el,
          defaultPrevented: false,
          preventDefault() {
            this.defaultPrevented = true;
          },
          ...init,
        };
        for (const handler of listeners.get(type) || []) handler(event);
        return event;
      },
      focus() {
        this.focused = true;
      },
    };
    let hiddenValue = Boolean(init.hidden);
    Object.defineProperty(el, 'hidden', {
      get() {
        return hiddenValue;
      },
      set(value) {
        hiddenValue = Boolean(value);
        if (init.onHiddenChange) init.onHiddenChange(hiddenValue, listeners);
      },
    });
    return el;
  };

  const toggle = makeEl({
    attrs: { id: 'menu-toggle', 'aria-expanded': 'false', 'aria-label': 'Abrir menú' },
  });
  const nav = makeEl({ attrs: { id: 'menu-principal' } });
  const navLinks = ['#inicio', '#experiencias', '#flota', '#galeria', '#nosotros'].map((href) =>
    makeEl({ attrs: { href } }),
  );
  const select = makeEl({
    attrs: { id: 'experiencia', disabled: '' },
    value: '',
    options: [
      { value: '', textContent: 'Elige una experiencia' },
      { value: 'pesca', textContent: 'Pesca deportiva' },
      { value: 'ballenas', textContent: 'Avistamiento de ballenas' },
      { value: 'bahia', textContent: 'Paseo por la bahía' },
    ],
  });
  const date = makeEl({ attrs: { id: 'fecha', type: 'date', disabled: '' } });
  const people = makeEl({ attrs: { id: 'personas', disabled: '' } });
  const form = makeEl({
    attrs: { id: 'form-reserva' },
    hidden: true,
    failAddEventListener: failFormListener ? 'submit' : null,
    onHiddenChange(value, listeners) {
      if (value === false) {
        form.submitListenersAtShow = (listeners.get('submit') || []).length;
      }
    },
  });
  const simulator = makeEl({ attrs: { id: 'reserva-formulario' }, open: false });
  const focusSelect = select.focus.bind(select);
  select.focus = function (options) {
    select.simulatorOpenAtFocus = simulator.open;
    focusSelect(options);
  };
  const submit = makeEl({ attrs: { id: 'reserva-submit', type: 'submit', disabled: '' } });
  const fallback = makeEl({ attrs: { id: 'reserva-aviso' }, hidden: false });
  const result = makeEl({ attrs: { id: 'resultado', role: 'status' }, hidden: true });
  const summary = {
    experience: makeEl({ attrs: { id: 'resumen-experiencia' }, textContent: '—' }),
    date: makeEl({ attrs: { id: 'resumen-fecha' }, textContent: '—' }),
    people: makeEl({ attrs: { id: 'resumen-personas' }, textContent: '—' }),
  };
  const errors = {
    experiencia: makeEl({ attrs: { id: 'error-experiencia' }, hidden: true }),
    fecha: makeEl({ attrs: { id: 'error-fecha' }, hidden: true }),
    personas: makeEl({ attrs: { id: 'error-personas' }, hidden: true }),
  };
  const note = makeEl({ attrs: { id: 'reserva-eleccion' }, hidden: true, textContent: 'Cambia la experiencia aquí.' });
  const cards = ['pesca', 'ballenas', 'bahia'].map((value) =>
    makeEl({ attrs: { 'data-experiencia': value } }),
  );

  const byId = new Map([
    ['menu-toggle', toggle],
    ['menu-principal', nav],
    ['experiencia', select],
    ['fecha', date],
    ['personas', people],
    ['form-reserva', form],
    ['reserva-formulario', simulator],
    ['reserva-submit', submit],
    ['reserva-aviso', fallback],
    ['resultado', result],
    ['resumen-experiencia', summary.experience],
    ['resumen-fecha', summary.date],
    ['resumen-personas', summary.people],
    ['error-experiencia', errors.experiencia],
    ['error-fecha', errors.fecha],
    ['error-personas', errors.personas],
    ['reserva-eleccion', note],
  ]);

  const document = {
    documentElement: makeEl(),
    getElementById: (id) => byId.get(id) || null,
    querySelectorAll: (selector) => {
      if (selector === '.site-nav a') return navLinks;
      if (selector === '[data-experiencia]') return cards;
      return [];
    },
    querySelector: () => null,
    addEventListener(type, handler) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(handler);
    },
    dispatch(type, init = {}) {
      const event = { type, target: document, preventDefault() {}, ...init };
      for (const handler of docListeners.get(type) || []) handler(event);
      return event;
    },
  };

  const context = vm.createContext({
    document,
    window: { location: { hash: '' } },
    console,
    Date,
    setTimeout,
    clearTimeout,
    navigator: {
      sendBeacon() {
        network.push('sendBeacon');
        return true;
      },
    },
    fetch() {
      network.push('fetch');
      throw new Error('red bloqueada en la prueba');
    },
    XMLHttpRequest: function XMLHttpRequest() {
      network.push('XMLHttpRequest');
    },
    localStorage: {
      getItem: () => (network.push('localStorage.getItem'), null),
      setItem: () => network.push('localStorage.setItem'),
    },
    sessionStorage: {
      getItem: () => (network.push('sessionStorage.getItem'), null),
      setItem: () => network.push('sessionStorage.setItem'),
    },
  });
  let bootError = null;
  if (boot) {
    try {
      vm.runInContext(script, context, { filename: 'script.js' });
    } catch (error) {
      if (!failFormListener) throw error;
      bootError = error;
    }
  }
  return {
    toggle,
    nav,
    navLinks,
    select,
    date,
    people,
    form,
    simulator,
    submit,
    fallback,
    result,
    summary,
    errors,
    note,
    cards,
    network,
    document,
    bootError,
  };
}

function futureDate(days = 20) {
  const value = new Date();
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() + days);
  const iso = [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0'),
  ].join('-');
  const label = [
    String(value.getDate()).padStart(2, '0'),
    String(value.getMonth() + 1).padStart(2, '0'),
    value.getFullYear(),
  ].join('/');
  return { iso, label };
}

test('el script activa JS y no usa red ni almacenamiento', () => {
  const h = makeHarness();
  assert.ok(h.document.documentElement.classList.contains('js'));
  assert.equal(h.network.length, 0);
  assert.doesNotMatch(script, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB/);
});

test('sin arranque de JS el formulario sigue cerrado y sin datos', () => {
  const h = makeHarness({ boot: false });
  assert.equal(h.simulator.open, false, 'El simulador debe seguir plegado sin JS');
  assert.equal(h.form.hidden, true);
  assert.equal(h.fallback.hidden, false);
  assert.equal(h.note.hidden, true);
  for (const control of [h.select, h.date, h.people, h.submit]) {
    assert.ok(control.getAttribute('disabled') !== null, 'Los controles deben seguir deshabilitados');
  }
  assert.equal(h.form.submitListenersAtShow, undefined);
  assert.equal(h.network.length, 0);
});

test('un arranque incompleto deja el formulario cerrado', () => {
  const h = makeHarness({ failFormListener: true });
  assert.ok(h.bootError instanceof Error, 'Debe exponerse el fallo simulado de arranque');
  assert.equal(h.simulator.open, false, 'El simulador debe seguir plegado si JS no completa el arranque');
  assert.equal(h.form.hidden, true);
  assert.equal(h.fallback.hidden, false);
  assert.equal(h.note.hidden, true);
  for (const control of [h.select, h.date, h.people, h.submit]) {
    assert.ok(control.getAttribute('disabled') !== null, 'Los controles deben seguir deshabilitados');
  }
  assert.equal(h.form.submitListenersAtShow, undefined);
  assert.equal(h.network.length, 0);
});

test('el formulario se abre solo después de instalar la prevención de envío', () => {
  const h = makeHarness();
  assert.equal(h.simulator.open, false, 'El simulador debe iniciar plegado');
  assert.equal(h.form.hidden, false);
  assert.ok(h.form.submitListenersAtShow > 0, 'El listener submit debe existir antes de mostrar el formulario');
  for (const control of [h.select, h.date, h.people, h.submit]) {
    assert.equal(control.getAttribute('disabled'), null);
  }
  assert.equal(h.fallback.hidden, true);
  assert.equal(h.note.hidden, false);
  assert.equal(h.network.length, 0);
});

test('el menú móvil sincroniza aria-expanded y el panel', () => {
  const h = makeHarness();
  h.toggle.dispatch('click');
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(h.nav.getAttribute('data-open'), 'true');
  h.toggle.dispatch('click');
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(h.nav.getAttribute('data-open'), 'false');
});

test('Escape cierra el menú y devuelve el foco al botón', () => {
  const h = makeHarness();
  h.toggle.dispatch('click');
  h.document.dispatch('keydown', { key: 'Escape' });
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(h.nav.getAttribute('data-open'), 'false');
  assert.ok(h.toggle.focused);
});

test('la navegación conserva el estado activo y cierra el panel', () => {
  const h = makeHarness();
  h.toggle.dispatch('click');
  h.navLinks[2].dispatch('click');
  assert.equal(h.navLinks[2].getAttribute('aria-current'), 'true');
  assert.equal(h.navLinks[0].getAttribute('aria-current'), null);
  assert.equal(h.toggle.getAttribute('aria-expanded'), 'false');
});

test('las tarjetas preseleccionan la experiencia y abren el simulador', () => {
  const h = makeHarness();
  assert.equal(h.simulator.open, false, 'El simulador inicia cerrado');
  h.cards[1].dispatch('click');
  assert.equal(h.simulator.open, true, 'La tarjeta debe abrir el simulador');
  assert.equal(h.select.value, 'ballenas');
  assert.match(h.note.textContent, /ballenas/i);
  assert.equal(
    h.select.simulatorOpenAtFocus,
    true,
    'El simulador debe abrirse antes de mover el foco a la experiencia',
  );
  assert.equal(h.network.length, 0);
});

test('un envío inválido no produce resumen y muestra errores', () => {
  const h = makeHarness();
  const event = h.form.dispatch('submit');
  assert.ok(event.defaultPrevented, 'El envío debe cancelarse en la simulación');
  assert.equal(h.result.hidden, true);
  assert.equal(h.errors.experiencia.hidden, false);
  assert.match(h.errors.experiencia.textContent, /experiencia/i);
  assert.equal(h.select.getAttribute('aria-invalid'), 'true');
  assert.ok(h.select.focused, 'El foco debe ir al primer campo inválido');
  assert.equal(h.network.length, 0);
});

test('valida fecha pasada y capacidad según la experiencia', () => {
  const h = makeHarness();
  h.select.value = 'pesca';
  h.people.value = '2';
  h.date.value = '2000-01-01';
  h.form.dispatch('submit');
  assert.equal(h.result.hidden, true);
  assert.equal(h.errors.fecha.hidden, false);
  assert.match(h.errors.fecha.textContent, /fecha/i);

  h.date.value = futureDate().iso;
  for (const invalid of ['0', '9', 'dos', '']) {
    h.people.value = invalid;
    h.form.dispatch('submit');
    assert.equal(h.result.hidden, true, `"${invalid}" no debe ser una cantidad válida`);
    assert.equal(h.errors.personas.hidden, false);
  }

  h.select.value = 'bahia';
  h.people.value = '8';
  h.form.dispatch('submit');
  assert.equal(h.result.hidden, true, 'El paseo por la bahía admite hasta 6 personas');
  assert.match(h.errors.personas.textContent, /1 y 6/);

  h.people.value = '6';
  h.form.dispatch('submit');
  assert.equal(h.result.hidden, false);
  assert.equal(h.summary.people.textContent, '6');
});

test('un envío válido genera un resumen de simulación accesible', () => {
  const h = makeHarness();
  const when = futureDate();
  h.cards[1].dispatch('click');
  h.date.value = when.iso;
  h.people.value = '8';
  const event = h.form.dispatch('submit');

  assert.equal(h.simulator.open, true, 'El resumen debe mostrarse dentro del simulador abierto');
  assert.ok(event.defaultPrevented);
  assert.equal(h.result.hidden, false);
  assert.equal(h.errors.experiencia.hidden, true);
  assert.equal(h.errors.fecha.hidden, true);
  assert.equal(h.errors.personas.hidden, true);
  assert.equal(h.summary.experience.textContent, 'Avistamiento de ballenas');
  assert.equal(h.summary.date.textContent, when.label);
  assert.equal(h.summary.people.textContent, '8');
  assert.ok(h.result.focused, 'El resumen debe recibir el foco');
  assert.equal(h.network.length, 0);
});

test('un envío inválido posterior borra el resumen anterior', () => {
  const h = makeHarness();
  const when = futureDate();
  h.select.value = 'bahia';
  h.date.value = when.iso;
  h.people.value = '4';
  h.form.dispatch('submit');
  assert.equal(h.result.hidden, false);

  h.date.value = '';
  h.form.dispatch('submit');
  assert.equal(h.result.hidden, true);
  assert.equal(h.summary.experience.textContent, '—');
  assert.equal(h.summary.date.textContent, '—');
  assert.equal(h.summary.people.textContent, '—');
  assert.equal(h.network.length, 0);
});
