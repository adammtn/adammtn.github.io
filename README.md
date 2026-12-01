# Conceal website

Interactive architecture walkthrough for Conceal: image preparation, sealed
storage, containerd and CRI-O integration, and trusted execution boundaries.

[Visit the website](https://conceal-images.github.io/) · [Project source](https://github.com/conceal-images/conceal).

## Preview

Open `site/index.html` directly, or serve the files locally:

```sh
python3 -m http.server 8080 --directory site
```

The site has no build step, dependencies, external fonts, or analytics.

## Edit

- `site/index.html`: page structure and hero copy.
- `site/tour.js`: ten stages, integration variants, snippets, map, and playback.
- `site/style.css`: layout, existing violet/lavender/pink palette, and artwork.
- `site/conceal-logo.svg`: existing Conceal artwork.

The preparation component is labeled **Concealer / preparation environment**.
The host is untrusted; the preparation environment, workload guest, and
owner-controlled services have explicit trust boundaries. Host-visible image
metadata is distinct from encrypted layer contents.

Step details are collapsed by default. Opening them pauses playback. Reduced
motion disables camera animation and moving packets. Deep links use
`#tour/containerd/route` or `#tour/crio/snapshot`.

When details are open, navigating between steps keeps them open, preserves the
selected detail tab, and returns keyboard focus and the viewport to the panel.

Configuration examples are illustrative excerpts, not a deployment guide,
and intentionally have no Copy button.

## Deployment

Pull requests run a JavaScript syntax check. Changes merged into `main` pass
the same check and deploy automatically to GitHub Pages. The workflow can also
be run manually. Only `site/` is published.

Use the latest stable GitHub Actions releases, pinned to commit SHAs.
Dependabot checks for updates daily and groups them into a single pull request.

## License

Apache-2.0; see `LICENSE`.
