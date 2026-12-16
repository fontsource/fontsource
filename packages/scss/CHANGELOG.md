# @fontsource-utils/scss

## [0.3.0](https://github.com/fontsource/fontsource/compare/scss-v0.2.4...scss-v0.3.0) (2026-12-16)

### Use v5 and v6 fonts in the same project

**If you use v5 fonts, no changes are required.** Keep using `faces` and
`generator` with v5 metadata. You can migrate one font at a time.

For v6 fonts, the new `entrypoint` mixin emits the faces from a stylesheet
listed in the font’s `manifest.json`. It defaults to `index.css`. For example,
to use the weight axis from Recursive v6:

```scss
@use "pkg:@fontsource-utils/scss" as fs;
@use "pkg:@fontsource-variable/recursive/scss" as recursive;

@include fs.entrypoint(recursive.$metadata, "wght.css");
```

The `pkg:` imports use Sass’s Node package importer. If your bundler doesn’t
resolve font URLs from npm packages, copy the font’s `files/` directory to
your site and pass its public URL as `$directory`.

## [0.2.4](https://github.com/fontsource/fontsource/compare/scss-v0.2.3...scss-v0.2.4) (2026-07-19)


### Bug Fixes

* **scss:** resolve variable axis bundles ([#1189](https://github.com/fontsource/fontsource/issues/1189)) ([a82cf22](https://github.com/fontsource/fontsource/commit/a82cf22cecef81620cf7aba9932c60d98f8425d7))

## [0.2.3](https://github.com/fontsource/fontsource/compare/scss-v0.2.2...scss-v0.2.3) (2026-07-18)


### Bug Fixes

* **sass:** replace deprecated if() function with @if/[@else](https://github.com/else) blocks ([#1106](https://github.com/fontsource/fontsource/issues/1106)) ([c940bfd](https://github.com/fontsource/fontsource/commit/c940bfda535aaf84dbca9a1157dc9d41d7ec194a))

## 0.2.2

### Patch Changes

- [#1053](https://github.com/fontsource/fontsource/pull/1053) [`53d3103`](https://github.com/fontsource/fontsource/commit/53d31039607a8fb5c2a6478c74ae81cee23aa132) Thanks [@ayuhito](https://github.com/ayuhito)! - chore(biome): upgrade dependency and fix lints

## 0.2.1

### Patch Changes

- [#1019](https://github.com/fontsource/fontsource/pull/1019) [`00f36b1bf95303865015d8776859be7586e603b4`](https://github.com/fontsource/fontsource/commit/00f36b1bf95303865015d8776859be7586e603b4) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): update exports field for importers

## 0.2.0

### Minor Changes

- [#1010](https://github.com/fontsource/fontsource/pull/1010) [`2641323a014c0544719ef0e108ab6fa5f4ffcab4`](https://github.com/fontsource/fontsource/commit/2641323a014c0544719ef0e108ab6fa5f4ffcab4) Thanks [@ayuhito](https://github.com/ayuhito)! - feat(sass): introduce experimental mixin package

### Patch Changes

- [#1012](https://github.com/fontsource/fontsource/pull/1012) [`c2c186f859084dc48017c10102dcf4f22bf2dc07`](https://github.com/fontsource/fontsource/commit/c2c186f859084dc48017c10102dcf4f22bf2dc07) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): deprecate mixin import from npm package
