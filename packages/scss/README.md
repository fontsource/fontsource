# Fontsource SCSS

This is a helper library to use [Fontsource](https://fontsource.org) with SCSS.

## Installation

```bash
npm install @fontsource-utils/scss
```

## Import

Import the mixins and font metadata. This example uses the "Recursive" font family.

```scss
// Recommended: Use NodePackageImporter().
@use "pkg:@fontsource-utils/scss" as fontsource;
@use "pkg:@fontsource-variable/recursive/scss" as recursive;
```

- `NodePackageImporter()` reference: [`sass-lang.com`](https://sass-lang.com/documentation/at-rules/use/#pkg-ur-ls)

### Usage

For v6 packages, select an actual stylesheet from `manifest.json`:

```scss
@include fontsource.entrypoint(recursive.$metadata); // index.css
```

Pass a filename such as `'wght.css'` as the second argument to select another
entrypoint. Your bundler must resolve npm asset URLs; otherwise copy `files/`
and pass its public URL as `$directory`. Check the emitted fonts, not just the
compiled CSS. The `faces` and `generator` mixins take v5 metadata only.

Learn more in the [Fontsource SCSS documentation](https://fontsource.org/docs/getting-started/sass-introduction).

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
