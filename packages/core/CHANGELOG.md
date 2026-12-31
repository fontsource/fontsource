# @fontsource-utils/core

## [0.10.2](https://github.com/fontsource/fontsource/compare/core-v0.10.1...core-v0.10.2) (2026-12-31)


### Bug Fixes

* **fonts:** keep browsers from rejecting highly compressed woff2 fonts ([#2083](https://github.com/fontsource/fontsource/issues/2083)) ([b8773d7](https://github.com/fontsource/fontsource/commit/b8773d79550c93c5260271b256273271a69dad30))

## [0.10.1](https://github.com/fontsource/fontsource/compare/core-v0.10.0...core-v0.10.1) (2026-12-29)


### Bug Fixes

* **fonts:** keep color fonts readable in webkit ([#2016](https://github.com/fontsource/fontsource/issues/2016)) ([6849934](https://github.com/fontsource/fontsource/commit/68499346c15ee41aee7d40f43ee1fa5949ca0dbd))
* **fonts:** let browsers load spacing-only and monochrome subsets ([#1996](https://github.com/fontsource/fontsource/issues/1996)) ([51dfcfb](https://github.com/fontsource/fontsource/commit/51dfcfb03164ed7639dd48f330b568dc4a59c9e8))
* **fonts:** preserve color artwork and alternate designs in webfonts ([#2015](https://github.com/fontsource/fontsource/issues/2015)) ([eb962f9](https://github.com/fontsource/fontsource/commit/eb962f9186f9538eee5ec92f0d00496227690c5a))
* **fonts:** restore google defaults for omitted variable axes ([#2026](https://github.com/fontsource/fontsource/issues/2026)) ([216b465](https://github.com/fontsource/fontsource/commit/216b465e3f235a578e63827bf0f7a0a1ef089369)), closes [#2022](https://github.com/fontsource/fontsource/issues/2022)

## [0.10.0](https://github.com/fontsource/fontsource/compare/core-v0.9.0...core-v0.10.0) (2026-12-27)


### Features

* **fonts:** let browsers choose a compatible color font from one CSS rule ([#1969](https://github.com/fontsource/fontsource/issues/1969)) ([5d7f7d1](https://github.com/fontsource/fontsource/commit/5d7f7d10aeeafed35122a2fe28ceab3b16a93532))


### Bug Fixes

* **fonts:** keep slanted normal variants distinct from italic ([#1977](https://github.com/fontsource/fontsource/issues/1977)) ([97c95a5](https://github.com/fontsource/fontsource/commit/97c95a5f848d194bb9f53ff8a55559bd5d829e7f))
* **fonts:** fix Noto Color Emoji appearing as blocks in Safari ([#1970](https://github.com/fontsource/fontsource/issues/1970)) ([7029ac9](https://github.com/fontsource/fontsource/commit/7029ac9e28f0dd69b75b4cc1ccadbccaf112a7eb))

## [0.9.0](https://github.com/fontsource/fontsource/compare/core-v0.8.0...core-v0.9.0) (2026-12-25)


### ⚠ BREAKING CHANGES

* **fonts:** expose unicode coverage as a set and shrink the offline cli ([#1882](https://github.com/fontsource/fontsource/issues/1882))
* **fonts:** standardize unicode coverage across builds and the registry ([#1874](https://github.com/fontsource/fontsource/issues/1874))
* **node:** require node 24.24 for the cli and core library ([#1862](https://github.com/fontsource/fontsource/issues/1862))
* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762))
* **core:** buildFont requires explicit targets and structured character selections instead of inferred source combinations and NAM text. Document the replacement API and context lifecycle.

### Features

* **api:** support registry-backed font experience ([#1243](https://github.com/fontsource/fontsource/issues/1243)) ([958b9ff](https://github.com/fontsource/fontsource/commit/958b9ff10af5fea1ca7251434f84d036adea6d45))
* **cli:** assemble v6 packages from prepared web assets ([#1542](https://github.com/fontsource/fontsource/issues/1542)) ([98d9fe4](https://github.com/fontsource/fontsource/commit/98d9fe4e8dd33e88e042edd37393d77555c1ea36))
* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762)) ([56cabab](https://github.com/fontsource/fontsource/commit/56cabab30ab666ad52aa0a80c9ecaabf155e5f09))
* **conversion:** require a filename for converted fonts ([#1664](https://github.com/fontsource/fontsource/issues/1664)) ([a50bf00](https://github.com/fontsource/fontsource/commit/a50bf008a79949015de29d6f73296fe16266c52a))
* **core:** add source font inspection ([#1174](https://github.com/fontsource/fontsource/issues/1174)) ([f9df97e](https://github.com/fontsource/fontsource/commit/f9df97e34e3e92e11003d084b6af99f6cbeb4862))
* **core:** new package ([#1079](https://github.com/fontsource/fontsource/issues/1079)) ([9b53649](https://github.com/fontsource/fontsource/commit/9b536498e689d90a8dd77b4638bb60ff7b6756c0))
* **core:** require explicit source-bound font build targets ([#1447](https://github.com/fontsource/fontsource/issues/1447)) ([ae4c16f](https://github.com/fontsource/fontsource/commit/ae4c16fc0863b3d98fb6437c880f4bdc907a26f2))
* **core:** rework api and add high level conversion helpers ([#1097](https://github.com/fontsource/fontsource/issues/1097)) ([347d666](https://github.com/fontsource/fontsource/commit/347d666ab5c168fbeea96e5377f1687297ee9a29))
* **fonts:** build composite distributions ([#1225](https://github.com/fontsource/fontsource/issues/1225)) ([e50a906](https://github.com/fontsource/fontsource/commit/e50a906d3026beac81ebc47b5436c9d7c2e3a070))
* **fonts:** describe and validate emitted web font axes ([#1539](https://github.com/fontsource/fontsource/issues/1539)) ([69a1c90](https://github.com/fontsource/fontsource/commit/69a1c90a36d7c37d25770134c210577000b0f858))
* **fonts:** export unicode sets alongside font builds ([#1893](https://github.com/fontsource/fontsource/issues/1893)) ([8484afa](https://github.com/fontsource/fontsource/commit/8484afa806345b9f39316bcbd9af7acec250cf75))
* **fonts:** expose font inspection, unicode and variable axis helpers ([#1799](https://github.com/fontsource/fontsource/issues/1799)) ([bdf26a5](https://github.com/fontsource/fontsource/commit/bdf26a519eeaaea7d40b5612e12a91f969bc4e9a))
* **fonts:** standardize unicode coverage across builds and the registry ([#1874](https://github.com/fontsource/fontsource/issues/1874)) ([994420c](https://github.com/fontsource/fontsource/commit/994420c89d579b93cb8f72a80f77b24c26706d39))
* **registry:** expose discovery capabilities ([#1227](https://github.com/fontsource/fontsource/issues/1227)) ([4f95176](https://github.com/fontsource/fontsource/commit/4f951764c6d63c7c2d9f6f8984404deb60826685))
* **registry:** serve full-source woff2 previews ([#1250](https://github.com/fontsource/fontsource/issues/1250)) ([8fe05c1](https://github.com/fontsource/fontsource/commit/8fe05c14d80edfb02483997af453a7ba01ed6948))
* **registry:** sync font distributions with upstream capabilities ([#1683](https://github.com/fontsource/fontsource/issues/1683)) ([2533904](https://github.com/fontsource/fontsource/commit/2533904bb094c4009d5bfff7a817a7cb538ac244))
* **website:** add shared font tools workbench ([#1204](https://github.com/fontsource/fontsource/issues/1204)) ([f55ea4b](https://github.com/fontsource/fontsource/commit/f55ea4bc408f5cac5a372735c5b2b972adc37c0a))


### Bug Fixes

* **cdn:** serve V6 assets from published output manifests ([#1464](https://github.com/fontsource/fontsource/issues/1464)) ([293f707](https://github.com/fontsource/fontsource/commit/293f7073362ffc516c9c2ce415b737157d1d4f2c))
* **css:** centralize font-face generation and correct package CSS output ([8d2fb46](https://github.com/fontsource/fontsource/commit/8d2fb4693cdc8145f92c3dd89d9a2b1ede84b8d0))
* **css:** restore weight-specific subset imports ([#1615](https://github.com/fontsource/fontsource/issues/1615)) ([2b74d2b](https://github.com/fontsource/fontsource/commit/2b74d2b16cbcde5b3cd1520c33f8f137cb35ee3d))
* **css:** use legacy variable font format hint ([#1239](https://github.com/fontsource/fontsource/issues/1239)) ([1de4d63](https://github.com/fontsource/fontsource/commit/1de4d6398235efe85aad6d8c3c0aede3f2fe5636))
* **deps:** bump glypht to 0.0.10 ([#1608](https://github.com/fontsource/fontsource/issues/1608)) ([c615575](https://github.com/fontsource/fontsource/commit/c61557538bf4e5e0e4f432a964d53d1a8103d0f3))
* **fonts:** preserve correct desktop font formats ([#1348](https://github.com/fontsource/fontsource/issues/1348)) ([43cfc04](https://github.com/fontsource/fontsource/commit/43cfc04f7f53ef63cc5781c018c4058d8908f485))
* **fonts:** restore variable bundle names and weight-first imports ([#1616](https://github.com/fontsource/fontsource/issues/1616)) ([8d67202](https://github.com/fontsource/fontsource/commit/8d67202d4c14ebf16afb958c89dabd00a6e7c1bc))
* **fonts:** use deterministic woff2 compression ([#1647](https://github.com/fontsource/fontsource/issues/1647)) ([02b2609](https://github.com/fontsource/fontsource/commit/02b2609ced17405b6cf4025498462ea1c79270eb))
* **processor:** pin unused axes in static font builds ([#1212](https://github.com/fontsource/fontsource/issues/1212)) ([be1b8a6](https://github.com/fontsource/fontsource/commit/be1b8a659ff74c8603b98d5fa9a74bbd516d4615))
* **registry:** build declared static faces from local artifacts ([#1589](https://github.com/fontsource/fontsource/issues/1589)) ([77bb08a](https://github.com/fontsource/fontsource/commit/77bb08abc350ea889e3799ebead94c98f0e3827f))
* **registry:** cover characters missing from google web subsets ([#1682](https://github.com/fontsource/fontsource/issues/1682)) ([d134373](https://github.com/fontsource/fontsource/commit/d134373730779bec4fb3c09eb92512170787f42f))
* **registry:** restore contrast and optical size package imports ([#1669](https://github.com/fontsource/fontsource/issues/1669)) ([f18dc2f](https://github.com/fontsource/fontsource/commit/f18dc2f9a0cc344e1d5416669397f19ceccf651a))


### Performance Improvements

* **css:** plan stylesheet entrypoints once ([#1663](https://github.com/fontsource/fontsource/issues/1663)) ([9f41d16](https://github.com/fontsource/fontsource/commit/9f41d16b42cdc033e456a9774557d071668caecb))
* **registry:** reuse compiled fonts across catalog updates ([#1824](https://github.com/fontsource/fontsource/issues/1824)) ([0cc5566](https://github.com/fontsource/fontsource/commit/0cc55669e83b6f0d1911a2340e3c829be148a86b))
* **subsetting:** pass unicode intervals directly to glypht ([#1665](https://github.com/fontsource/fontsource/issues/1665)) ([0861b33](https://github.com/fontsource/fontsource/commit/0861b336a280c73dcbef599fb10a7f41930f14a5))


### Code Refactoring

* **fonts:** expose unicode coverage as a set and shrink the offline cli ([#1882](https://github.com/fontsource/fontsource/issues/1882)) ([288f5a8](https://github.com/fontsource/fontsource/commit/288f5a8a1352c5161f0b19aea6cec382855ef440))


### Build System

* **node:** require node 24.24 for the cli and core library ([#1862](https://github.com/fontsource/fontsource/issues/1862)) ([57ae17f](https://github.com/fontsource/fontsource/commit/57ae17fbbc234b456e63dc63df8f0e5e3f12d329))

## [0.8.0](https://github.com/fontsource/fontsource/compare/core-v0.7.1...core-v0.8.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762))

### Features

* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762)) ([56cabab](https://github.com/fontsource/fontsource/commit/56cabab30ab666ad52aa0a80c9ecaabf155e5f09))
* **conversion:** require a filename for converted fonts ([#1664](https://github.com/fontsource/fontsource/issues/1664)) ([a50bf00](https://github.com/fontsource/fontsource/commit/a50bf008a79949015de29d6f73296fe16266c52a))
* **registry:** sync font distributions with upstream capabilities ([#1683](https://github.com/fontsource/fontsource/issues/1683)) ([2533904](https://github.com/fontsource/fontsource/commit/2533904bb094c4009d5bfff7a817a7cb538ac244))


### Bug Fixes

* **fonts:** use deterministic woff2 compression ([#1647](https://github.com/fontsource/fontsource/issues/1647)) ([02b2609](https://github.com/fontsource/fontsource/commit/02b2609ced17405b6cf4025498462ea1c79270eb))
* **registry:** cover characters missing from google web subsets ([#1682](https://github.com/fontsource/fontsource/issues/1682)) ([d134373](https://github.com/fontsource/fontsource/commit/d134373730779bec4fb3c09eb92512170787f42f))
* **registry:** restore contrast and optical size package imports ([#1669](https://github.com/fontsource/fontsource/issues/1669)) ([f18dc2f](https://github.com/fontsource/fontsource/commit/f18dc2f9a0cc344e1d5416669397f19ceccf651a))


### Performance Improvements

* **css:** plan stylesheet entrypoints once ([#1663](https://github.com/fontsource/fontsource/issues/1663)) ([9f41d16](https://github.com/fontsource/fontsource/commit/9f41d16b42cdc033e456a9774557d071668caecb))
* **subsetting:** pass unicode intervals directly to glypht ([#1665](https://github.com/fontsource/fontsource/issues/1665)) ([0861b33](https://github.com/fontsource/fontsource/commit/0861b336a280c73dcbef599fb10a7f41930f14a5))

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
