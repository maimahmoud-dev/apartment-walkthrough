# Apartment Walkthrough

A small flat built entirely from code: five rooms, furniture, two cameras. Orbit it from above like an architectural model, or step inside and walk through it on your phone.

**Live demo:** https://maimahmoud-dev.github.io/apartment-walkthrough/

## What it does

- **Orbit mode** - drag to rotate around the flat, pinch or scroll to zoom. The camera pulls back automatically so the whole plan fits a phone held upright or a wide desktop screen.
- **Walk mode** - a first person camera at eye height inside the flat. Move with the on-screen stick or WASD, look around by dragging. Walls and big furniture block you, and you slide along them instead of stopping dead.
- **Floor plan** - a small live plan drawn from the same layout data as the 3D scene, with a dot that follows your position and heading.
- **Room labels** - each room is labelled in orbit mode; in walk mode the plan header names the room you are standing in.

## How it works

Everything is plain ES modules and one vendored copy of three.js. No build step, no bundler, no downloaded models or textures.

- `app.js` starts with the layout as data: `ROOMS`, `WALLS` (with door and window openings), `WINDOWS`, `DOORS`. The wall geometry, the floor plan SVG, the room labels and the collision boxes are all generated from those four arrays, so they cannot drift apart.
- Walls are built by cutting each run into the solid pieces around its openings, with sills and lintels, then skirting is added to the full-height pieces.
- Textures are drawn on `<canvas>` at load time: floorboards scaled to the real size of each room (so planks are the right width and there is no visible tiling), tiles, plaster noise, rug weave, abstract prints.
- Lighting is one directional sun with a shadow map plus five ceiling point lights. The ceiling is hidden in orbit mode so you can see into the rooms, and shown again when you walk in.
- Walk mode keeps a yaw/pitch camera; movement is a circle-vs-AABB test resolved one axis at a time, which is what gives the slide along walls.
- Performance: about 320 draw calls for the whole flat in orbit mode and about 80 in walk mode, since the walls and rooms behind you are frustum culled. Pixel ratio is capped at 1.75 on phones. Geometry is all low-poly: around 8k triangles.

## Controls

| | Phone | Desktop |
|---|---|---|
| Orbit | drag, pinch | drag, scroll wheel |
| Walk | stick to move, drag to look | WASD or arrows, drag to look, Shift to run |
| Switch mode | tap Orbit / Walk, or double tap the scene | same, or press V |

## Files

```
index.html            markup, styles and the UI shell
app.js                layout data, textures, geometry, furniture, controls, loop
three.module.min.js   three.js r160, vendored so the demo has no CDN dependency
```

## Credits

- [three.js](https://threejs.org) r160, MIT licence, included as `three.module.min.js`.
- All geometry, materials, textures and UI in this repository were written for this project. No paid or third-party assets.

## عربي - شرح سريع للمقابلة

ده مش فيديو ولا صور، ده موديل شقة حقيقي مبني بالكود بـ three.js. المشروع فيه وضعين: وضع "أوربت" بتشوفي الشقة من فوق زي ماكيت معماري وتلفي حواليها بإيدك، ووضع "ووك" بتدخلي جوه الشقة وتمشي فيها بستيك على الشاشة أو بـ WASD على الكمبيوتر.

أهم حاجة في التصميم: تخطيط الشقة (الأوض، الحوائط، الأبواب والشبابيك) مكتوب مرة واحدة في `app.js` كبيانات، ومنه بيتولد شكل الحوائط، وخريطة الشقة الصغيرة اللي في الركن، وأسماء الأوض، وكذلك مناطق التصادم اللي بتمنعك تمشي في حيطة. يعني مستحيل الخريطة تختلف عن المشهد.

الخامات كلها مرسومة بالكود على canvas: باركيه بمقاس الغرفة الحقيقي، بلاط، محارة، سجادة، ولوحات. مفيش أي صور أو موديلات متحمّلة، فالصفحة كلها بتفتح بسرعة ومفيش أي حقوق على أصول جاهزة.

الإضاءة: شمس واحدة بظلال حقيقية وخمس لمبات في الأسطر، والسقف بيتخفي في وضع الأوربت عشان تشوفي الأوض، ويرجع يظهر لما تدخلي تتمشي.

الحركة: الكاميرا بتمشي بارتفاع نظر تقريبًا 1.6 متر، والتصادم بين اللاعب والحيطان بيتحسب بدايرة مقابل مستطيلات، وبيتحل محور محور عشان تزحلقي على الحيطة بدل ما تقفي.

الأداء: حوالي 320 نداء رسم للشقة كلها في وضع الأوربت و80 في وضع المشي لأن اللي وراك بيتشال تلقائيًا، والهندسة كلها low-poly حوالي 8 آلاف مثلث، ودقة الشاشة محدودة على الموبايل عشان تفضل سريعة.

## Copyright

© 2026 Mai Mahmoud Kamal Muhammed. All rights reserved.

This project and its contents are the property of Mai Mahmoud Kamal Muhammed. It is published for viewing and evaluation only. Copying, reuse, modification or redistribution, in whole or in part, needs prior written permission. See [LICENSE](LICENSE).
