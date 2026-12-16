# @fontsource-utils/core

## [0.8.0](https://github.com/fontsource/fontsource/compare/core-v0.7.1...core-v0.8.0) (2026-12-16)

### Breaking change: pass a filename to `convertFont`

`convertFont` no longer guesses the output name from the font’s family and
style. Pass the original filename as the fourth argument:

```ts
await convertFont(context, bytes, ['woff2'], 'Example-Regular.ttf');
```

This produces `Example-Regular.woff2`. Omitting the filename now throws an error.

### Font processing

- Use `withFontContext` to release resources automatically when a job finishes,
  including when it throws. You can still reuse a context across jobs with
  `createFontContext`.
- Subset selections now accept inclusive Unicode ranges such as
  `[0x41, 0x5a]` alongside individual code points. Set
  `includeRemainingCharacters: true` to put uncovered characters in an
  `extra` face.
- The new `/inspection`, `/unicode` and `/variable` exports let you inspect
  font data, work with Unicode ranges and select variable axis bundles.
- WOFF2 compression is now deterministic. CSS generation also restores
  missing contrast and optical size imports.

## [0.7.1](https://github.com/fontsource/fontsource/compare/core-v0.7.0...core-v0.7.1) (2026-12-06)


### Bug Fixes

* **css:** restore weight-specific subset imports ([#1615](https://github.com/fontsource/fontsource/issues/1615)) ([2b74d2b](https://github.com/fontsource/fontsource/commit/2b74d2b16cbcde5b3cd1520c33f8f137cb35ee3d))
* **deps:** bump glypht to 0.0.10 ([#1608](https://github.com/fontsource/fontsource/issues/1608)) ([c615575](https://github.com/fontsource/fontsource/commit/c61557538bf4e5e0e4f432a964d53d1a8103d0f3))
* **fonts:** restore variable bundle names and weight-first imports ([#1616](https://github.com/fontsource/fontsource/issues/1616)) ([8d67202](https://github.com/fontsource/fontsource/commit/8d67202d4c14ebf16afb958c89dabd00a6e7c1bc))

## [0.7.0](https://github.com/fontsource/fontsource/compare/core-v0.6.1...core-v0.7.0) (2026-11-28)


### Features

* **cli:** assemble v6 packages from prepared web assets ([#1542](https://github.com/fontsource/fontsource/issues/1542)) ([98d9fe4](https://github.com/fontsource/fontsource/commit/98d9fe4e8dd33e88e042edd37393d77555c1ea36))
* **fonts:** describe and validate emitted web font axes ([#1539](https://github.com/fontsource/fontsource/issues/1539)) ([69a1c90](https://github.com/fontsource/fontsource/commit/69a1c90a36d7c37d25770134c210577000b0f858))


### Bug Fixes

* **registry:** build declared static faces from local artifacts ([#1589](https://github.com/fontsource/fontsource/issues/1589)) ([77bb08a](https://github.com/fontsource/fontsource/commit/77bb08abc350ea889e3799ebead94c98f0e3827f))

## [0.6.1](https://github.com/fontsource/fontsource/compare/core-v0.6.0...core-v0.6.1) (2026-10-12)


### Bug Fixes

* **cdn:** serve V6 assets from published output manifests ([#1464](https://github.com/fontsource/fontsource/issues/1464)) ([293f707](https://github.com/fontsource/fontsource/commit/293f7073362ffc516c9c2ce415b737157d1d4f2c))

## [0.6.0](https://github.com/fontsource/fontsource/compare/core-v0.5.1...core-v0.6.0) (2026-10-11)


### ⚠ BREAKING CHANGES

* **core:** buildFont requires explicit targets and structured character selections instead of inferred source combinations and NAM text. Document the replacement API and context lifecycle.

### Features

* **core:** require explicit source-bound font build targets ([#1447](https://github.com/fontsource/fontsource/issues/1447)) ([ae4c16f](https://github.com/fontsource/fontsource/commit/ae4c16fc0863b3d98fb6437c880f4bdc907a26f2))


### Bug Fixes

* **fonts:** preserve correct desktop font formats ([#1348](https://github.com/fontsource/fontsource/issues/1348)) ([43cfc04](https://github.com/fontsource/fontsource/commit/43cfc04f7f53ef63cc5781c018c4058d8908f485))

## [0.5.1](https://github.com/fontsource/fontsource/compare/core-v0.5.0...core-v0.5.1) (2026-09-23)


### Bug Fixes

* **css:** centralize font-face generation and correct package CSS output ([8d2fb46](https://github.com/fontsource/fontsource/commit/8d2fb4693cdc8145f92c3dd89d9a2b1ede84b8d0))

## [0.5.0](https://github.com/fontsource/fontsource/compare/core-v0.4.0...core-v0.5.0) (2026-09-20)


### Features

* **registry:** serve full-source woff2 previews ([#1250](https://github.com/fontsource/fontsource/issues/1250)) ([8fe05c1](https://github.com/fontsource/fontsource/commit/8fe05c14d80edfb02483997af453a7ba01ed6948))

## [0.4.0](https://github.com/fontsource/fontsource/compare/core-v0.3.0...core-v0.4.0) (2026-09-06)


### Features

* **api:** support registry-backed font experience ([#1243](https://github.com/fontsource/fontsource/issues/1243)) ([958b9ff](https://github.com/fontsource/fontsource/commit/958b9ff10af5fea1ca7251434f84d036adea6d45))
* **fonts:** build composite distributions ([#1225](https://github.com/fontsource/fontsource/issues/1225)) ([e50a906](https://github.com/fontsource/fontsource/commit/e50a906d3026beac81ebc47b5436c9d7c2e3a070))
* **registry:** expose discovery capabilities ([#1227](https://github.com/fontsource/fontsource/issues/1227)) ([4f95176](https://github.com/fontsource/fontsource/commit/4f951764c6d63c7c2d9f6f8984404deb60826685))


### Bug Fixes

* **css:** use legacy variable font format hint ([#1239](https://github.com/fontsource/fontsource/issues/1239)) ([1de4d63](https://github.com/fontsource/fontsource/commit/1de4d6398235efe85aad6d8c3c0aede3f2fe5636))
* **processor:** pin unused axes in static font builds ([#1212](https://github.com/fontsource/fontsource/issues/1212)) ([be1b8a6](https://github.com/fontsource/fontsource/commit/be1b8a659ff74c8603b98d5fa9a74bbd516d4615))

## [0.3.0](https://github.com/fontsource/fontsource/compare/core-v0.2.0...core-v0.3.0) (2026-07-26)


### Features

* **website:** add shared font tools workbench ([#1204](https://github.com/fontsource/fontsource/issues/1204)) ([f55ea4b](https://github.com/fontsource/fontsource/commit/f55ea4bc408f5cac5a372735c5b2b972adc37c0a))

## [0.2.0](https://github.com/fontsource/fontsource/compare/core-v0.1.0...core-v0.2.0) (2026-07-18)


### Features

* **core:** add source font inspection ([#1174](https://github.com/fontsource/fontsource/issues/1174)) ([f9df97e](https://github.com/fontsource/fontsource/commit/f9df97e34e3e92e11003d084b6af99f6cbeb4862))
* **core:** new package ([#1079](https://github.com/fontsource/fontsource/issues/1079)) ([9b53649](https://github.com/fontsource/fontsource/commit/9b536498e689d90a8dd77b4638bb60ff7b6756c0))
* **core:** rework api and add high level conversion helpers ([#1097](https://github.com/fontsource/fontsource/issues/1097)) ([347d666](https://github.com/fontsource/fontsource/commit/347d666ab5c168fbeea96e5377f1687297ee9a29))

## 0.1.0

Initial public package baseline.
