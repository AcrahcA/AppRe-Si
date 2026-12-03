const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Modelos 3D: un único .glb por modelo (ver herramientas/empaquetar_glb.py)
config.resolver.assetExts.push('glb');

module.exports = config;