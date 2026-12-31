/*
 * Escena 3D de los avatares de ReSí! (corre DENTRO del WebView / iframe, con Three.js r128).
 * JavaScript simple (ES2015): no pasa por Metro ni TypeScript. Después de editarlo: npm run escena
 *
 * La inicia arranque.js con window.ResiEscena(config):
 *   { modelo: 'tomate' | 'mariposa' | 'hornero', gltf: el modelo .glb en base64 (o null para el hornero),
 *     escala: número (crece con la etapa), margen: aire alrededor del modelo,
 *     controles: mostrar barra de zoom y botón de reinicio, circulo: el marco es circular,
 *     reducido: el usuario pidió reducir el movimiento, activa: false = en pausa }
 * Devuelve { ajustar(cambios) }: cambia todo menos el modelo sin volver a crearla. Al marco se adapta sola.
 *
 * Interacciones:
 *   - Arrastrar: gira el avatar.            - Barra fina a la izquierda: agrandar / achicar.
 *   - Tocar: el avatar "salta".             - Botón chiquito: vuelve todo a su estado normal.
 *   - Tomate: 3 toques seguidos lo sacuden y suelta hojitas y tomatitos.
 *   - Mariposa: al tocarla se asusta y vuela rápido.
 *   - Hornero: al tocarlo vuela alrededor de su casita de barro y vuelve.
 */
