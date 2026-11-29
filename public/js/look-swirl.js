// Last Ember - graphics style "Swirling night". Long ropes of paint that curl round the campfire; the dark is
// violet-blue streaked with cream and it moves, slowly, along the same current; the lit ground stays a lush green and
// everything that matters is finished in small crisp squares. Built from the paint toolkit in look-knife.js (load after it).
(function (root) {
  'use strict';
  const R = root.Renderer;
  if (!R || !R.PAINT) return;
  const NIGHT = [[42, 46, 134], [58, 64, 160], [34, 38, 104], [74, 86, 182], [30, 32, 86], [86, 74, 170], [40, 84, 150], [28, 60, 110]];
  const CREAM = [[236, 222, 160], [214, 204, 150], [244, 232, 180], [200, 190, 130]];
  R.PAINT.make({ id: 'swirl', kind: 'swirl', warm: '255,170,60', beam: '255,240,180', contour: 'rgba(20,18,62,0.95)', dark: '22,24,84', darkK: 1.0, eye: '#ffe060', corpse: '#3c4460',
    blood: ['#b01c2c', '#8a1222', '#d0303c', '#981828', '#74101c', '#c02434'], bile: ['#7d8826', '#606a18', '#93a030', '#565e14'],
    bloodRGB: [190, 34, 48], bloodRGB2: [[176, 28, 44], [138, 18, 34], [208, 48, 60], [116, 16, 28]], bileRGB2: [[125, 136, 38], [96, 106, 24], [147, 160, 48]],
    hudFont: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif', titleFont: '700 PXpx "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
    ground: ['#2f6a30', '#3d8038', '#275a2c', '#4f9440', '#1f4c2a', '#5ea348', '#3a7a4a'], dirt: ['#a8905c', '#8c7848', '#bba56c'], fleck: ['#86c45a', '#c8d070', '#6cb04c'],
    groundLayers: [[9000, 11, 0.16], [34000, 5.5, 0.15], [30000, 2.7, 0.12]],
    nightLayers: [[2400, 5.5, NIGHT, 0.62], [7000, 2.9, NIGHT, 0.58], [2600, 1.9, CREAM, 0.62, 0.56]] });
})(window);
