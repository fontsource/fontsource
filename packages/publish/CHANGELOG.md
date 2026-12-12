# @fontsource-utils/publish

## [0.6.2](https://github.com/fontsource/fontsource/compare/publish-v0.6.1...publish-v0.6.2) (2026-12-12)


### Bug Fixes

* **publish:** use semver to increment prerelease versions ([#1693](https://github.com/fontsource/fontsource/issues/1693)) ([b471ce1](https://github.com/fontsource/fontsource/commit/b471ce17464667905a785f3914fcd7c7579bd4e5))

## [0.6.1](https://github.com/fontsource/fontsource/compare/publish-v0.6.0...publish-v0.6.1) (2026-12-06)


### Bug Fixes

* **publish:** trust successful npm uploads ([#1640](https://github.com/fontsource/fontsource/issues/1640)) ([eee9536](https://github.com/fontsource/fontsource/commit/eee95361d9764a8c279cf667c4282b034dd589e7))

## [0.6.0](https://github.com/fontsource/fontsource/compare/publish-v0.5.0...publish-v0.6.0) (2026-12-06)


### Features

* **publish:** exclude selected npm packages from releases ([#1620](https://github.com/fontsource/fontsource/issues/1620)) ([5b0dfb8](https://github.com/fontsource/fontsource/commit/5b0dfb8f3b4ca74811ac20f2c576f23ce382c0f5))

## [0.5.0](https://github.com/fontsource/fontsource/compare/publish-v0.4.2...publish-v0.5.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* **publish:** the registry publisher uses SHA-256 instead of v5 publish hashes. Registry tools are opt-in under the next tag.

### Bug Fixes

* **publish:** isolate registry tools from v5 releases ([#1590](https://github.com/fontsource/fontsource/issues/1590)) ([0ba7ca8](https://github.com/fontsource/fontsource/commit/0ba7ca8c4372cc6aec96d821ae3311c58c7eb450))
* **publish:** verify incremental package payloads and retries ([#1543](https://github.com/fontsource/fontsource/issues/1543)) ([c8fcd33](https://github.com/fontsource/fontsource/commit/c8fcd33f07b5c14058f38e6b721b632e630530dd))

## [0.4.2](https://github.com/fontsource/fontsource/compare/publish-v0.4.1...publish-v0.4.2) (2026-07-18)


### Bug Fixes

* **publish:** stabilize changed package order ([#1176](https://github.com/fontsource/fontsource/issues/1176)) ([6b06bcb](https://github.com/fontsource/fontsource/commit/6b06bcbb479d543a391e815d77fe8c71e4dd41c8))

## 0.4.1

### Patch Changes

- [#1053](https://github.com/fontsource/fontsource/pull/1053) [`53d3103`](https://github.com/fontsource/fontsource/commit/53d31039607a8fb5c2a6478c74ae81cee23aa132) Thanks [@ayuhito](https://github.com/ayuhito)! - chore(biome): upgrade dependency and fix lints

## 0.4.0

### Minor Changes

- [#1045](https://github.com/fontsource/fontsource/pull/1045) [`7a80852`](https://github.com/fontsource/fontsource/commit/7a80852b2b60468f72fc64baf780ed3a833c4eed) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(packager): include extensions in exports fields

## 0.3.1

### Patch Changes

- [#1013](https://github.com/fontsource/fontsource/pull/1013) [`6599f356ec06d24b9dc740b09ba6120f61611762`](https://github.com/fontsource/fontsource/commit/6599f356ec06d24b9dc740b09ba6120f61611762) Thanks [@ayuhito](https://github.com/ayuhito)! - docs: add license to each individual package

## 0.3.0

### Minor Changes

- [#994](https://github.com/fontsource/fontsource/pull/994) [`f70ddfb594`](https://github.com/fontsource/fontsource/commit/f70ddfb5948367cd64405dbab3717fe790c37be3) Thanks [@ayuhito](https://github.com/ayuhito)! - feat(publish): include npm provenance flag

## 0.2.8

### Patch Changes

- [#795](https://github.com/fontsource/fontsource/pull/795) [`aa033e53ae`](https://github.com/fontsource/fontsource/commit/aa033e53aec2f2c3fa0d74c6344f79d5d288e429) Thanks [@ayuhito](https://github.com/ayuhito)! - Write updates to disk when bumping packages using the bump command.

## 0.2.7

### Patch Changes

- [#766](https://github.com/fontsource/fontsource/pull/766) [`32b6b2aa08`](https://github.com/fontsource/fontsource/commit/32b6b2aa0881ddc9badf5238225f47ca8f85ef18) Thanks [@ayuhito](https://github.com/ayuhito)! - Write `.npmrc` inside each package for authentication.

## 0.2.6

### Patch Changes

- [#756](https://github.com/fontsource/fontsource/pull/756) [`690d9f110a`](https://github.com/fontsource/fontsource/commit/690d9f110ad68681566314d9040b3ac17eeb99c9) Thanks [@ayuhito](https://github.com/ayuhito)! - Migrate code to new ESLint config and semantics.

## 0.2.5

### Patch Changes

- [#753](https://github.com/fontsource/fontsource/pull/753) [`935e41e783`](https://github.com/fontsource/fontsource/commit/935e41e783a1c6bc622c41d91d467f250dfe5e23) Thanks [@ayuhito](https://github.com/ayuhito)! - Add a counter for the maximum number of errors to occur before throwing the whole queue.

## 0.2.4

### Patch Changes

- [#714](https://github.com/fontsource/fontsource/pull/714) [`662848ac`](https://github.com/fontsource/fontsource/commit/662848acdca35277091fcee6a11a634487df0728) Thanks [@ayuhito](https://github.com/ayuhito)! - Fix error handling in publisher encountering different error objects.

- [#715](https://github.com/fontsource/fontsource/pull/715) [`0c017d37`](https://github.com/fontsource/fontsource/commit/0c017d378fdb35eb46e467017ae0d7baee2422ff) Thanks [@ayuhito](https://github.com/ayuhito)! - Enable force flag in publisher.

## 0.2.3

### Patch Changes

- [#710](https://github.com/fontsource/fontsource/pull/710) [`5bd625a9`](https://github.com/fontsource/fontsource/commit/5bd625a99daefc6af88eeb5e2d5cd81b9cee144a) Thanks [@ayuhito](https://github.com/ayuhito)! - Fix invalid merge flags function leading to missing publish context.

## 0.2.2

### Patch Changes

- [#708](https://github.com/fontsource/fontsource/pull/708) [`0c7fd7b4`](https://github.com/fontsource/fontsource/commit/0c7fd7b4d688c079cc1ffeccc6ab797a95f69f68) Thanks [@ayuhito](https://github.com/ayuhito)! - fix(publish): better handle errors from npm
