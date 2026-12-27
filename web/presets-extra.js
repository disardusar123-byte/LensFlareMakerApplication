/* Fifty more built-in presets, in five folders inside "Built-in". */
'use strict';
(function () {
  const FF = window.FF;

  /* Short makers for the elements used below. p overrides or adds settings; p.name renames the layer. */
  const make = (type, name, base) => {
    const p = Object.assign({}, base);
    const label = p.name || name;
    delete p.name;
    return FF.makeLayer(type, p, label);
  };
  const core = (color, p) => make('core', 'Core', Object.assign({ color, coreColor: '#ffffff' }, p));
  const glow = (color, color2, radius, brightness, p) => make('radial', 'Glow', Object.assign({ color, color2, radius, brightness }, p));
  const line = (color2, color3, p) => make('streak', 'Streak', Object.assign({ color: '#ffffff', color2, color3 }, p));
  const rays = (color, color2, p) => make('rays', 'Rays', Object.assign({ color, color2 }, p));
  const star = (count, length, color, p) => make('spikes', 'Star', Object.assign({ count, length, color, color2: color, thickness: 0.25 }, p));
  const ring = (radius, thickness, color, p) => make('rings', 'Ring', Object.assign({ radius, thickness, color }, p));
  const halos = (color, color2, p) => make('halos', 'Halos', Object.assign({ color, color2 }, p));
  const ghosts = (color, p) => make('ghosts', 'Ghosts', Object.assign({ color }, p));
  const hexes = (color, p) => make('hexes', 'Hexagons', Object.assign({ color }, p));
  const poly = (sides, size, color, p) => make('polygons', 'Polygon', Object.assign({ sides, size, color }, p));
  const orbs = (color, p) => make('orbs', 'Orbs', Object.assign({ color }, p));
  const mist = (color, p) => make('scatter', 'Mist', Object.assign({ color }, p));
  const dashes = (color, p) => make('artifacts', 'Dashes', Object.assign({ color }, p));
  const lines = (color, p) => make('secondary', 'Side lines', Object.assign({ color }, p));
  const spectrum = (p) => make('chromatic', 'Rainbow dashes', p);
  const shape = (kind, color, p) => make('custom', 'Shape', Object.assign({ shape: kind, color }, p));
  const bloom = (color, p) => make('bloom', 'Bloom', Object.assign({ color }, p));

  const folders = {
    Anamorphic: [
      ['Steel Blue Scope', () => [
        glow('#4a78b0', '#0a1830', 30, 36, { stretchX: 220, stretchY: 60 }),
        line('#5c9be0', '#122850', { length: 170, thickness: 0.5, core: 140 }),
        lines('#6a98d0', { count: 14, length: 45, spreadX: 80, spreadY: 4, seed: 61 }),
        core('#7ab0f0', { coreSize: 2, glowRadius: 14 }),
      ], { saturation: 80, bloom: 40 }],
      ['Amber Scope', () => [
        glow('#ff9a18', '#5a2400', 38, 44, { stretchX: 180 }),
        line('#ffa62a', '#5a2a00', { length: 155, thickness: 0.7 }),
        line('#ff7a00', '#2a1000', { name: 'Haze band', length: 130, thickness: 3.4, softness: 90, core: 0, center: 0, brightness: 45 }),
        dashes('#ffc060', { count: 10, spread: 130, seed: 71 }),
        core('#ffa020', { coreColor: '#fff2d8', coreSize: 2.6, glowRadius: 18 }),
      ], { bloom: 45 }],
      ['Teal and Orange', () => [
        glow('#ff7a28', '#062a30', 34, 50),
        line('#10c8c0', '#02404a', { length: 165, thickness: 0.55, core: 130 }),
        ghosts('#20d0c8', { count: 6, spread: 170, size: 6, sides: 6, brightness: 17, seed: 72 }),
        ring(21, 1, '#ff9440', { color2: '#20d0c8', gradient: 90, brightness: 26 }),
        core('#ff8a30', { coreColor: '#fff6ea', glowRadius: 17 }),
      ], { x: -14, contrast: 108, bloom: 45 }],
      ['Triple Line', () => [
        glow('#6a5cff', '#120c40', 26, 36),
        line('#7a6cff', '#1a1070', { name: 'Middle line', length: 150, thickness: 0.4 }),
        line('#4ab0ff', '#0a2a70', { name: 'Upper line', y: -7, length: 105, thickness: 0.22, core: 70, center: 30 }),
        line('#c060ff', '#2a0a60', { name: 'Lower line', y: 7, length: 105, thickness: 0.22, core: 70, center: 30 }),
        core('#8a80ff', { coreSize: 2.2, glowRadius: 15 }),
      ], { bloom: 45, aberration: 15 }],
      ['Tilted Streak', () => [
        glow('#3090ff', '#061a50', 30, 40),
        line('#3a98ff', '#0a2090', { rotation: -18, length: 165, thickness: 0.6, core: 150 }),
        lines('#60b0ff', { rotation: -18, count: 8, length: 40, spreadY: 3, seed: 73 }),
        orbs('#4aa0ff', { count: 14, size: 1.2, areaX: 90, areaY: 50, hueVar: 30, brightness: 20, seed: 74 }),
        core('#50a0ff', { glowRadius: 17 }),
      ], { x: 10, bloom: 45 }],
      ['Vertical Beam', () => [
        glow('#20e0ff', '#042a40', 28, 40, { stretchX: 60, stretchY: 200 }),
        line('#20d8ff', '#043a70', { rotation: 90, length: 120, thickness: 0.8, core: 160 }),
        line('#0898d0', '#021830', { name: 'Wide veil', rotation: 90, length: 95, thickness: 3, softness: 85, core: 0, center: 0, brightness: 50 }),
        halos('#60e8ff', '#3060c0', { count: 3, radius: 9, spacing: 7, offsetY: 0, brightness: 18, ellipseY: 45, y: 20 }),
        core('#40e0ff', { coreSize: 2.6, glowRadius: 16 }),
      ], { bloom: 50 }],
      ['Cross Scope', () => [
        glow('#d0a0ff', '#20104a', 26, 34),
        line('#9060ff', '#1c0a70', { name: 'Across', length: 145, thickness: 0.45 }),
        line('#ff70c0', '#500a40', { name: 'Upright', rotation: 90, length: 55, thickness: 0.4 }),
        ring(15, 0.7, '#b080ff', { brightness: 28, softness: 40 }),
        core('#c090ff', { coreSize: 2.4, glowRadius: 15 }),
      ], { bloom: 45 }],
      ['Rainbow Edge', () => [
        glow('#ffffff', '#303848', 22, 30),
        line('#a8c8ff', '#203058', { length: 160, thickness: 0.5, rainbow: 170, rainbowPos: 55, rainbowWidth: 34, chroma: 45 }),
        line('#8090b0', '#101828', { name: 'Faint second', y: 9, length: 90, thickness: 0.18, rainbow: 120, rainbowPos: 30, core: 40, center: 20, brightness: 65 }),
        ring(28, 1.6, '#ffffff', { rainbow: 100, brightness: 16, softness: 60 }),
        core('#c0d0ff', { coreSize: 2.2, glowRadius: 14 }),
      ], { aberration: 40, bloom: 40 }],
      ['Neon Twin Lines', () => [
        glow('#ff20a0', '#30002a', 30, 36, { stretchX: 200, stretchY: 55 }),
        line('#ff2098', '#60003a', { name: 'Pink line', y: -2.5, length: 150, thickness: 0.35 }),
        line('#18f0d0', '#003a40', { name: 'Mint line', y: 2.5, length: 150, thickness: 0.35 }),
        shape('line', '#ff60c0', { size: 9, repeat: 4, repeatStep: 9, x: 12, y: -10, brightness: 55 }),
        shape('line', '#40ffe0', { name: 'Mint ticks', size: 9, repeat: 4, repeatStep: -9, x: -12, y: 10, brightness: 55 }),
        core('#ff40b0', { glowRadius: 13 }),
      ], { aberration: 30, bloom: 55 }],
      ['Silver Screen', () => [
        bloom('#d8d8e0', { brightness: 32, radius: 90 }),
        line('#b8bcc8', '#30343c', { length: 180, thickness: 0.35, core: 110 }),
        lines('#c0c4d0', { count: 24, length: 35, spreadX: 95, spreadY: 9, thickness: 0.1, seed: 75 }),
        ghosts('#c8ccd8', { count: 7, spread: 190, size: 5, brightness: 13, hueVar: 0, seed: 76 }),
        core('#d0d4e0', { coreSize: 2.4, glowRadius: 17 }),
      ], { x: -10, y: -8, saturation: 25, grain: 18, bloom: 40 }],
    ],

    Starbursts: [
      ['Diamond Shine', () => [
        glow('#b8e8ff', '#103048', 18, 34),
        star(4, 62, '#ffffff', { thickness: 0.35, alternate: 0, brightness: 80 }),
        star(4, 30, '#a8d8ff', { name: 'Inner star', rotation: 45, brightness: 65 }),
        rays('#e8f8ff', '#60b0ff', { count: 90, length: 14, rayBrightness: 30, seed: 81 }),
        spectrum({ count: 1, distance: 16, length: 10, thickness: 0.4, brightness: 90 }),
        core('#c0e8ff', { coreSize: 1.8, glowRadius: 12 }),
      ], { bloom: 45, aberration: 30 }],
      ['Golden Needles', () => [
        glow('#ffc030', '#603000', 30, 44),
        rays('#ffe090', '#ff9000', { count: 900, length: 36, thickness: 0.08, rayBrightness: 34, randomness: 95, seed: 82 }),
        rays('#fff0c0', '#ffb020', { name: 'Long needles', count: 40, length: 64, thickness: 0.18, rayBrightness: 40, seed: 83 }),
        core('#ffb820', { coreColor: '#fff8e0', coreSize: 2.4, glowRadius: 16 }),
      ], { bloom: 40 }],
      ['Six Blade Star', () => [
        glow('#ff9050', '#401000', 24, 36),
        star(6, 52, '#ffd8b8', { color2: '#ff6820', thickness: 0.9, sharpness: 40, alternate: 0, brightness: 55, rotation: 12 }),
        star(6, 24, '#ffffff', { name: 'Fine star', thickness: 0.15, rotation: 42, brightness: 60 }),
        hexes('#ffa870', { count: 5, spread: 150, size: 4.5, brightness: 18, seed: 84 }),
        core('#ff8838', { coreColor: '#fff4ec', glowRadius: 16 }),
      ], { x: -12, y: -10, bloom: 45 }],
      ['Sixteen Point Burst', () => [
        glow('#ffffff', '#202838', 24, 32),
        star(16, 46, '#f0f4ff', { color2: '#8098d0', alternate: 60, thickness: 0.2, brightness: 65 }),
        ring(12, 0.5, '#d0d8f0', { brightness: 24 }),
        ring(30, 0.8, '#90a0d0', { name: 'Outer ring', brightness: 14, rainbow: 60 }),
        core('#d8e0ff', { coreSize: 2.6, glowRadius: 15 }),
      ], { bloom: 45 }],
      ['Frost Star', () => [
        mist('#1c5070', { brightness: 24, radius: 55, noise: 90, seed: 85 }),
        star(8, 50, '#d0f4ff', { color2: '#38a8e0', alternate: 50, brightness: 65 }),
        rays('#c8ecff', '#2080c0', { count: 36, length: 28, thickness: 0.7, softness: 60, rayBrightness: 26, randomness: 90, seed: 86 }),
        orbs('#c0ecff', { count: 60, size: 0.3, sizeVar: 90, areaX: 70, areaY: 55, softness: 10, hueVar: 12, brightness: 55, seed: 87 }),
        core('#90d8ff', { glowRadius: 17 }),
      ], { bloom: 45, temperature: -18 }],
      ['Ruby Sparkle', () => [
        glow('#e81040', '#300010', 26, 48),
        star(4, 48, '#ffc0d0', { color2: '#ff1048', alternate: 0, brightness: 70 }),
        rays('#ff90a8', '#d00030', { count: 260, length: 20, rayBrightness: 34, seed: 88 }),
        orbs('#ff3060', { count: 18, size: 0.9, areaX: 55, areaY: 40, hueVar: 18, brightness: 34, seed: 89 }),
        core('#ff2858', { coreColor: '#fff0f4', coreSize: 1.8, glowRadius: 13 }),
      ], { bloom: 50 }],
      ['Soft Beams', () => [
        bloom('#ffe8c0', { brightness: 36, radius: 70 }),
        rays('#fff0d0', '#d09860', { count: 12, length: 95, thickness: 5.5, softness: 100, rayBrightness: 20, randomness: 90, seed: 90, spin: 4 }),
        rays('#fff8e8', '#e0b070', { name: 'Thin beams', count: 30, length: 55, thickness: 0.9, softness: 80, rayBrightness: 16, seed: 91, spin: -3 }),
        core('#ffdca0', { coreSize: 3, glowRadius: 24 }),
      ], { bloom: 60 }],
      ['Dense Corona', () => [
        glow('#ff5a10', '#2a0400', 36, 36),
        rays('#ffd0a0', '#ff3000', { count: 1400, length: 27, thickness: 0.08, innerRadius: 7, rayBrightness: 38, randomness: 80, seed: 92, spin: 2 }),
        ring(8, 0.7, '#ffb060', { brightness: 45, softness: 30 }),
        core('#ff7020', { coreColor: '#fff0e0', coreSize: 3.4, glowRadius: 13 }),
      ], { bloom: 45 }],
      ['Half Burst', () => [
        glow('#ffd070', '#502800', 34, 36, { stretchY: 60 }),
        rays('#ffe8b0', '#ff9020', { count: 110, length: 58, thickness: 0.45, spread: 180, rayRotation: 180, rayBrightness: 40, seed: 93 }),
        line('#ffb040', '#502000', { length: 140, thickness: 0.4 }),
        core('#ffb030', { coreColor: '#fffaea', glowRadius: 18 }),
      ], { y: 16, bloom: 50 }],
      ['Cross Light', () => [
        glow('#fff4e0', '#382c20', 30, 40),
        star(4, 70, '#fff8ec', { color2: '#e0b880', thickness: 0.8, sharpness: 75, alternate: 0, brightness: 55 }),
        ring(19, 3.5, '#e8d0a8', { softness: 95, brightness: 14 }),
        dashes('#fff0d8', { count: 6, spread: 90, seed: 94, brightness: 55 }),
        core('#ffe8c8', { coreSize: 3, glowRadius: 20 }),
      ], { bloom: 55 }],
    ],

    Sunlight: [
      ['Noon Sun', () => [
        bloom('#fff6d8', { brightness: 45, radius: 100 }),
        rays('#fffbe8', '#ffd060', { count: 320, length: 34, thickness: 0.14, rayBrightness: 26, seed: 101 }),
        ghosts('#b8e0ff', { count: 8, spread: 190, size: 5.5, brightness: 14, hueVar: 60, seed: 102 }),
        ring(38, 1.4, '#ffffff', { rainbow: 90, brightness: 13 }),
        core('#ffe070', { coreSize: 5, coreBrightness: 380, glowRadius: 26 }),
      ], { x: 0, y: -30, bloom: 55 }],
      ['Desert Sun', () => [
        mist('#a85818', { brightness: 30, radius: 130, noise: 40, stretchX: 220, y: 14 }),
        glow('#ff8a10', '#601800', 70, 46, { stretchX: 170, stretchY: 75 }),
        line('#ff9820', '#602000', { length: 150, thickness: 1.8, softness: 85, center: 40, core: 50 }),
        poly(6, 9, '#ffa030', { axis: 140, brightness: 15 }),
        core('#ff8c10', { coreColor: '#fff0c0', coreSize: 4.5, glowRadius: 28 }),
      ], { x: -24, y: 6, temperature: 20, bloom: 55 }],
      ['Sunrise Glow', () => [
        glow('#ff6070', '#301050', 85, 42, { stretchX: 220, stretchY: 60, name: 'Horizon wash' }),
        glow('#ffb050', '#802020', 34, 52),
        rays('#ffd8a0', '#ff5060', { count: 48, length: 46, thickness: 0.9, softness: 75, rayBrightness: 22, spread: 180, rayRotation: 180, seed: 103 }),
        core('#ff9848', { coreColor: '#fff4dc', coreSize: 4, glowRadius: 24 }),
      ], { y: 20, bloom: 60 }],
      ['Window Light', () => [
        bloom('#fff0d0', { brightness: 40, radius: 90 }),
        line('#ffe0b0', '#40301c', { name: 'Light shaft', rotation: 32, length: 160, thickness: 5, softness: 95, core: 20, center: 20, brightness: 60 }),
        line('#ffe8c0', '#38281a', { name: 'Thin shaft', rotation: 36, y: 8, length: 130, thickness: 2, softness: 95, core: 10, center: 10, brightness: 45 }),
        orbs('#ffe4b0', { count: 70, size: 0.3, sizeVar: 90, areaX: 90, areaY: 70, hueVar: 8, brightness: 36, seed: 104, drift: 2 }),
        core('#ffdca8', { coreSize: 3.6, glowRadius: 26 }),
      ], { x: -30, y: -28, bloom: 60 }],
      ['Summer Lens', () => [
        glow('#ffc838', '#804000', 46, 40),
        rays('#fff0a8', '#ffa010', { count: 70, length: 40, thickness: 0.5, rayBrightness: 30, seed: 105 }),
        ghosts('#60ffb0', { count: 5, spread: 180, size: 8, brightness: 15, hueVar: 85, seed: 106 }),
        hexes('#ffd060', { count: 4, spread: 120, size: 3.5, brightness: 20, x: 6, seed: 107 }),
        core('#ffc020', { coreColor: '#fffce8', coreSize: 3.6, glowRadius: 24 }),
      ], { x: -28, y: -22, bloom: 50 }],
      ['Autumn Light', () => [
        mist('#70300c', { brightness: 28, radius: 110, noise: 70, seed: 108 }),
        glow('#e86818', '#3a0c00', 50, 46),
        orbs('#ff8820', { count: 28, size: 2.2, areaX: 100, areaY: 75, hueVar: 24, brightness: 17, rim: 70, seed: 109 }),
        rays('#ffc880', '#c04800', { count: 28, length: 55, thickness: 1.4, softness: 80, rayBrightness: 20, seed: 110 }),
        core('#ff7818', { coreColor: '#ffe8c8', coreSize: 3.2, glowRadius: 22 }),
      ], { x: 26, y: -18, bloom: 55 }],
      ['Backlight Rim', () => [
        bloom('#ffd8a8', { brightness: 55, radius: 130, stretchX: 80 }),
        glow('#ff9858', '#5a2010', 60, 50),
        ring(42, 5, '#ffb078', { arc: 120, arcRotation: 30, feather: 80, softness: 90, brightness: 24, rainbow: 30 }),
        core('#ffac68', { coreColor: '#fff6ec', coreSize: 5, glowRadius: 34 }),
      ], { x: 42, y: -24, bloom: 70, contrast: 92 }],
      ['Tropical Sun', () => [
        glow('#ffb400', '#00485a', 55, 42),
        star(12, 50, '#fff4b0', { color2: '#ff9c00', alternate: 45, thickness: 0.35, brightness: 55 }),
        halos('#ffd040', '#00c8c0', { count: 3, radius: 13, spacing: 9, offsetY: 0, brightness: 17 }),
        ghosts('#00d8d0', { count: 6, spread: 170, size: 6, brightness: 16, seed: 111 }),
        core('#ffc400', { coreColor: '#fffef0', coreSize: 4, glowRadius: 20 }),
      ], { x: 24, y: -22, saturation: 120, bloom: 45 }],
      ['Winter Sun', () => [
        mist('#8098b8', { brightness: 16, radius: 130, noise: 30, seed: 112 }),
        glow('#e8f0ff', '#4a6080', 55, 38),
        ring(27, 2.2, '#e0ecff', { rainbow: 45, brightness: 17, softness: 80 }),
        shape('disc', '#ffffff', { name: 'Side suns', size: 1.6, x: -27, brightness: 45, softness: 80 }),
        shape('disc', '#ffffff', { name: 'Side sun right', size: 1.6, x: 27, brightness: 45, softness: 80 }),
        core('#dce8ff', { coreSize: 3.4, glowRadius: 22 }),
      ], { y: -10, saturation: 70, temperature: -12, bloom: 50 }],
      ['Film Burn', () => [
        glow('#ff3808', '#500000', 75, 60, { x: -12, stretchY: 180 }),
        glow('#ffb020', '#802000', 40, 48, { name: 'Hot patch', x: 6, y: 12 }),
        mist('#e04808', { brightness: 45, radius: 90, noise: 100, noiseScale: 5, evolve: 45, seed: 113 }),
        core('#ff8010', { coreColor: '#ffe8b0', coreSize: 6, glowRadius: 30, flicker: 25 }),
      ], { x: -42, y: -6, grain: 35, bloom: 70 }],
    ],

    'Rings and Bokeh': [
      ['Spectrum Halo', () => [
        glow('#ffffff', '#20202a', 16, 30),
        ring(27, 2.4, '#ffffff', { rainbow: 100, brightness: 55, softness: 45 }),
        ring(34, 1, '#ffffff', { name: 'Outer ring', rainbow: 100, brightness: 24 }),
        line('#90a0c0', '#181c28', { length: 90, thickness: 0.25, brightness: 60 }),
        core('#e0e8ff', { coreSize: 1.8, glowRadius: 12 }),
      ], { bloom: 45, aberration: 35 }],
      ['Double Ring', () => [
        glow('#ff4890', '#20082a', 24, 36),
        ring(17, 1.2, '#ff58a0', { color2: '#8040ff', gradient: 90, brightness: 55, softness: 30 }),
        ring(30, 1.2, '#40c8ff', { name: 'Outer ring', color2: '#8040ff', gradient: 90, brightness: 45, softness: 30 }),
        dashes('#c080ff', { count: 8, spread: 100, seed: 121 }),
        core('#ff60b0', { coreSize: 1.8, glowRadius: 11 }),
      ], { bloom: 55 }],
      ['Ripple Rings', () => [
        glow('#20b0ff', '#021830', 20, 34),
        halos('#50d0ff', '#2040c0', { count: 8, radius: 8, spacing: 5.5, thickness: 0.4, offsetY: 0, decay: 85, brightness: 40, softness: 25 }),
        core('#40c0ff', { coreSize: 1.6, glowRadius: 10 }),
      ], { bloom: 50 }],
      ['Soap Bubble', () => [
        ring(24, 4, '#80e0ff', { color2: '#ff90d0', gradient: 100, rainbow: 45, brightness: 32, softness: 85, inside: 30 }),
        shape('disc', '#ffffff', { name: 'Highlight', size: 2.4, x: -6, y: -9, brightness: 70, softness: 75 }),
        shape('disc', '#c0e0ff', { name: 'Small highlight', size: 1.1, x: 7, y: 10, brightness: 45, softness: 70 }),
        orbs('#a0d0ff', { count: 10, size: 1.6, areaX: 80, areaY: 60, hueVar: 90, rim: 150, brightness: 20, seed: 122 }),
      ], { bloom: 40 }],
      ['City Bokeh', () => [
        orbs('#ffb850', { name: 'Warm lights', count: 40, size: 2.4, sizeVar: 70, areaX: 120, areaY: 45, hueVar: 30, brightness: 30, softness: 25, rim: 80, seed: 123, y: 8 }),
        orbs('#40a0ff', { name: 'Cool lights', count: 26, size: 1.8, areaX: 120, areaY: 55, hueVar: 40, brightness: 28, softness: 30, seed: 124 }),
        line('#4060a0', '#101830', { length: 120, thickness: 0.3, brightness: 55 }),
        core('#ffc070', { coreSize: 1.6, glowRadius: 14 }),
      ], { bloom: 50 }],
      ['Hex Cascade', () => [
        glow('#20d0a0', '#022a20', 24, 36),
        hexes('#40e8b0', { count: 9, spread: 230, size: 6.5, sizeVar: 75, brightness: 27, axis: 110, seed: 125 }),
        hexes('#60a0ff', { name: 'Blue hexagons', count: 6, spread: 170, size: 3.5, brightness: 26, axis: 70, tilt: 30, seed: 126 }),
        line('#30c890', '#043828', { length: 110, thickness: 0.35 }),
        core('#40e0a8', { glowRadius: 15 }),
      ], { x: -28, y: -24, bloom: 45 }],
      ['Pentagon Chain', () => [
        glow('#b060ff', '#180838', 24, 38),
        poly(5, 4, '#c080ff', { axis: 55, brightness: 30 }),
        poly(5, 7, '#8060ff', { name: 'Pentagon 2', axis: 100, brightness: 24 }),
        poly(5, 11, '#5090ff', { name: 'Pentagon 3', axis: 150, brightness: 19 }),
        poly(5, 15, '#40c0ff', { name: 'Pentagon 4', axis: 215, brightness: 14 }),
        star(5, 40, '#e8d0ff', { brightness: 45 }),
        core('#b870ff', { glowRadius: 15 }),
      ], { x: -30, y: -22, bloom: 45 }],
      ['Broken Arcs', () => [
        glow('#ff7020', '#200800', 20, 32),
        ring(15, 1.6, '#ff8830', { arc: 110, arcRotation: 0, brightness: 65, softness: 20 }),
        ring(23, 1, '#ffc050', { name: 'Arc 2', arc: 90, arcRotation: 160, brightness: 55, softness: 20 }),
        ring(31, 2, '#ff4818', { name: 'Arc 3', arc: 140, arcRotation: 250, brightness: 40, softness: 35 }),
        ring(39, 0.7, '#ffe090', { name: 'Arc 4', arc: 70, arcRotation: 75, brightness: 40 }),
        core('#ff7820', { coreSize: 2, glowRadius: 12 }),
      ], { bloom: 55 }],
      ['Fairy Lights', () => [
        orbs('#ffd060', { name: 'Gold dots', count: 110, size: 0.55, sizeVar: 80, areaX: 110, areaY: 60, hueVar: 16, brightness: 60, softness: 20, seed: 127, flicker: 30 }),
        orbs('#ff80b0', { name: 'Big soft dots', count: 16, size: 3, areaX: 100, areaY: 60, hueVar: 70, brightness: 17, softness: 70, seed: 128 }),
        glow('#ffb860', '#401c00', 26, 30),
        star(4, 26, '#fff0c8', { brightness: 45 }),
        core('#ffc868', { coreSize: 1.6, glowRadius: 12 }),
      ], { bloom: 55 }],
      ['Eclipse Ring', () => [
        glow('#ff9028', '#301000', 42, 26),
        rays('#ffc070', '#ff5000', { count: 700, length: 22, innerRadius: 14, thickness: 0.1, rayBrightness: 26, randomness: 100, seed: 129, spin: 1 }),
        ring(14.5, 0.8, '#fff0d0', { brightness: 95, softness: 25 }),
        shape('disc', '#ffffff', { name: 'Diamond point', size: 2.2, x: 6.5, y: -10, brightness: 160, softness: 55 }),
        star(4, 24, '#fff4e0', { x: 6.5, y: -10, brightness: 60, rotation: 20 }),
      ], { bloom: 55 }],
    ],

    'Space and Energy': [
      ['Supergiant', () => [
        mist('#501808', { brightness: 26, radius: 90, noise: 100, seed: 131 }),
        glow('#ff6030', '#380800', 46, 50),
        rays('#ffc0a0', '#ff3810', { count: 420, length: 30, rayBrightness: 30, seed: 132, spin: 1 }),
        orbs('#ffffff', { name: 'Stars', count: 130, size: 0.18, sizeVar: 90, areaX: 120, areaY: 70, softness: 10, hueVar: 25, brightness: 55, seed: 133 }),
        core('#ff7040', { coreColor: '#fff0e8', coreSize: 5.5, glowRadius: 20 }),
      ], { bloom: 55 }],
      ['Pulsar', () => [
        glow('#3070ff', '#040830', 30, 40, { pulse: 35, pulseSpeed: 2 }),
        line('#2a80ff', '#0618a0', { name: 'Upper jet', rotation: -62, length: 130, thickness: 0.6, pulse: 25, pulseSpeed: 2 }),
        halos('#60a0ff', '#8040ff', { count: 3, radius: 11, spacing: 7, offsetY: 0, brightness: 24, ellipseY: 35, rotation: 28 }),
        core('#5090ff', { coreSize: 2.8, glowRadius: 13, pulse: 30, pulseSpeed: 2 }),
      ], { bloom: 60, aberration: 25 }],
      ['Wormhole', () => [
        mist('#301070', { brightness: 30, radius: 70, noise: 100, noiseScale: 8, evolve: 40, seed: 134 }),
        rays('#c090ff', '#2050ff', { count: 600, length: 30, innerRadius: 11, thickness: 0.14, rayBrightness: 34, symmetry: 5, seed: 135, spin: 14 }),
        halos('#8060ff', '#20d0ff', { count: 5, radius: 11, spacing: 6, offsetY: 1.2, offsetX: 1, brightness: 26 }),
        core('#a070ff', { coreSize: 1.4, glowRadius: 8 }),
      ], { bloom: 60, aberration: 35 }],
      ['Plasma Orb', () => [
        glow('#d020ff', '#200040', 30, 46),
        mist('#c030ff', { name: 'Plasma', brightness: 55, radius: 32, noise: 100, noiseScale: 11, evolve: 60, seed: 136 }),
        ring(19, 1, '#f080ff', { brightness: 45, softness: 30, inside: 25 }),
        rays('#f0b0ff', '#6010ff', { count: 34, length: 26, thickness: 0.5, rayBrightness: 40, randomness: 100, seed: 137, flicker: 45 }),
        core('#e050ff', { coreSize: 3, glowRadius: 11 }),
      ], { bloom: 65 }],
      ['Electric Blue', () => [
        glow('#0088ff', '#001040', 34, 44),
        rays('#a0e8ff', '#0060ff', { count: 50, length: 44, thickness: 0.2, rayBrightness: 55, randomness: 100, seed: 138, flicker: 50 }),
        line('#00a0ff', '#001880', { length: 130, thickness: 0.3, chroma: 40, flicker: 20 }),
        lines('#80e0ff', { count: 30, length: 18, spreadX: 70, spreadY: 14, thickness: 0.1, seed: 139, flicker: 60 }),
        core('#20a8ff', { coreSize: 2.4, glowRadius: 14 }),
      ], { bloom: 55, aberration: 45 }],
      ['Comet', () => [
        line('#60c8ff', '#0a2878', { name: 'Tail', rotation: 23, x: -9, y: -6.8, length: 26, thickness: 2.6, taper: 1.2, softness: 80, center: 0, core: 30, color: '#80c8f0' }),
        lines('#a0e0ff', { rotation: 23, x: -7, y: -5.3, count: 16, length: 16, spreadX: 18, spreadY: 4, seed: 140 }),
        orbs('#c0ecff', { name: 'Ice bits', x: -16, y: -12, count: 45, size: 0.3, areaX: 40, areaY: 28, hueVar: 15, brightness: 55, seed: 141 }),
        glow('#80d0ff', '#082048', 22, 48),
        core('#90d8ff', { coreSize: 3, glowRadius: 14 }),
      ], { x: 14, y: 12, bloom: 55 }],
      ['Nebula Heart', () => [
        mist('#a01860', { name: 'Rose cloud', x: -11, brightness: 36, radius: 80, noise: 100, seed: 142 }),
        mist('#1868a0', { name: 'Blue cloud', x: 13, y: 7, brightness: 36, radius: 80, noise: 100, seed: 143 }),
        star(4, 38, '#ffd8f0', { rotation: 45, brightness: 45 }),
        orbs('#ffffff', { name: 'Stars', count: 110, size: 0.2, sizeVar: 90, areaX: 110, areaY: 65, softness: 10, hueVar: 40, brightness: 55, seed: 144 }),
        core('#ff80c0', { coreSize: 2.2, glowRadius: 20 }),
      ], { bloom: 50 }],
      ['Reactor', () => [
        glow('#30ff90', '#003018', 30, 40),
        ring(14, 1.8, '#60ffb0', { brightness: 60, softness: 20 }),
        star(3, 34, '#c0ffe0', { color2: '#10d070', thickness: 1.2, rotation: -90, brightness: 55, spin: 30 }),
        rays('#b0ffd8', '#00b860', { count: 72, length: 9, innerRadius: 18, thickness: 0.6, randomness: 0, rayBrightness: 45, seed: 145, spin: -12 }),
        ring(31, 0.6, '#40e890', { name: 'Outer ring', brightness: 30 }),
        core('#40ffa0', { coreSize: 3, glowRadius: 10, pulse: 20, pulseSpeed: 1.5 }),
      ], { bloom: 60 }],
      ['Shockwave', () => [
        ring(36, 6, '#80b8ff', { color2: '#ffffff', gradient: 70, brightness: 42, softness: 80, ellipseY: 34 }),
        ring(27, 1.2, '#c0dcff', { name: 'Inner wave', brightness: 50, ellipseY: 34 }),
        glow('#4080ff', '#061040', 34, 46, { stretchX: 190, stretchY: 55 }),
        line('#60a0ff', '#0a1c70', { length: 175, thickness: 0.6, core: 150 }),
        core('#70a8ff', { coreSize: 3.4, glowRadius: 16 }),
      ], { bloom: 60, aberration: 20 }],
      ['Galaxy Core', () => [
        mist('#28186a', { brightness: 32, radius: 100, noise: 100, stretchX: 230, rotation: -14, seed: 146 }),
        glow('#ffd8a0', '#402060', 22, 50, { stretchX: 300, stretchY: 55, rotation: -14 }),
        orbs('#d8e0ff', { name: 'Star field', count: 220, size: 0.17, sizeVar: 90, areaX: 130, areaY: 75, softness: 10, hueVar: 35, brightness: 55, seed: 147 }),
        rays('#fff0d8', '#a070ff', { count: 160, length: 14, rayBrightness: 26, seed: 148 }),
        core('#ffe0b0', { coreSize: 2.6, glowRadius: 17 }),
      ], { bloom: 45 }],
    ],
  };

  const extra = [];
  for (const [folder, list] of Object.entries(folders)) {
    for (const [name, layers, global] of list) {
      const build = () => ({ version: 1, name, frame: '16:9', global: FF.makeGlobal(global), gkeys: {}, anim: { duration: 4, fps: 30 }, layers: layers() });
      extra.push({ name, folder: 'Built-in/' + folder, build });
    }
  }
  // Keep the blank "Custom User Preset" last: "New" starts from it.
  FF.BUILTINS.splice(FF.BUILTINS.length - 1, 0, ...extra);
})();
