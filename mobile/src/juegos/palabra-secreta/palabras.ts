/**
 * Diccionario de "Palabra Secreta" — lista PROPIA de Re Sí, armada a mano para este proyecto.
 * No es una copia de la lista de ningún otro juego: son palabras comunes del español
 * (las palabras sueltas del idioma no tienen dueño), elegidas para chicos en edad escolar.
 *
 * Reglas de la lista:
 * - Exactamente 5 letras, sin tildes (las tildes no cuentan en el juego). La Ñ sí es una letra.
 * - SOLUCIONES: palabras que pueden salir como secreta (sustantivos, adjetivos e infinitivos conocidos).
 * - EXTRA: palabras que se aceptan como intento pero no salen como secreta (plurales, verbos conjugados…).
 * Para sumar palabras agregalas acá y corré `npm run test:juegos` (verifica largo y repetidas).
 */

export const SOLUCIONES: readonly string[] = `
abeja abril acero actor adobe aguja ahora aldea alero aleta altar amigo andar angel animo antes apodo
arado araña arbol arena arete armar arroz asado atlas atomo audio avena avion ayuda
bahia baile bajar balde banco banda barco barro bello besar bolsa borde brazo brisa broma bruma bueno
burro buzon
cable cabra cacao cajon calma calor campo canal canoa canto carne carta casco causa cebra cerca cerdo
cerro chico ciclo cielo cinta cisne claro clase clave clima cobre color comer coral corto costa crear
creer crema cueva curso
danza dardo datos deber dicha dicho disco doble donar drama ducha dueño dulce durar
enero entre epoca error estar etapa exito extra
facil falda fango farol fauna favor feliz feria fibra ficha fideo firma flaco flora flota fluir fondo
forma fruta fuego fuera
gafas galgo gallo ganar garra genio gente globo gorra gorro grado grano grave grito grupo gusto
haber habil hacer hacha hasta hielo himno hogar hongo honor horno hotel hueso huevo humor
icono ideal igual
jabon jarra jaula joven jugar julio junio junto justo
kayak koala
labio lapiz largo lavar leche legal lejos lento leona letra libre libro lider limon linea litro llama
llave lleno local lucha lugar lunar lunes
madre magia mango manta marca marea marzo mayor medio mejor melon menta metal metro miedo mitad molde
monte mosca motor mover mucho mundo museo musgo
nacer nadar nariz nieve nieto nivel noble noche norte nuevo nueve nunca
ocaso oeste oliva olivo opera orden oreja oruga otoño oveja oxido
padre pagar palma palta panal panda papel parar pared parte pasar paseo pasto patio pausa pecho pedal
pedir peine perla perro pesca piano pieza pinta pista pizza placa plano plata plato playa plaza plomo
pluma poder poema poeta polen pollo polvo poner prado prisa pulpo punto
queso
radio rampa rasgo raton razon recto regla reino reloj remar resto riego ritmo robot roble rodar ronda
rueda ruido rumbo rural
sabio sabor sacar salir salsa salto salud santo secar sello selva senda señal señor serio siglo silla
sitio sobre solar sonar suave subir sucio sudor suelo sueño sumar surco
tabla tacho tango tarde tarea tarro tarta techo tecla tejer temor tenis texto tibio tigre tinta tirar
tocar tomar total trapo trato tribu trigo trono trozo truco tunel
union untar usado
vacio valle valor vapor vejez veloz venta verbo verde verso viaje viejo vigor villa vista vivir vocal
volar votar vuelo
yerba yegua yogur
zanja zorro zurdo
`
  .split(/\s+/)
  .filter(Boolean);

/** Sustantivos de 4 letras: se aceptan sus plurales (+s) como intento. */
const SUSTANTIVOS_4 = `
bola boca bota caja cama cara casa codo cola copa dado dedo foca foto gato gota hada hilo hoja idea isla
jugo kilo lado lago lana lata lima lobo loro luna mano mapa mesa mina mono moto muro nido nota nube nudo
onda palo pala pato pera pico piso pozo puma rama rana rata rayo roca ropa rosa ruta saco sala sapo seda
seta sopa tapa taza tela tiza toro tubo vaca vaso vela vino yate yema zona
`
  .split(/\s+/)
  .filter(Boolean);

/** Otras palabras válidas como intento (conjugaciones, plurales irregulares y palabras menos comunes). */
const OTRAS = `
ayudo ayuda bailo baila busco busca canto canta cuido cuida grito grita junta llamo llevo lleva
llego llega logro logra mando manda pinto salto salta paseo pasea corro corre vendo vende barre rompo
rompe parto sufro sufre cubro cubre
peces luces voces panes mares soles redes meses leyes reyes
aereo agudo alado album ancho apoyo arcos aroma asilo atras avaro bambu barba bicho brujo bruto bulto
cacho caldo calle canje caqui carga cesto chapa chile cifra circo citar civil clavo cofre
corte cosas costo cruce cuero cueva culto dicen digno domar dosis dudas echar ellas ellos envio fecha
feroz final flaca flaco floja flojo forro fresa gasto grasa guapo guiar guion hacia hecho
helio hojas horas huevo ideas islas jamas jefes joyas juego jugos lapso lazos lecho lenta letal lleno
lomas manos mapas media menor menos meter mismo modos moral morsa mudar mujer muros notas novia novio
nubes obras ollas orcas otros pacto palos pavos peras pesos pinos pipas pobre poros porto primo
prosa queja rango ratas rayas reloj renta rifle rocas rojas rojos rosas sacos salas sanos sapos serie
sesos siete sopas tazas tejas temas tener tigre tipos todas todos tonos tropa tubos turno vacas
vasos velas vemos venir vidas visor viuda vocal yesos zarpa
`
  .split(/\s+/)
  .filter(Boolean);

/** Deja una palabra en el formato del juego: MAYÚSCULAS, sin tildes, conservando la Ñ. */
export function normalizar(palabra: string): string {
 return palabra
    .toUpperCase()
    .replace(/Ñ/g, '\u0000')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0000/g, 'Ñ');
}

const LARGO = 5;
const soloValidas = (lista: Iterable<string>) => [...lista].map(normalizar).filter((p) => [...p].length === LARGO);

export const LISTA_SOLUCIONES: readonly string[] = [...new Set(soloValidas(SOLUCIONES))];

/** Todas las palabras que se aceptan como intento. */
export const ACEPTADAS: ReadonlySet<string> = new Set([
  ...LISTA_SOLUCIONES,
  ...soloValidas(SUSTANTIVOS_4.map((s) => s + 's')),
  ...soloValidas(OTRAS),
]);

/** Para las pruebas: palabras de las listas crudas que no tienen 5 letras. */
export const palabrasMalFormadas = () =>
 [...SOLUCIONES, ...SUSTANTIVOS_4.map((s) => s + 's'), ...OTRAS].filter((p) => [...normalizar(p)].length !== LARGO);
