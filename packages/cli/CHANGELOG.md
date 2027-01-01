# @fontsource-utils/cli

## [0.13.1](https://github.com/fontsource/fontsource/compare/cli-v0.13.0...cli-v0.13.1) (2027-01-01)


### Bug Fixes

* **packager:** escape carriage return and form feed in Sass strings ([#2203](https://github.com/fontsource/fontsource/issues/2203)) ([ce8f35b](https://github.com/fontsource/fontsource/commit/ce8f35bca415b6c10fa39ba366e451582b398dbe))

## [0.13.0](https://github.com/fontsource/fontsource/compare/cli-v0.12.0...cli-v0.13.0) (2026-12-31)


### Features

* **cli:** plan font updates before downloading sources ([#2198](https://github.com/fontsource/fontsource/issues/2198)) ([cdae768](https://github.com/fontsource/fontsource/commit/cdae768a7cafd20feffa365f2c834fdee5e35b08))

## [0.12.0](https://github.com/fontsource/fontsource/compare/cli-v0.11.0...cli-v0.12.0) (2026-12-31)


### Features

* **cli:** check and stage font releases from recipes ([#2149](https://github.com/fontsource/fontsource/issues/2149)) ([eb17ddd](https://github.com/fontsource/fontsource/commit/eb17ddd0560925ac5ff130e810911cfec99d2afe))

## [0.11.0](https://github.com/fontsource/fontsource/compare/cli-v0.10.0...cli-v0.11.0) (2026-12-25)


### ⚠ BREAKING CHANGES

* **fonts:** expose unicode coverage as a set and shrink the offline cli ([#1882](https://github.com/fontsource/fontsource/issues/1882))
* **node:** require node 24.24 for the cli and core library ([#1862](https://github.com/fontsource/fontsource/issues/1862))
* **publish:** seal, verify and publish approved package archives ([#1765](https://github.com/fontsource/fontsource/issues/1765))
* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762))
* **publish:** the registry publisher uses SHA-256 instead of v5 publish hashes. Registry tools are opt-in under the next tag.
* **cli:** the CLI now builds explicit families from frozen registry inputs and source fonts. Remove the legacy fetch command, build flags, library exports and CommonJS/browser bundles. Require Node.js 22 or newer.

### Features

* **cli:** assemble v6 packages from prepared web assets ([#1542](https://github.com/fontsource/fontsource/issues/1542)) ([98d9fe4](https://github.com/fontsource/fontsource/commit/98d9fe4e8dd33e88e042edd37393d77555c1ea36))
* **cli:** build and verify local submissions and package trees ([#1804](https://github.com/fontsource/fontsource/issues/1804)) ([ba16030](https://github.com/fontsource/fontsource/commit/ba16030ecefe4de024882725cda00d56d2207a7f))
* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762)) ([56cabab](https://github.com/fontsource/fontsource/commit/56cabab30ab666ad52aa0a80c9ecaabf155e5f09))
* **cli:** replace Google metadata builds with registry sources ([#1448](https://github.com/fontsource/fontsource/issues/1448)) ([efa39dc](https://github.com/fontsource/fontsource/commit/efa39dcb6479427f784632aa126355140f1c26a7))
* **fonts:** align v6 package metadata and coverage with generated output ([#1894](https://github.com/fontsource/fontsource/issues/1894)) ([3c6976c](https://github.com/fontsource/fontsource/commit/3c6976c6c54e26f44efe5f4933eee3db954ba7f7))
* **fonts:** expose font inspection, unicode and variable axis helpers ([#1799](https://github.com/fontsource/fontsource/issues/1799)) ([bdf26a5](https://github.com/fontsource/fontsource/commit/bdf26a519eeaaea7d40b5612e12a91f969bc4e9a))
* **fonts:** keep package metadata out of npm archives ([#1912](https://github.com/fontsource/fontsource/issues/1912)) ([5294fe9](https://github.com/fontsource/fontsource/commit/5294fe93a8d88f38124c93ba4eac90928ed3c69d))
* **publish:** seal, verify and publish approved package archives ([#1765](https://github.com/fontsource/fontsource/issues/1765)) ([f20d35d](https://github.com/fontsource/fontsource/commit/f20d35d5484d6b5a81337f12fb318b05feeedb66))
* **registry:** prepare web assets for api downloads ([#1541](https://github.com/fontsource/fontsource/issues/1541)) ([31231ee](https://github.com/fontsource/fontsource/commit/31231ee99b2433a69ec7819f9f0a2f6172821631))
* **scss:** support faces and generator across font package versions ([#1924](https://github.com/fontsource/fontsource/issues/1924)) ([bb19ba5](https://github.com/fontsource/fontsource/commit/bb19ba5bdda1f059fcd82462797c957697339360))


### Bug Fixes

* **cdn:** serve V6 assets from published output manifests ([#1464](https://github.com/fontsource/fontsource/issues/1464)) ([293f707](https://github.com/fontsource/fontsource/commit/293f7073362ffc516c9c2ce415b737157d1d4f2c))
* **cli:** add css type declarations ([#1172](https://github.com/fontsource/fontsource/issues/1172)) ([8895f35](https://github.com/fontsource/fontsource/commit/8895f35378c9c1fae3bb20ec32bd8ef5c4976d02))
* **cli:** generate variable index css fallback ([#1173](https://github.com/fontsource/fontsource/issues/1173)) ([b06aa6d](https://github.com/fontsource/fontsource/commit/b06aa6df73544b719f07214d8db3e4150e3a0c06))
* **cli:** release generated packages at 5.3.0 ([#1185](https://github.com/fontsource/fontsource/issues/1185)) ([1e3b14c](https://github.com/fontsource/fontsource/commit/1e3b14c21fbf3ce939a6957f6ef7a9e823c23de7))
* **css:** centralize font-face generation and correct package CSS output ([8d2fb46](https://github.com/fontsource/fontsource/commit/8d2fb4693cdc8145f92c3dd89d9a2b1ede84b8d0))
* **css:** restore weight-specific subset imports ([#1615](https://github.com/fontsource/fontsource/issues/1615)) ([2b74d2b](https://github.com/fontsource/fontsource/commit/2b74d2b16cbcde5b3cd1520c33f8f137cb35ee3d))
* **publish:** isolate registry tools from v5 releases ([#1590](https://github.com/fontsource/fontsource/issues/1590)) ([0ba7ca8](https://github.com/fontsource/fontsource/commit/0ba7ca8c4372cc6aec96d821ae3311c58c7eb450))
* **registry:** cover characters missing from google web subsets ([#1682](https://github.com/fontsource/fontsource/issues/1682)) ([d134373](https://github.com/fontsource/fontsource/commit/d134373730779bec4fb3c09eb92512170787f42f))
* **registry:** prefer the default subset in unsliced web bundles ([#1650](https://github.com/fontsource/fontsource/issues/1650)) ([31cbe72](https://github.com/fontsource/fontsource/commit/31cbe7209e7ada43124ab2783cfa506870236ea6))
* **registry:** retain numeric spacing features in web fonts ([#1618](https://github.com/fontsource/fontsource/issues/1618)) ([0f974b8](https://github.com/fontsource/fontsource/commit/0f974b8194a109409da02aae0819cdddef59b242))
* **registry:** retry stalled requests and bound catalog shard failures ([#1881](https://github.com/fontsource/fontsource/issues/1881)) ([4033aca](https://github.com/fontsource/fontsource/commit/4033acafe4104f51f27117823188e04eef40ded3))
* **registry:** retry temporary server errors during builds and release planning ([#1769](https://github.com/fontsource/fontsource/issues/1769)) ([62e8f70](https://github.com/fontsource/fontsource/commit/62e8f7013428bf05663597f73aced0bd6e32cc19))
* **registry:** split whole text fonts into named web subsets ([#1847](https://github.com/fontsource/fontsource/issues/1847)) ([74810aa](https://github.com/fontsource/fontsource/commit/74810aa503b091c68a5d57003bd72c60c0bf579e))


### Code Refactoring

* **fonts:** expose unicode coverage as a set and shrink the offline cli ([#1882](https://github.com/fontsource/fontsource/issues/1882)) ([288f5a8](https://github.com/fontsource/fontsource/commit/288f5a8a1352c5161f0b19aea6cec382855ef440))


### Build System

* **node:** require node 24.24 for the cli and core library ([#1862](https://github.com/fontsource/fontsource/issues/1862)) ([57ae17f](https://github.com/fontsource/fontsource/commit/57ae17fbbc234b456e63dc63df8f0e5e3f12d329))

## [0.10.0](https://github.com/fontsource/fontsource/compare/cli-v0.9.2...cli-v0.10.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* **publish:** seal, verify and publish approved package archives ([#1765](https://github.com/fontsource/fontsource/issues/1765))
* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762))

### Features

* **cli:** build prepared packages and verify local font submissions ([#1762](https://github.com/fontsource/fontsource/issues/1762)) ([56cabab](https://github.com/fontsource/fontsource/commit/56cabab30ab666ad52aa0a80c9ecaabf155e5f09))
* **publish:** seal, verify and publish approved package archives ([#1765](https://github.com/fontsource/fontsource/issues/1765)) ([f20d35d](https://github.com/fontsource/fontsource/commit/f20d35d5484d6b5a81337f12fb318b05feeedb66))


### Bug Fixes

* **registry:** cover characters missing from google web subsets ([#1682](https://github.com/fontsource/fontsource/issues/1682)) ([d134373](https://github.com/fontsource/fontsource/commit/d134373730779bec4fb3c09eb92512170787f42f))
* **registry:** prefer the default subset in unsliced web bundles ([#1650](https://github.com/fontsource/fontsource/issues/1650)) ([31cbe72](https://github.com/fontsource/fontsource/commit/31cbe7209e7ada43124ab2783cfa506870236ea6))
* **registry:** retry temporary server errors during builds and release planning ([#1769](https://github.com/fontsource/fontsource/issues/1769)) ([62e8f70](https://github.com/fontsource/fontsource/commit/62e8f7013428bf05663597f73aced0bd6e32cc19))

## [0.9.2](https://github.com/fontsource/fontsource/compare/cli-v0.9.1...cli-v0.9.2) (2026-12-06)


### Bug Fixes

* **registry:** retain numeric spacing features in web fonts ([#1618](https://github.com/fontsource/fontsource/issues/1618)) ([0f974b8](https://github.com/fontsource/fontsource/commit/0f974b8194a109409da02aae0819cdddef59b242))

## [0.9.1](https://github.com/fontsource/fontsource/compare/cli-v0.9.0...cli-v0.9.1) (2026-12-06)


### Bug Fixes

* **css:** restore weight-specific subset imports ([#1615](https://github.com/fontsource/fontsource/issues/1615)) ([2b74d2b](https://github.com/fontsource/fontsource/commit/2b74d2b16cbcde5b3cd1520c33f8f137cb35ee3d))

## [0.9.0](https://github.com/fontsource/fontsource/compare/cli-v0.8.0...cli-v0.9.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* **publish:** the registry publisher uses SHA-256 instead of v5 publish hashes. Registry tools are opt-in under the next tag.

### Features

* **cli:** assemble v6 packages from prepared web assets ([#1542](https://github.com/fontsource/fontsource/issues/1542)) ([98d9fe4](https://github.com/fontsource/fontsource/commit/98d9fe4e8dd33e88e042edd37393d77555c1ea36))
* **registry:** prepare web assets for api downloads ([#1541](https://github.com/fontsource/fontsource/issues/1541)) ([31231ee](https://github.com/fontsource/fontsource/commit/31231ee99b2433a69ec7819f9f0a2f6172821631))


### Bug Fixes

* **publish:** isolate registry tools from v5 releases ([#1590](https://github.com/fontsource/fontsource/issues/1590)) ([0ba7ca8](https://github.com/fontsource/fontsource/commit/0ba7ca8c4372cc6aec96d821ae3311c58c7eb450))

## [0.8.0](https://github.com/fontsource/fontsource/compare/cli-v0.7.4...cli-v0.8.0) (2026-10-12)


### ⚠ BREAKING CHANGES

* **cli:** the CLI now builds explicit families from frozen registry inputs and source fonts. Remove the legacy fetch command, build flags, library exports and CommonJS/browser bundles. Require Node.js 22 or newer.

### Features

* **cli:** replace Google metadata builds with registry sources ([#1448](https://github.com/fontsource/fontsource/issues/1448)) ([efa39dc](https://github.com/fontsource/fontsource/commit/efa39dcb6479427f784632aa126355140f1c26a7))


### Bug Fixes

* **cdn:** serve V6 assets from published output manifests ([#1464](https://github.com/fontsource/fontsource/issues/1464)) ([293f707](https://github.com/fontsource/fontsource/commit/293f7073362ffc516c9c2ce415b737157d1d4f2c))

## [0.7.4](https://github.com/fontsource/fontsource/compare/cli-v0.7.3...cli-v0.7.4) (2026-09-23)


### Bug Fixes

* **css:** centralize font-face generation and correct package CSS output ([8d2fb46](https://github.com/fontsource/fontsource/commit/8d2fb4693cdc8145f92c3dd89d9a2b1ede84b8d0))

## [0.7.3](https://github.com/fontsource/fontsource/compare/cli-v0.7.2...cli-v0.7.3) (2026-07-19)


### Bug Fixes

* **cli:** release generated packages at 5.3.0 ([#1185](https://github.com/fontsource/fontsource/issues/1185)) ([1e3b14c](https://github.com/fontsource/fontsource/commit/1e3b14c21fbf3ce939a6957f6ef7a9e823c23de7))

## [0.7.2](https://github.com/fontsource/fontsource/compare/cli-v0.7.1...cli-v0.7.2) (2026-07-18)


### Bug Fixes

* **cli:** add css type declarations ([#1172](https://github.com/fontsource/fontsource/issues/1172)) ([8895f35](https://github.com/fontsource/fontsource/commit/8895f35378c9c1fae3bb20ec32bd8ef5c4976d02))
* **cli:** generate variable index css fallback ([#1173](https://github.com/fontsource/fontsource/issues/1173)) ([b06aa6d](https://github.com/fontsource/fontsource/commit/b06aa6df73544b719f07214d8db3e4150e3a0c06))

## 0.7.1

### Patch Changes

- [#1053](https://github.com/fontsource/fontsource/pull/1053) [`53d3103`](https://github.com/fontsource/fontsource/commit/53d31039607a8fb5c2a6478c74ae81cee23aa132) Thanks [@ayuhito](https://github.com/ayuhito)! - chore(biome): upgrade dependency and fix lints

- [#1076](https://github.com/fontsource/fontsource/pull/1076) [`f0ff410`](https://github.com/fontsource/fontsource/commit/f0ff410d148b8a58771e5aec573e7ccacdc798a5) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(cli): bump google font metadata to resolve failing CJK font subsetting

- Updated dependencies [[`53d3103`](https://github.com/fontsource/fontsource/commit/53d31039607a8fb5c2a6478c74ae81cee23aa132)]:
  - @fontsource-utils/generate@0.4.2

## 0.7.0

### Minor Changes

- [#1045](https://github.com/fontsource/fontsource/pull/1045) [`7a80852`](https://github.com/fontsource/fontsource/commit/7a80852b2b60468f72fc64baf780ed3a833c4eed) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(packager): include extensions in exports fields

### Patch Changes

- [#1040](https://github.com/fontsource/fontsource/pull/1040) [`3bc8913`](https://github.com/fontsource/fontsource/commit/3bc89134d9e7c43cb610ae3f15bb4c5783031285) Thanks [@aloisklink](https://github.com/aloisklink)! - fix(template): widen exports field to support LICENSE import

## 0.6.6

### Patch Changes

- [#1033](https://github.com/fontsource/fontsource/pull/1033) [`56f6a89`](https://github.com/fontsource/fontsource/commit/56f6a898ffc6abd84d20129f4bed49faebf06ae7) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(template): widen exports field to support all CSS imports

## 0.6.5

### Patch Changes

- [#1027](https://github.com/fontsource/fontsource/pull/1027) [`2d27803`](https://github.com/fontsource/fontsource/commit/2d27803cf8c7e3f5754bb6815d01e28e24cd2904) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): also use list modules in old mixins

## 0.6.4

### Patch Changes

- [#1021](https://github.com/fontsource/fontsource/pull/1021) [`109bd65fb8be44e5d7e9259d47c5063eee767515`](https://github.com/fontsource/fontsource/commit/109bd65fb8be44e5d7e9259d47c5063eee767515) Thanks [@ayuhito](https://github.com/ayuhito)! - fix: invalid export path

## 0.6.3

### Patch Changes

- [#1019](https://github.com/fontsource/fontsource/pull/1019) [`00f36b1bf95303865015d8776859be7586e603b4`](https://github.com/fontsource/fontsource/commit/00f36b1bf95303865015d8776859be7586e603b4) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): update exports field for importers

## 0.6.2

### Patch Changes

- [#1014](https://github.com/fontsource/fontsource/pull/1014) [`0c73e634211239f98992e7a2a9285f5bb807c488`](https://github.com/fontsource/fontsource/commit/0c73e634211239f98992e7a2a9285f5bb807c488) Thanks [@ayuhito](https://github.com/ayuhito)! - style(sass): update warn indentation

- [#1017](https://github.com/fontsource/fontsource/pull/1017) [`a983627461dc3a666ac92dd496c555a3bcb4aedc`](https://github.com/fontsource/fontsource/commit/a983627461dc3a666ac92dd496c555a3bcb4aedc) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): expose individual variables in metadata

## 0.6.0

### Minor Changes

- [#1010](https://github.com/fontsource/fontsource/pull/1010) [`2641323a014c0544719ef0e108ab6fa5f4ffcab4`](https://github.com/fontsource/fontsource/commit/2641323a014c0544719ef0e108ab6fa5f4ffcab4) Thanks [@ayuhito](https://github.com/ayuhito)! - feat(sass): introduce experimental mixin package

### Patch Changes

- [#1012](https://github.com/fontsource/fontsource/pull/1012) [`c2c186f859084dc48017c10102dcf4f22bf2dc07`](https://github.com/fontsource/fontsource/commit/c2c186f859084dc48017c10102dcf4f22bf2dc07) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(sass): deprecate mixin import from npm package

- [#1013](https://github.com/fontsource/fontsource/pull/1013) [`6599f356ec06d24b9dc740b09ba6120f61611762`](https://github.com/fontsource/fontsource/commit/6599f356ec06d24b9dc740b09ba6120f61611762) Thanks [@ayuhito](https://github.com/ayuhito)! - docs: add license to each individual package

- Updated dependencies [[`6599f356ec06d24b9dc740b09ba6120f61611762`](https://github.com/fontsource/fontsource/commit/6599f356ec06d24b9dc740b09ba6120f61611762)]:
  - @fontsource-utils/generate@0.4.1

## 0.5.0

### Minor Changes

- [#1006](https://github.com/fontsource/fontsource/pull/1006) [`23db6a8850533f5ae3ee1fe586e6df9376352744`](https://github.com/fontsource/fontsource/commit/23db6a8850533f5ae3ee1fe586e6df9376352744) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(deps): upgrade google-font-metadata to v6

## 0.4.2

### Patch Changes

- [#961](https://github.com/fontsource/fontsource/pull/961) [`ae1188580d`](https://github.com/fontsource/fontsource/commit/ae1188580d3e3cabfdc5dbec617f7e9c90900d90) Thanks [@RBilly](https://github.com/RBilly)! - fix(sass): correctly generate numeric unicode subset faces

## 0.4.1

### Patch Changes

- [#896](https://github.com/fontsource/fontsource/pull/896) [`e9dc0d13b0`](https://github.com/fontsource/fontsource/commit/e9dc0d13b01f5dcf108312743c4c93847ae41be4) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(cli)!: set gfm to be a peer dependency to fix metadata not being updated

## 0.3.19

### Patch Changes

- [#857](https://github.com/fontsource/fontsource/pull/857) [`9a680f3837`](https://github.com/fontsource/fontsource/commit/9a680f3837b9f4e58ab61a8addc8e0e72eea4c68) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(api): fallback missing unicode range keys to subsets

## 0.3.18

### Patch Changes

- [#841](https://github.com/fontsource/fontsource/pull/841) [`c41767940e`](https://github.com/fontsource/fontsource/commit/c41767940e2518d43a354f2905cc8e7836f9be72) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(cli): export a browser bundle for generating css

## 0.3.17

### Patch Changes

- [#838](https://github.com/fontsource/fontsource/pull/838) [`f09ea8eec4`](https://github.com/fontsource/fontsource/commit/f09ea8eec4459ff0e416ad9a1249b183443d75d3) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(cli): invalid urls generated for cdn and loosen types for CSS generators

## 0.3.16

### Patch Changes

- [#836](https://github.com/fontsource/fontsource/pull/836) [`398284bc90`](https://github.com/fontsource/fontsource/commit/398284bc90c51a27868b0f617136ff13f40f9182) Thanks [@ayuhito](https://github.com/ayuhito)! - refactor(cli): expose css generation for each package

## 0.3.15

### Patch Changes

- [`830b10c7ee`](https://github.com/fontsource/fontsource/commit/830b10c7ee0ff58e07e1f82fda3eaf086bb24a54) Thanks [@ayuhito](https://github.com/ayuhito)! - Fix variable font file paths in CSS.

## 0.3.14

### Patch Changes

- [#774](https://github.com/fontsource/fontsource/pull/774) [`699825b9dc`](https://github.com/fontsource/fontsource/commit/699825b9dca44f5781a6c2cd4a58e33759e19fb3) Thanks [@YusukeSano](https://github.com/YusukeSano)! - Remove square brackets from unicode subset of variable font.

## 0.3.13

### Patch Changes

- [#764](https://github.com/fontsource/fontsource/pull/764) [`b5df64999a`](https://github.com/fontsource/fontsource/commit/b5df64999a04dcb477b7771749436505a58820b7) Thanks [@ayuhito](https://github.com/ayuhito)! - Check for missing license in generateLicense function.

## 0.3.12

### Patch Changes

- [#762](https://github.com/fontsource/fontsource/pull/762) [`407982c7e4`](https://github.com/fontsource/fontsource/commit/407982c7e4f15dad8f3a88c2a7423e3c2969866e) Thanks [@ayuhito](https://github.com/ayuhito)! - Handle missing license metadata gracefully in CLI.

## 0.3.11

### Patch Changes

- [#756](https://github.com/fontsource/fontsource/pull/756) [`690d9f110a`](https://github.com/fontsource/fontsource/commit/690d9f110ad68681566314d9040b3ac17eeb99c9) Thanks [@ayuhito](https://github.com/ayuhito)! - Migrate code to new ESLint config and semantics.

- Updated dependencies [[`690d9f110a`](https://github.com/fontsource/fontsource/commit/690d9f110ad68681566314d9040b3ac17eeb99c9)]:
  - @fontsource-utils/generate@0.3.1

## 0.3.10

### Patch Changes

- [#751](https://github.com/fontsource/fontsource/pull/751) [`01a10a1b72`](https://github.com/fontsource/fontsource/commit/01a10a1b721f7b1f88b465afc04a4142c8cbf1de) Thanks [@ayuhito](https://github.com/ayuhito)! - Remove the display variables in [#640](https://github.com/fontsource/fontsource/pull/640) as browsers do not support CSS variables in `@font-face` blocks.

- [#754](https://github.com/fontsource/fontsource/pull/754) [`86f7436226`](https://github.com/fontsource/fontsource/commit/86f7436226a6e6daff4c831c2cbedeb60a2e982f) Thanks [@jwr1](https://github.com/jwr1)! - Deprecate $displayVar option from Sass Mixins

- Updated dependencies [[`01a10a1b72`](https://github.com/fontsource/fontsource/commit/01a10a1b721f7b1f88b465afc04a4142c8cbf1de)]:
  - @fontsource-utils/generate@0.3.0

## 0.3.9

### Patch Changes

- [#739](https://github.com/fontsource/fontsource/pull/739) [`7b70aa7812`](https://github.com/fontsource/fontsource/commit/7b70aa781228fb630dc1a0b59e0ba2ca124a944b) Thanks [@ayuhito](https://github.com/ayuhito)! - Undo custom package verifier changes from [#737](https://github.com/fontsource/fontsource/pull/737).

## 0.3.8

### Patch Changes

- [#733](https://github.com/fontsource/fontsource/pull/733) [`0f162c9e18`](https://github.com/fontsource/fontsource/commit/0f162c9e1893729352fb8467e2515e7bd65baa0e) Thanks [@Sh4rK](https://github.com/Sh4rK)! - Remove duplicated WOFF file downloads of different content for Google Font packages.

- [#731](https://github.com/fontsource/fontsource/pull/731) [`12a99e950c`](https://github.com/fontsource/fontsource/commit/12a99e950c5e6ee3c9d63c4b3358aaf373f62aa3) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(cli): improve variable fonts readme

- [#737](https://github.com/fontsource/fontsource/pull/737) [`f1bf4e666d`](https://github.com/fontsource/fontsource/commit/f1bf4e666d7e3e59f1fcfbfd80cfdf54320d99b4) Thanks [@ayuhito](https://github.com/ayuhito)! - Add TTF/OTF support to the CLI under the `--ttf` flag. This does not update CSS files to include TTF variants, but instead can be used to populate the `font-files` repository making it an accessible source for developers.

## 0.3.7

### Patch Changes

- [#707](https://github.com/fontsource/fontsource/pull/707) [`e00f245b`](https://github.com/fontsource/fontsource/commit/e00f245b0d0a6c6a5e7b8b8e19bcb468ea5d3479) Thanks [@jwr12135](https://github.com/jwr12135)! - test(cli): add tests for sass mixins css output.

- [#703](https://github.com/fontsource/fontsource/pull/703) [`325ba223`](https://github.com/fontsource/fontsource/commit/325ba22389ef7710a355c5fc12864fcf27b0dc28) Thanks [@justalemming](https://github.com/justalemming)! - Add missing " to CSS example in `readme.ts`.

- [`169139c2`](https://github.com/fontsource/fontsource/commit/169139c21906f707c277f416f324e4695f62ad55) Thanks [@jwr12135](https://github.com/jwr12135)! - Fix incorrect sass mixin source path for non unicode fonts

## 0.3.6

### Patch Changes

- [#700](https://github.com/fontsource/fontsource/pull/700) [`b23bb3b5`](https://github.com/fontsource/fontsource/commit/b23bb3b5ec64fd7727a44777baaf262cf9d30589) Thanks [@ayuhito](https://github.com/ayuhito)! - When using the force flag, the stored publish hash was removed. This PR stores the hash even when force rebuilding.

## 0.3.5

### Patch Changes

- [#699](https://github.com/fontsource/fontsource/pull/699) [`dcd0323e`](https://github.com/fontsource/fontsource/commit/dcd0323e97eccdabe735f536f08e124bf4fc617e) Thanks [@ayuhito](https://github.com/ayuhito)! - Disable noto-serif-hk from generating APIv1 subset imports as the total package size exceeds NPM limitations.

- [#697](https://github.com/fontsource/fontsource/pull/697) [`91779cbe`](https://github.com/fontsource/fontsource/commit/91779cbea8d284d0cbef1934aecaee150308cc04) Thanks [@ayuhito](https://github.com/ayuhito)! - Fixes a bug where variable fonts with italic variants had overwritten the `index.css` file with italics as the default import.
