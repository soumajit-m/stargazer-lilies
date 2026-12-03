# Stargazer Lilies

Two procedural WebGL implementations of blooming Stargazer lilies rendered entirely from code with no image textures or external assets. Includes a lightweight WebGL1 point-cloud version for phones and laptops, and a heavier WebGL2 triangle-mesh version with shadow maps and ambient occlusion for desktop GPUs.

Live demo: [https://soumajit-m.github.io/stargazer-lilies/](https://soumajit-m.github.io/stargazer-lilies/)

## Previews

| Point Cloud | Mesh |
| --- | --- |
| ![Point Cloud preview](assets/previews/point-cloud.jpg) | ![Mesh preview](assets/previews/mesh.jpg) |

## Comparison

| Version | Renderer | Best For | Key Features |
| --- | --- | --- | --- |
| [Point Cloud](point-cloud/index.html) | WebGL1 (`gl.POINTS` + `gl.LINES`) | Phones, tablets, laptops | Single-file, 60 FPS target, uniform-rank edge hairs, horizontal connection streaks, optional 2-level bloom post-processing |
| [Mesh](mesh/index.html) | WebGL2 (`TRIANGLES` + instanced `LINE_STRIP`) | Desktop GPUs | `128×192` parametric petals, 2048px PCF shadow map, MRT SSAO, 120k instanced hairs, 3-mip bloom |

## Run Locally

```bash
python -m http.server 8080
```

Open `http://localhost:8080` in your browser. See [docs/controls.md](docs/controls.md) for a guide to all sliders and presets.

## Deploy to GitHub Pages

1. Push the repository to GitHub on the `main` branch.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.

## Credits and License

Built by Soumajit Mandal. Released under the [MIT License](LICENSE).