window.ResiEscena = function (C) {
  'use strict';
  var estado = document.getElementById('status');

  function avisar(tipo, extra) {
    try {
      var msg = JSON.stringify(Object.assign({ type: tipo }, extra || {}));
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
      else if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
    } catch (_) {}
  }
  function error(msg) {
    if (estado) estado.textContent = '3D';
    avisar('error', { message: String(msg) });
  }
  window.onerror = function (msg, url, linea) { error(msg + ' (L' + linea + ')'); };
  if (!window.THREE) { error('No cargó Three.js'); return; }
  var T = window.THREE;

  // ------------------------------------------------------------------ escena básica
  var ancho = window.innerWidth || 160;
  var alto = window.innerHeight || 160;
  var escena = new T.Scene();
  var camara = new T.PerspectiveCamera(42, ancho / alto, 0.01, 100);
  var DIRECCION = new T.Vector3(0, 0.35, 3.0).normalize();
  camara.position.copy(DIRECCION).multiplyScalar(3);
  camara.lookAt(0, 0, 0);

  var render = new T.WebGLRenderer({ antialias: true, alpha: true });
  render.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  render.setSize(ancho, alto);
  render.outputEncoding = T.sRGBEncoding;
  document.body.appendChild(render.domElement);

  escena.add(new T.HemisphereLight(0xffffff, 0x888888, 1.4));
  var luz = new T.DirectionalLight(0xffffff, 1.6);
  luz.position.set(3, 4, 5);
  escena.add(luz);
  var contraluz = new T.DirectionalLight(0xffffff, 0.8);
  contraluz.position.set(-3, 2, -4);
  escena.add(contraluz);

  // pivot: giro del usuario y vaivén. contenido: el avatar normalizado y centrado.
  var pivot = new T.Group();
  escena.add(pivot);
  var mezclador = null;
  var reloj = new T.Clock();
  var tiempo = 0;
  var medidas = null; // tamaño y centro originales del avatar, y su radio y media altura con escala 1
  var distanciaBase = 3;
  var zoom = 1;
  var pulso = 0;
  var listo = false;

  // estado propio de cada avatar
  var planta = { tomates: null, hojas: null, particulas: [], suelo: 0, altura: 1, sacudida: 0, sacudidas: 0 };
  var voladora = { obj: null, casa: new T.Vector3(), vuelo: -1, duracion: 2.6, radio: 0.6 };
  var pajaro = null;

  // Los colores se escriben en sRGB (como en el diseño) y se pasan a lineal: si no, con la salida sRGB se ven lavados
  function mat(color, extra) {
    var c = new T.Color(color);
    c.convertSRGBToLinear();
    return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85, metalness: 0 }, extra || {}));
  }

  // ------------------------------------------------------------------ maceta para la tomatera
  function crearMaceta(alturaPlanta, anchoPlanta) {
    var g = new T.Group();
    var h = alturaPlanta * 0.26;
    var rArriba = Math.max(anchoPlanta * 0.2, alturaPlanta * 0.16);
    var rAbajo = rArriba * 0.72;
    var barro = mat('#C1663C', { roughness: 0.9 });
    var cuerpo = new T.Mesh(new T.CylinderGeometry(rArriba, rAbajo, h, 48, 1, true), barro);
    cuerpo.material.side = T.DoubleSide;
    cuerpo.position.y = h / 2;
    g.add(cuerpo);
    var borde = new T.Mesh(new T.TorusGeometry(rArriba * 1.02, h * 0.09, 14, 48), mat('#A9532F'));
    borde.rotation.x = Math.PI / 2;
    borde.position.y = h;
    g.add(borde);
    var franja = new T.Mesh(new T.CylinderGeometry(rArriba * 1.04, rArriba * 0.98, h * 0.22, 48, 1, true), mat('#A9532F'));
    franja.material.side = T.DoubleSide;
    franja.position.y = h * 0.86;
    g.add(franja);
    var tierra = new T.Mesh(new T.CircleGeometry(rArriba * 0.97, 40), mat('#4A3222', { roughness: 1 }));
    tierra.rotation.x = -Math.PI / 2;
    tierra.position.y = h * 0.9;
    g.add(tierra);
    var fondo = new T.Mesh(new T.CircleGeometry(rAbajo, 40), barro);
    fondo.rotation.x = Math.PI / 2;
    g.add(fondo);
    g.userData.altura = h;
    return g;
  }

  // ------------------------------------------------------------------ hornero y su casita de barro
  function crearHornero() {
    var raiz = new T.Group();

    // poste de madera
    var madera = mat('#6B4A2B', { roughness: 0.95 });
    var poste = new T.Mesh(new T.CylinderGeometry(0.07, 0.085, 0.9, 16), madera);
    poste.position.y = 0.45;
    raiz.add(poste);
    var rama = new T.Mesh(new T.CylinderGeometry(0.035, 0.045, 0.55, 10), madera);
    rama.rotation.z = Math.PI / 2.6;
    rama.position.set(0.22, 0.72, 0.05);
    raiz.add(rama);

    // la casita: horno de barro con forma de cúpula y entrada lateral
    var casa = new T.Group();
    casa.position.y = 0.9;
    raiz.add(casa);
    var barro = mat('#B87A43', { roughness: 1 });
    var geo = new T.SphereGeometry(0.42, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.5);
    var pos = geo.attributes.position;
    var v = new T.Vector3();
    for (var i = 0; i < pos.count; i++) {
      // textura de barro: pequeñas irregularidades
      v.fromBufferAttribute(pos, i);
      var n = 1 + (Math.sin(v.x * 37) * Math.cos(v.z * 41) + Math.sin(v.y * 53)) * 0.018;
      pos.setXYZ(i, v.x * n, v.y * n * 1.12, v.z * n * 0.92); // cúpula alta, como un horno
    }
    geo.computeVertexNormals();
    var cupula = new T.Mesh(geo, barro);
    cupula.position.y = 0.02;
    casa.add(cupula);
    var base = new T.Mesh(new T.CylinderGeometry(0.4, 0.33, 0.07, 40), mat('#9E6534', { roughness: 1 }));
    base.position.y = -0.015;
    casa.add(base);
    // entrada en arco (mirando hacia la cámara, un poco de costado)
    var entrada = new T.Group();
    entrada.position.set(0.19, 0.15, 0.31);
    entrada.rotation.set(-0.15, 0.55, 0);
    var hueco = new T.Mesh(new T.CircleGeometry(0.11, 32), mat('#1E1008', { roughness: 1 }));
    hueco.scale.set(0.8, 1.2, 1);
    entrada.add(hueco);
    var labio = new T.Mesh(new T.TorusGeometry(0.11, 0.028, 10, 32), mat('#9A6131'));
    labio.scale.set(0.8, 1.2, 1);
    entrada.add(labio);
    casa.add(entrada);

    // el pájaro
    var ave = new T.Group();
    var plumaje = mat('#9C5B2E');
    var panza = mat('#DDB78B');
    var garganta = mat('#F3E7D3');
    var gris = mat('#3B3532', { roughness: 0.6 });

    var cuerpo = new T.Mesh(new T.SphereGeometry(0.13, 24, 18), plumaje);
    cuerpo.scale.set(1.35, 0.95, 0.95);
    ave.add(cuerpo);
    var vientre = new T.Mesh(new T.SphereGeometry(0.115, 20, 16), panza);
    vientre.scale.set(1.15, 0.85, 0.9);
    vientre.position.set(0.03, -0.035, 0);
    ave.add(vientre);

    var cabeza = new T.Group();
    cabeza.position.set(0.15, 0.1, 0);
    ave.add(cabeza);
    cabeza.add(new T.Mesh(new T.SphereGeometry(0.08, 20, 16), plumaje));
    var cuello = new T.Mesh(new T.SphereGeometry(0.06, 16, 12), garganta);
    cuello.position.set(0.035, -0.035, 0);
    cabeza.add(cuello);
    var pico = new T.Mesh(new T.ConeGeometry(0.018, 0.1, 10), gris);
    pico.rotation.z = -Math.PI / 2 - 0.15;
    pico.position.set(0.12, -0.01, 0);
    cabeza.add(pico);
    [-1, 1].forEach(function (lado) {
      var ojo = new T.Mesh(new T.SphereGeometry(0.014, 10, 8), mat('#120B07', { roughness: 0.2 }));
      ojo.position.set(0.05, 0.022, 0.058 * lado);
      cabeza.add(ojo);
      var ceja = new T.Mesh(new T.BoxGeometry(0.05, 0.008, 0.01), garganta);
      ceja.position.set(0.045, 0.045, 0.06 * lado);
      ceja.rotation.z = -0.15;
      cabeza.add(ceja);
    });

    var cola = new T.Mesh(new T.BoxGeometry(0.17, 0.018, 0.08), mat('#B5652F'));
    cola.position.set(-0.2, 0.02, 0);
    cola.rotation.z = 0.35;
    ave.add(cola);

    var alas = [];
    [-1, 1].forEach(function (lado) {
      var hombro = new T.Group();
      hombro.position.set(0.02, 0.05, 0.1 * lado);
      var ala = new T.Mesh(new T.SphereGeometry(0.1, 16, 10), mat('#7E4723'));
      ala.scale.set(1.3, 0.25, 0.75);
      ala.position.set(-0.05, 0, 0.055 * lado);
      hombro.add(ala);
      hombro.userData.lado = lado;
      ave.add(hombro);
      alas.push(hombro);
    });
    var patas = [];
    [-1, 1].forEach(function (lado) {
      var pata = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.1, 6), gris);
      pata.position.set(0.02, -0.15, 0.04 * lado);
      ave.add(pata);
      patas.push(pata);
    });

    // posado sobre la cúpula
    var posado = new T.Vector3(-0.06, 0.9 + 0.02 + 0.42 * 1.12 + 0.13, 0.02); // sobre la punta de la cúpula
    ave.position.copy(posado);
    ave.rotation.y = -0.5; // mirando hacia la cámara en 3/4
    raiz.add(ave);

    pajaro = {
      ave: ave, cabeza: cabeza, alas: alas, patas: patas, cola: cola,
      posado: posado, vuelo: -1, duracion: 3.2, proximoGesto: 1.5, gesto: null, gestoT: 0,
    };
    return raiz;
  }

  // ------------------------------------------------------------------ partículas del tomate
  var muestra = new T.Vector3();
  function puntoAlAzar(malla) {
    var p = malla.geometry.attributes.position;
    muestra.fromBufferAttribute(p, Math.floor(Math.random() * p.count)).applyMatrix4(malla.matrixWorld);
    return pivot.worldToLocal(muestra.clone());
  }

  var geoHoja = null;
  function geometriaHoja() {
    if (geoHoja) return geoHoja;
    var s = new T.Shape();
    s.moveTo(0, -1);
    s.quadraticCurveTo(0.65, -0.2, 0, 1);
    s.quadraticCurveTo(-0.65, -0.2, 0, -1);
    geoHoja = new T.ShapeGeometry(s, 8);
    return geoHoja;
  }

  function soltar(tipo, desde) {
    if (planta.particulas.length > 70) return;
    var h = planta.altura;
    var m;
    if (tipo === 'tomate') {
      m = new T.Group();
      var fruto = new T.Mesh(new T.SphereGeometry(h * 0.04, 16, 12), mat('#E03E2A', { roughness: 0.35 }));
      m.add(fruto);
      var caliz = new T.Mesh(new T.ConeGeometry(h * 0.022, h * 0.014, 5), mat('#3E7D2A'));
      caliz.position.y = h * 0.039;
      m.add(caliz);
    } else {
      var verdes = ['#4E8A2E', '#5E9E35', '#3F7426', '#6FAE3E'];
      m = new T.Mesh(geometriaHoja(), mat(verdes[Math.floor(Math.random() * verdes.length)], { side: T.DoubleSide }));
      m.scale.setScalar(h * (0.04 + Math.random() * 0.02));
    }
    m.position.copy(desde);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    pivot.add(m);
    planta.particulas.push({
      m: m,
      tipo: tipo,
      v: new T.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6).multiplyScalar(h * 0.5),
      giro: new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(tipo === 'hoja' ? 8 : 4),
      quieta: false,
      fase: Math.random() * 6,
    });
  }

  function sacudir() {
    planta.sacudida = 1;
    planta.sacudidas++;
    var hojas = 5 + Math.floor(Math.random() * 4);
    for (var i = 0; i < hojas; i++) if (planta.hojas) soltar('hoja', puntoAlAzar(planta.hojas));
    if (planta.tomates) {
      var tomatitos = planta.sacudidas >= 3 ? 6 : 2;
      for (var j = 0; j < tomatitos; j++) soltar('tomate', puntoAlAzar(planta.tomates));
      // a la tercera sacudida se le caen todos los tomates
      if (planta.sacudidas >= 3) planta.tomates.visible = false;
    }
    avisar('sacudida');
  }

  function actualizarParticulas(dt) {
    var g = planta.altura * 2.2;
    planta.particulas.forEach(function (p) {
      if (p.quieta) return;
      if (p.tipo === 'hoja') {
        p.fase += dt * 5;
        p.v.y = Math.max(p.v.y - g * 0.35 * dt, -planta.altura * 0.45); // caen planeando
        p.v.x += Math.sin(p.fase) * planta.altura * 0.6 * dt;
      } else {
        p.v.y -= g * dt;
      }
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.giro.x * dt;
      p.m.rotation.y += p.giro.y * dt;
      p.m.rotation.z += p.giro.z * dt;
      if (p.m.position.y <= planta.suelo) {
        p.m.position.y = planta.suelo;
        if (p.tipo === 'tomate' && Math.abs(p.v.y) > planta.altura * 0.15) {
          p.v.y = -p.v.y * 0.35; // rebota
          p.v.x *= 0.6;
          p.v.z *= 0.6;
        } else {
          p.quieta = true;
          if (p.tipo === 'hoja') p.m.rotation.set(-Math.PI / 2, 0, Math.random() * 6);
        }
      }
    });
  }

  // ------------------------------------------------------------------ vuelos
  function volarMariposa() {
    if (voladora.vuelo >= 0) return;
    voladora.vuelo = 0;
    if (mezclador) mezclador.timeScale = 4; // aletea rápido: se asustó
    avisar('vuelo');
  }

  function actualizarMariposa(dt) {
    if (!voladora.obj) return;
    if (voladora.vuelo < 0) {
      // en reposo: flota apenas
      voladora.obj.position.set(voladora.casa.x, voladora.casa.y + Math.sin(tiempo * 1.6) * voladora.radio * 0.04, voladora.casa.z);
      return;
    }
    voladora.vuelo += dt / voladora.duracion;
    var t = Math.min(voladora.vuelo, 1);
    var r = voladora.radio;
    var ida = Math.sin(t * Math.PI); // 0 → 1 → 0 (sale y vuelve a su lugar)
    var a = t * Math.PI * 4; // dos vueltas rápidas y zigzagueantes
    var p = new T.Vector3(Math.sin(a) * r, Math.sin(a * 1.5) * r * 0.4 + ida * r * 0.4, Math.cos(a) * r * 0.6 - r * 0.2);
    var anterior = voladora.obj.position.clone();
    voladora.obj.position.lerpVectors(voladora.casa, voladora.casa.clone().add(p), ida);
    var dir = voladora.obj.position.clone().sub(anterior);
    if (dir.lengthSq() > 1e-8) voladora.obj.rotation.y = Math.atan2(dir.x, dir.z) - Math.PI / 2;
    if (voladora.vuelo >= 1) {
      voladora.vuelo = -1;
      voladora.obj.position.copy(voladora.casa);
      voladora.obj.rotation.y = 0;
      if (mezclador) mezclador.timeScale = 1;
    }
  }

  function volarPajaro() {
    if (!pajaro || pajaro.vuelo >= 0) return;
    pajaro.vuelo = 0;
    avisar('vuelo');
  }

  function actualizarPajaro(dt) {
    if (!pajaro) return;
    var p = pajaro;
    if (p.vuelo >= 0) {
      p.vuelo += dt / p.duracion;
      var t = Math.min(p.vuelo, 1);
      // despega, da una vuelta alrededor de la casita y aterriza
      var subir = Math.min(1, t * 4);
      var bajar = t > 0.8 ? (t - 0.8) / 0.2 : 0;
      var ang = t * Math.PI * 2;
      var r = 0.75 * Math.sin(Math.min(1, t * 1.25) * Math.PI);
      var destino = new T.Vector3(
        p.posado.x + Math.sin(ang) * r,
        p.posado.y + 0.35 * subir * (1 - bajar) + Math.sin(ang * 2) * 0.06,
        p.posado.z + (Math.cos(ang) - 1) * r * 0.6
      );
      var antes = p.ave.position.clone();
      p.ave.position.copy(destino);
      var dir = destino.clone().sub(antes);
      if (dir.lengthSq() > 1e-8) {
        p.ave.rotation.y = Math.atan2(-dir.z, dir.x);
        p.ave.rotation.z = Math.max(-0.4, Math.min(0.4, dir.y * 25)); // se inclina al subir/bajar
      }
      // aleteo
      var aleteo = Math.sin(tiempo * 28) * 1.1;
      p.alas.forEach(function (a) { a.rotation.x = aleteo * a.userData.lado; });
      p.patas.forEach(function (pt) { pt.rotation.z = 0.9; });
      if (p.vuelo >= 1) {
        p.vuelo = -1;
        p.ave.position.copy(p.posado);
        p.ave.rotation.set(0, -0.5, 0);
        p.alas.forEach(function (a) { a.rotation.x = 0; });
        p.patas.forEach(function (pt) { pt.rotation.z = 0; });
      }
      return;
    }
    // en el nido: respira, mueve la cabeza, picotea y da saltitos
    p.ave.scale.y = 1 + Math.sin(tiempo * 3) * 0.02;
    p.proximoGesto -= dt;
    if (!p.gesto && p.proximoGesto <= 0) {
      var gestos = ['mirar', 'picotear', 'saltito', 'cola'];
      p.gesto = gestos[Math.floor(Math.random() * gestos.length)];
      p.gestoT = 0;
    }
    if (p.gesto) {
      p.gestoT += dt;
      var k = p.gestoT;
      if (p.gesto === 'mirar') {
        p.cabeza.rotation.y = Math.sin(k * 3) * 0.7;
      } else if (p.gesto === 'picotear') {
        p.cabeza.rotation.z = -Math.abs(Math.sin(k * 9)) * 0.6;
      } else if (p.gesto === 'saltito') {
        p.ave.position.y = p.posado.y + Math.abs(Math.sin(k * 7)) * 0.06;
      } else if (p.gesto === 'cola') {
        p.cola.rotation.z = 0.35 + Math.sin(k * 14) * 0.25;
      }
      if (k > 1.1) {
        p.gesto = null;
        p.cabeza.rotation.set(0, 0, 0);
        p.cola.rotation.z = 0.35;
        p.ave.position.y = p.posado.y;
        p.proximoGesto = 1.2 + Math.random() * 2.5;
      }
    }
  }

  // ------------------------------------------------------------------ armar el avatar
  function armar(contenido, animaciones) {
    var envoltura = new T.Group();
    envoltura.add(contenido);

    // la animación mueve el cuerpo (la mariposa aletea y se desplaza): se mide con la pose animada
    if (animaciones && animaciones.length) {
      mezclador = new T.AnimationMixer(contenido);
      animaciones.forEach(function (clip) { mezclador.clipAction(clip).play(); });
      mezclador.update(0.35);
      contenido.updateMatrixWorld(true);
    }

    if (C.modelo === 'tomate') {
      contenido.traverse(function (n) {
        if (!n.isMesh) return;
        if (/tomate_0/i.test(n.name)) planta.tomates = n;
        else if (/tomatera/i.test(n.name)) planta.hojas = n;
      });
      // maceta debajo de la planta
      var caja0 = new T.Box3().setFromObject(contenido);
      var tam0 = new T.Vector3();
      caja0.getSize(tam0);
      var maceta = crearMaceta(tam0.y, Math.min(tam0.x, tam0.z));
      var centro0 = new T.Vector3();
      caja0.getCenter(centro0);
      var hundir = maceta.userData.altura * 0.1;
      maceta.position.set(centro0.x, caja0.min.y - maceta.userData.altura + hundir, centro0.z);
      envoltura.add(maceta);
    }

    // normalizar tamaño y centrar
    var caja = new T.Box3().setFromObject(envoltura);
    var tam = new T.Vector3();
    var centro = new T.Vector3();
    caja.getSize(tam);
    caja.getCenter(centro);
    medidas = { envoltura: envoltura, tam: tam, centro: centro, r: 1, h: 1 };
    pivot.add(envoltura);
    if (C.modelo === 'mariposa') voladora.obj = envoltura;
    escalar();
    medir();
    encuadrar();
    if (estado) estado.style.display = 'none';
    listo = true;
    if (!cuadro) pintar(); // cargó en pausa: igual se tiene que ver
    requestAnimationFrame(function () { avisar('cargada'); }); // ya se ve: la app saca la imagen de espera
  }

  /** Aplica el tamaño según la etapa y ubica lo que depende de él. */
  function escalar() {
    var tam = medidas.tam;
    var centro = medidas.centro;
    var escala = (1.75 * (C.escala || 1)) / (Math.max(tam.x, tam.y, tam.z) || 1);
    medidas.envoltura.scale.setScalar(escala);
    medidas.envoltura.position.set(-centro.x * escala, -centro.y * escala, -centro.z * escala);
    if (C.modelo === 'tomate') {
      planta.suelo = -tam.y * escala / 2 + 0.005;
      planta.altura = tam.y * escala;
    }
    if (C.modelo === 'mariposa') {
      voladora.casa.copy(medidas.envoltura.position);
      voladora.radio = Math.max(tam.x, tam.y, tam.z) * escala * 0.32;
    }
  }

  /** Mide una sola vez el radio horizontal (r) y la media altura (h) reales, recorriendo los vértices. */
  function medir() {
    var r = 0;
    var h = 0;
    var v = new T.Vector3();
    pivot.updateMatrixWorld(true);
    medidas.envoltura.traverse(function (n) {
      var p = n.isMesh && n.geometry && n.geometry.attributes.position;
      if (!p) return;
      for (var i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld);
        r = Math.max(r, Math.sqrt(v.x * v.x + v.z * v.z));
        h = Math.max(h, Math.abs(v.y));
      }
    });
    var k = 0.999 / (C.escala || 1);
    medidas.r = (r || 1) * k;
    medidas.h = (h || 1) * k;
  }

  /**
   * Encuadre automático como cilindro: aleja la cámara lo justo para que el avatar de la etapa 4 entre
   * completo en cualquier ángulo y en cualquier forma de marco. Las etapas anteriores se ven un poco más chicas.
   */
  function encuadrar() {
    var fovV = T.MathUtils.degToRad(camara.fov);
    var fovH = 2 * Math.atan(Math.tan(fovV / 2) * camara.aspect);
    distanciaBase = Math.max(medidas.h / Math.tan(fovV / 2) + medidas.r, medidas.r / Math.sin(fovH / 2)) * (C.margen || 1.06);
    aplicarZoom();
  }

  /** El marco cambió de forma o de tamaño. */
  window.addEventListener('resize', function () {
    // con la pantalla oculta puede medir 0: se espera a la medida real
    if (!window.innerWidth || !window.innerHeight) return;
    camara.aspect = window.innerWidth / window.innerHeight;
    camara.updateProjectionMatrix();
    render.setSize(window.innerWidth, window.innerHeight);
    if (!listo) return;
    encuadrar();
    pintar(); // cambiar el tamaño borra el dibujo
  });

  function aplicarZoom() {
    var d = distanciaBase * zoom;
    camara.position.copy(DIRECCION).multiplyScalar(d);
    camara.near = d / 100;
    camara.far = d * 6;
    camara.updateProjectionMatrix();
    camara.lookAt(0, 0, 0);
  }

  if (C.modelo === 'hornero') {
    armar(crearHornero(), null);
  } else {
    if (!T.GLTFLoader) { error('No cargó GLTFLoader'); return; }
    // el .glb llega en base64: se decodifica a ArrayBuffer (GLTFLoader.parse acepta binario .glb)
    var crudo = atob(C.gltf);
    var bytes = new Uint8Array(crudo.length);
    for (var i = 0; i < crudo.length; i++) bytes[i] = crudo.charCodeAt(i);
    new T.GLTFLoader().parse(
      bytes.buffer,
      '',
      function (gltf) { armar(gltf.scene, gltf.animations); },
      function (e) { error((e && e.message) || e || 'Error leyendo el modelo'); }
    );
  }

  // ------------------------------------------------------------------ controles: zoom y reinicio
  var ZOOM_MIN = 0.55; // más cerca = avatar más grande
  var ZOOM_MAX = 1.7;
  var barra = null;
  var perilla = null;

  function posicionPerilla() {
    if (!perilla) return;
    var p = (zoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN); // 0 arriba (grande) … 1 abajo (chico)
    perilla.style.top = (p * 100) + '%';
  }

  function crearControles() {
    var zona = document.createElement('div');
    zona.className = 'zona';
    zona.setAttribute('aria-label', 'Agrandar o achicar el avatar');
    barra = document.createElement('div');
    barra.className = 'linea';
    perilla = document.createElement('div');
    perilla.className = 'perilla';
    zona.appendChild(barra);
    zona.appendChild(perilla);
    document.body.appendChild(zona);
    posicionPerilla();

    var arrastrando = false;
    function mover(e) {
      var r = zona.getBoundingClientRect();
      var p = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      zoom = ZOOM_MIN + p * (ZOOM_MAX - ZOOM_MIN);
      posicionPerilla();
      aplicarZoom();
    }
    zona.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      arrastrando = true;
      zona.classList.add('activa');
      try { zona.setPointerCapture(e.pointerId); } catch (_) {}
      mover(e);
    });
    zona.addEventListener('pointermove', function (e) { if (arrastrando) { e.stopPropagation(); mover(e); } });
    function soltarZona(e) { arrastrando = false; zona.classList.remove('activa'); if (e) e.stopPropagation(); }
    zona.addEventListener('pointerup', soltarZona);
    zona.addEventListener('pointercancel', soltarZona);

    var boton = document.createElement('button');
    boton.className = 'reinicio';
    boton.setAttribute('aria-label', 'Volver el avatar a su estado normal');
    boton.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0A2F22" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';
    boton.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    boton.addEventListener('click', function (e) { e.stopPropagation(); reiniciar(); });
    document.body.appendChild(boton);
  }

  function reiniciar() {
    zoom = 1;
    posicionPerilla();
    aplicarZoom();
    pivot.rotation.set(0, 0, 0);
    planta.particulas.forEach(function (p) { pivot.remove(p.m); });
    planta.particulas = [];
    planta.sacudidas = 0;
    planta.sacudida = 0;
    if (planta.tomates) planta.tomates.visible = true;
    if (voladora.obj && voladora.vuelo >= 0) { voladora.vuelo = 1; }
    if (pajaro && pajaro.vuelo >= 0) { pajaro.vuelo = 1; }
    avisar('reinicio');
  }

  /** Los controles existen siempre; estilo.css los muestra y los ubica según estas clases. */
  function acomodarControles() {
    document.body.classList.toggle('con-controles', !!C.controles);
    document.body.classList.toggle('circulo', !!C.circulo);
  }
  crearControles();
  acomodarControles();

  // ------------------------------------------------------------------ gestos sobre el avatar
  var arrastrando = false;
  var movio = false;
  var prevX = 0;
  var prevY = 0;
  var velY = 0;
  var toques = [];
  var dom = render.domElement;

  dom.addEventListener('pointerdown', function (e) {
    arrastrando = true; movio = false; prevX = e.clientX; prevY = e.clientY;
  });
  window.addEventListener('pointermove', function (e) {
    if (!arrastrando) return;
    var dx = e.clientX - prevX;
    var dy = e.clientY - prevY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) movio = true;
    prevX = e.clientX; prevY = e.clientY;
    velY = dx * 0.014;
    pivot.rotation.y += dx * 0.014;
    pivot.rotation.x = Math.max(-0.9, Math.min(0.9, pivot.rotation.x + dy * 0.01));
  });
  window.addEventListener('pointerup', function () {
    if (arrastrando && !movio && listo) tocar();
    arrastrando = false;
  });

  function tocar() {
    var ahora = performance.now();
    toques = toques.filter(function (t) { return ahora - t < 1200; });
    toques.push(ahora);
    if (C.modelo === 'mariposa') volarMariposa();
    else if (C.modelo === 'hornero') volarPajaro();
    else if (C.modelo === 'tomate' && toques.length >= 3) { sacudir(); toques = []; }
    else pulso = 1;
    avisar('tap');
  }

  // ------------------------------------------------------------------ bucle de animación
  var cuadro = 0; // próximo cuadro pedido (0 = en pausa)
  function pintar() { render.render(escena, camara); }

  /** En pausa no se pide ningún cuadro: queda la última imagen y no gasta batería. */
  function pausarORetomar() {
    if (C.activa === false) {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
    } else if (!cuadro) {
      reloj.getDelta(); // el tiempo en pausa no cuenta
      cuadro = requestAnimationFrame(animar);
    }
  }

  function animar() {
    cuadro = requestAnimationFrame(animar);
    var dt = Math.min(reloj.getDelta(), 0.05);
    tiempo += dt;
    if (mezclador) mezclador.update(dt * (C.modelo === 'mariposa' && voladora.vuelo < 0 ? 0.7 : 1));

    if (!arrastrando) {
      if (Math.abs(velY) > 0.002) {
        pivot.rotation.y += velY; // inercia después de arrastrar
        velY *= 0.92;
      } else {
        velY = 0;
        var objetivo = Math.sin(tiempo * 0.8) * (C.reducido ? 0 : 0.35); // vaivén suave alrededor de la mejor pose
        var dif = Math.atan2(Math.sin(objetivo - pivot.rotation.y), Math.cos(objetivo - pivot.rotation.y));
        pivot.rotation.y += dif * 0.04;
        pivot.rotation.x += (0 - pivot.rotation.x) * 0.04;
      }
    }

    if (planta.sacudida > 0) {
      planta.sacudida = Math.max(0, planta.sacudida - dt * 1.2);
      pivot.rotation.z = Math.sin(tiempo * 38) * 0.11 * planta.sacudida;
    } else if (C.modelo === 'tomate') {
      pivot.rotation.z = 0;
    }
    if (planta.particulas.length) actualizarParticulas(dt);
    actualizarMariposa(dt);
    actualizarPajaro(dt);

    if (pulso > 0) {
      pulso = Math.max(0, pulso - dt * 2.5);
      pivot.scale.setScalar(1 + Math.sin(pulso * Math.PI) * 0.08);
    } else {
      pivot.scale.setScalar(1);
    }
    pintar();
  }

  pausarORetomar();

  return {
    ajustar: function (cambios) {
      var escalaAnterior = C.escala;
      Object.assign(C, cambios);
      acomodarControles();
      if (listo) {
        if (C.escala !== escalaAnterior) escalar();
        encuadrar();
        if (C.activa === false) pintar();
      }
      pausarORetomar();
    },
  };
};
