# Fontsource SCSS

A helper library for using [Fontsource](https://fontsource.org) with SCSS.

## Installation

```sh
npm install @fontsource-utils/scss @fontsource/open-sans
```

## Usage

Enable the [Node package importer](https://sass-lang.com/documentation/at-rules/use/#pkg-ur-ls) in Dart Sass 1.72.0 or later.

```scss
@use "pkg:@fontsource-utils/scss" as fs;
@use "pkg:@fontsource/open-sans/scss" as font;

@include fs.faces(font.$metadata, $weights: (400, 700), $display: optional);
```

For variable fonts, use `$axes` instead of `$weights`. For example, `$axes: all` selects the full bundle.

To add descriptors to each `@font-face` rule, pass a block to [`faces`](https://fontsource.org/docs/getting-started/faces-mixin):

```scss
@include fs.faces(font.$metadata, $weights: (400, 700)) {
  size-adjust: 105%;
  ascent-override: 90%;
}
```

To write the whole rule yourself, use [`generator`](https://fontsource.org/docs/getting-started/generator-mixin). Its block receives a map for each face.

Check that your bundler emits the referenced fonts. If you copy them yourself, set `$directory` to the public URL of their folder.

Learn more in the [Fontsource SCSS documentation](https://fontsource.org/docs/getting-started/sass-introduction).

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
