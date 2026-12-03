# Controls Guide

Both scenes share the same basic camera gestures:
- **Desktop**: drag to orbit, scroll to zoom, move mouse for parallax.
- **Touch**: one finger to orbit, two-finger pinch to zoom, double-tap to reset the view.

---

## Point Cloud (`point-cloud/index.html`)

### Color
- **Preset**: switches all petal, stripe, spot, anther, and leaf colors between `Stargazer Pink`, `Crimson Red`, `Sunset Orange`, `White Oriental`, `Purple Night`, and `Yellow Asiatic`.
- **Hue Shift**: rotates colors in YIQ space (`-180°` to `180°`).
- **Warmth**: tilts colors toward cool pink-purple or warm red-orange.
- **Saturation / Brightness / Contrast**: live color adjustments before post-processing.
- **Throat / Mid / Edge / Spot / Stripe / Anther / Leaf**: individual color pickers (rebuilds geometry with the current seed).
- **Gradient Length / Softness**: controls how far the dark throat extends and how smoothly it blends.
- **Green Throat / Yellow Stripe / Stripe Length**: controls the throat glow and central midrib stripe.

### Hair
- **Hair Count**: thins edge hairs uniformly across every petal (`0%`–`100%`).
- **Hair Length / Brightness / Flutter**: adjusts edge-hair length, brightness, and wind flutter speed.

### Streaks
- **Streak Intensity / Count / Length Max / Glitch Amount**: controls opacity, density, max span, and row jitter/glitching of the horizontal lines.

### Detail & Light
- **Point Size / Point Density**: adjusts dot size and fraction of rendered points.
- **Quality (`Low`, `Med`, `High`, `Ultra`)**: sets point density, hair count, DPR cap, and bloom levels.
- **Key Azimuth / Key Elevation**: moves the key light direction.

### Post FX
- **Post FX: ON/OFF**: toggles the framebuffer post-processing pipeline.
- **Bloom Strength / Threshold / Radius**: controls the 2-level pink-tinted bloom haze.
- **Streak Smear**: adds a subtle horizontal blur around bright lines.
- **Chromatic Aberr.**: radial red/blue offset at the screen edges (`0`–`2 px`).
- **Post Contrast / Post Saturation**: final color grading after ACES tone mapping.
- **Vignette / Vignette Softness**: darkens the screen corners.
- **Film Grain**: adds subtle animated mid-tone grain.

### Animation
- **Wobble Amount / Speed / Wind Strength**: adjusts surface flow wobble and wind sway.
- **Replay growth / New seed / Pause (Space) / Reset View**: restarts the intro, generates a new bouquet, pauses, or resets the camera.

---

## Mesh (`mesh/index.html`)

### Color
- **Preset**: switches between `Stargazer Pink`, `Crimson Red`, `Sunset Orange`, `White Oriental`, `Purple Night`, and `Yellow Asiatic`.
- **Hue Shift (OKLab) / Redness / Warmth**: perceptual color shifts in OKLab space.
- **Saturation / Brightness / Contrast**: final display grading.
- **Throat / Mid / Edge / Stripe / Speckle / Anther**: individual color pickers.
- **Gradient Length / Softness / Green Throat / Yellow Stripe / Stripe Length**: controls the petal gradient and midrib stripe.

### Petals, Fuzz & Atmosphere
- **Speckle Density / Speckle Size**: adjusts Worley spot density and bump size.
- **Hair Count / Hair Length**: scales the instanced curved edge hairs (`0%`–`100%`).
- **Streak Intensity / Streak Length / Streak Row Thickness / Glitch Amount**: controls the screen-space horizontal streaks.
- **Bloom / Petal Curl / Ruffle Amount / Wind Strength**: adjusts 3-mip bloom strength, petal recurve, edge ruffles, and wind sway.
- **Quality (`Low`, `Med`, `High`, `Cine`)**: scales mesh resolution (`32×48` to `128×192`), hair count (`25k` to `120k`), shadow map size, and SSAO samples.
- **Replay growth / New seed**: replays the 8-second intro or generates a new seed (clicking the canvas on desktop also regenerates).
