# Heliophone — Optical Acoustic Synthesizer

**Heliophone** is an interactive 2D optical-bench acoustic synthesizer. Arrange light emitters, dispersive glass prisms, flat and curved mirrors, lenses, beam splitters, rotating optical choppers, and resonant crystals on a live `1200×760` optical bench—and hear the refracted spectrum sing.

**Live Demo:** [https://owengreen350.github.io/heliophone/](https://owengreen350.github.io/heliophone/)

![Heliophone Canon in D Optical Songbook](docs/preview.png)

![Heliophone Merry Christmas Mr. Lawrence](docs/lawrence-preview.png)

![Heliophone Call of Silence](docs/silence-preview.png)

## How It Works

### Optical Physics Engine
- **Spectral Ray Tracing:** White and tinted light sources emit discrete spectral bands (`380nm`–`740nm`) rendered with physically inspired wavelength-to-RGB color mapping and additive glow.
- **Snell's Law & Cauchy Dispersion:** Prisms and lenses refract each wavelength using wavelength-dependent refractive indices, fanning white beams into vivid rainbows with total internal reflection (TIR) support.
- **Reflection, Focusing & Modulation:** Flat mirrors, parabolic/spherical curved mirrors, beam splitters, and spinning slotted choppers shape beams in real time into dynamic polyrhythmic light paths.
- **Resonant Crystals:** When a beam illuminates a crystal, its optical energy, dominant wavelength, and facet geometry excite a synthesized acoustic voice.

### Musical Scales & Timbres
Heliophone quantizes crystal triggers to five harmonic scales:
- **Lydian** — luminous, suspended major intervals (`#4`)
- **Pentatonic** — open, consonant five-note intervals
- **Hirajoshi** — delicate Japanese koto-inspired minor intervals
- **Dorian** — expressive, modal minor with a natural sixth
- **Harmonic** — rich harmonic minor color

Each crystal can be voiced with four Web Audio timbres:
- `glass` — pure bell-like crystal harmonics
- `bowl` — warm singing-bowl partials with gentle shimmer
- `marimba` — woody percussive resonant strikes
- `celesta` — sparkling upper-register chime

## Optical Songbook
Heliophone features 7 choreographed public-domain compositions—each sculpted as a bespoke optical installation combining **all 8 optical instruments** (`emitter`, `prism`, `mirror`, `curved-mirror`, `lens`, `splitter`, `chopper`, and `crystal`) with **continuous fluid gimbal steering-mirror sweeps**, coherent beat focusing (`coherence` / `resonantEnergy`), fixed-pitch resonant crystals (`fixedMidi`), panoramic outer Cauchy dispersion prisms, volumetric silk-ribbon light wakes, and an atmospheric canvas world:
- **Canon in D (卡农)** — Johann Pachelbel (`84 BPM`, *Cathedral* world: stained-glass arch, vertical organ column, diagonal choir, and central Rose-Nave chopper/lens/splitter/caustic centerpiece)
- **Jasmine Flower (茉莉花)** — Traditional Chinese (`88 BPM`, *Lotus* world: moonlit pond lotus curve, horizontal guzheng zither, and Moonbeam dewdrop lens/splitter/prism/halo centerpiece)
- **Für Elise (致爱丽丝)** — Ludwig van Beethoven (`118 BPM`, *Clockwork* world: symmetric butterfly wing, diagonal music-box comb, and brass mainspring escapement chopper/lens/splitter/dish train)
- **Moonlight Sonata (月光奏鸣曲)** — Ludwig van Beethoven (`56 BPM`, *Moonlight* world: lake horizon bass, celestial wave, three high stars, and starlight concave-lens telescope/splitter/primary-mirror centerpiece)
- **Gymnopédie No. 1 (裸体歌舞)** — Erik Satie (`76 BPM`, *Salon* world: three Calder-inspired suspended chandelier tiers and lower salon mobile chopper/lens/splitter/prism train)
- **Merry Christmas, Mr. Lawrence** — Ryuichi Sakamoto (`96 BPM`, verbatim D♭ major / B♭ minor 7-part *Playing the Piano* concert arc, 468 beats / ~4:52, *Winter* world: **Four-Walled Polar Observatory & Horizontal Snow-Star Engine** engaging all 8 optical instruments functionally—chopper wheel, convex focusing lens, 50/50 beam splitter, right-angle rainbow prism, and caustic snow-star curved dish inside the open central hall)
- **Call of Silence** — Hiroyuki Sawano (`66 BPM`, verbatim F# minor / D major 42-stanza transcription, 138 beats / ~2:05, *Ember* world: **Diagonal Phoenix Wings & Rising Solar Crucible** engaging all 8 optical instruments functionally—rotating chopper wheel, concave diverging lens, 50/50 beam splitter, convex focusing lens, diamond prism, and sunset caustic curved mirror)

## Sandbox Presets
- **Cathedral Prism** — A central prism splits a broad white beam across rotating mirrors into a choir of resonant crystals.
- **Chromatic Pendulum** — A sweeping emitter and twin mirrors trace a slow harmonic pendulum across dispersive optics.
- **Diamond Cavern** — A diamond prism and curved mirrors bounce spectral rays through an echoing crystal chamber.
- **Twin Galaxies** — Counter-rotating choppers modulate dual warm/cool beams into interlocking polyrhythms.
- **Prism Waterfall** — Cascading splitters and angled prisms pour multi-band light down a vertical scale of crystals.
- **Empty Studio** — A clean optical bench ready for your own instrument designs.

## Controls & Shortcuts
- **Click / Drag** elements on the bench to reposition them; drag the rotation ring handle to aim.
- **Tool Palette** (`Add Element`) to drop emitters, prisms, mirrors, curved mirrors, lenses, splitters, choppers, or crystals onto the bench.
- **Inspector Panel** to tune refractive index, dispersion, rotation speed (`angularSpeed`), timbre, scale, root note, reverb mix, and bloom strength.
- **Play / Pause** (`Space`) toggles optical animation and live synthesis.
- **Share URL** encodes the entire optical bench into a compact URL hash for instant sharing.

## Development

```bash
pnpm install
pnpm dev
```

Build and verify:

```bash
pnpm typecheck
pnpm test
pnpm build
```
